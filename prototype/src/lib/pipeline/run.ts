import fs from "node:fs";
import path from "node:path";
import type { Checklist } from "../checklist.types";
import { FILLABLE, flatten, isRequired, isVisible, zoneOf, type FlatItem } from "../checklist";
import { analyzePhoto, buildCatalog, claimToCandidate, extractClaims, hasGemini } from "../llm";
import { issuesFor, measure, type QualityMetrics } from "../photos/quality";
import { extractPromises, inferRoles, isRelevant, matchPromises, spokenNumbers } from "../transcript/analyze";
import type { Candidate, Evidence, Flag, ItemResult, Overrides, PhotoAnalysis, PhotoView, Role, Run, Segment, StageLog, Status } from "../types";
import { applyRules } from "./rules";

const ROOT = process.cwd();
const read = <T,>(p: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));

export function photoFile(id: string): string {
  const up = path.join(ROOT, "data", "uploads", `${id}.jpg`);
  return fs.existsSync(up) ? up : path.join(ROOT, "public", "photos", `${id}.jpg`);
}
export const photoUrl = (id: string) => (id.startsWith("u") ? `/api/photo/${id}` : `/photos/${id}.jpg`);

const qualityCache = new Map<string, QualityMetrics>();

type Visit = { id: string; title: string; note: string; transcript: string; checklist: string; claimsFixture?: string; photos: { id: string; t?: number }[] };

export async function runPipeline(visitId: string, ov: Overrides = {}): Promise<Run> {
  const stages: StageLog[] = [];
  const stage = async <T,>(id: string, name: string, kind: StageLog["kind"], fn: () => Promise<[T, string]> | [T, string]): Promise<T> => {
    const t0 = Date.now();
    const [v, summary] = await fn();
    stages.push({ id, name, kind, ms: Date.now() - t0, summary });
    return v;
  };

  const visit = read<Visit>(`data/visits/${visitId}.json`);
  const cl = read<Checklist>(`data/${visit.checklist}`);
  const tr = read<{ meetingName: string; segments: { timeSeconds: number; speaker: string; text: string }[] }>(`data/${visit.transcript}`);
  const flat = flatten(cl);
  const cat = buildCatalog(flat);
  const ai = hasGemini() ? "ai" : "replay";

  // 1. Ingest -------------------------------------------------------------------------------
  const photoRefs = [...visit.photos, ...(ov.addedPhotos ?? [])].filter((p) => !(ov.removedPhotos ?? []).includes(p.id));
  const segs0: Segment[] = tr.segments.map((s, i) => ({ i, t: s.timeSeconds, speaker: s.speaker, text: s.text }));
  stages.push({ id: "ingest", name: "Ingest", kind: "deterministic", ms: 0, summary: `${photoRefs.length} photos, ${segs0.length} transcript segments, ${flat.filter((f) => FILLABLE.has(f.item.type)).length} checklist items` });

  // 2. Photo quality gate ---------------------------------------------------------------------
  const quality = await stage("quality", "Photo quality gate", "deterministic", async () => {
    const out: Record<string, { issues: string[]; metrics: QualityMetrics }> = {};
    for (const p of photoRefs) {
      const f = photoFile(p.id);
      const m = qualityCache.get(f) ?? (await measure(f));
      qualityCache.set(f, m);
      out[p.id] = { issues: issuesFor(m), metrics: m };
    }
    const bad = Object.values(out).filter((q) => q.issues.length).length;
    return [out, `${bad} of ${photoRefs.length} photos fail sharpness, light or glare checks`];
  });

  // 3. Speaker roles ----------------------------------------------------------------------------
  const roles = await stage("roles", "Who is speaking", "deterministic", () => {
    const r = inferRoles(segs0);
    const c = Object.entries(r).find(([, v]) => v === "consultant")?.[0];
    return [r, `${c} is the consultant; ${Object.keys(r).length - 1} household voice(s)`];
  });
  const segs = segs0.map((s) => ({ ...s, role: roles[s.speaker] as Role, relevant: isRelevant(s) }));

  // 4. Relevance --------------------------------------------------------------------------------
  const relevant = await stage("relevance", "Small-talk filter", "deterministic", () => {
    const r = segs.filter((s) => s.relevant);
    return [r, `${r.length} of ${segs.length} segments are about the house; the rest is coffee, sales and finance`];
  });

  // 5. Spoken numbers ---------------------------------------------------------------------------
  const spoken = await stage("numbers", "Spoken numbers", "deterministic", () => {
    const n = spokenNumbers(segs);
    return [n, n.length ? `${n.map((x) => x.value).join(", ")}` : "none read out"];
  });

  // 6. Photo promises ---------------------------------------------------------------------------
  const promises0 = await stage("promises", "Photo promises", "deterministic", () => {
    const p = extractPromises(segs, roles);
    return [p, `consultant announced ${p.length} photos`];
  });

  // 7. Vision -----------------------------------------------------------------------------------
  const analyses = await stage("vision", hasGemini() ? "Gemini vision: read each photo" : "Vision (replay of labelled photos)", ai, async () => {
    const out: Record<string, PhotoAnalysis> = {};
    await Promise.all(photoRefs.map(async (p) => (out[p.id] = await analyzePhoto(p.id, photoFile(p.id), cat))));
    const obs = new Set(Object.values(out).flatMap((a) => a.observations));
    return [out, `${Object.keys(out).length} photos read; noticed ${[...obs].slice(0, 6).map((o) => o.replace(/_/g, " ")).join(", ")}${obs.size > 6 ? "…" : ""}`];
  });

  // 8. Slotting ---------------------------------------------------------------------------------
  const placement = await stage("slotting", "Sort photos into slots", "deterministic", () => {
    const bySlot: Record<string, { photoId: string; confidence: number }[]> = {};
    const rejected: Record<string, string> = {};
    for (const p of photoRefs) {
      const a = analyses[p.id];
      const issues = [...new Set([...(quality[p.id]?.issues ?? []), ...(a?.issues ?? [])])];
      quality[p.id].issues = issues;
      const usable = issues.length === 0;
      const slots = (a?.slots ?? []).filter((s) => s.confidence >= 0.5);
      if (!slots.length) { rejected[p.id] = issues.length ? `unusable: ${issues.join(", ")}` : "fits no slot"; continue; }
      if (!usable) { rejected[p.id] = `unusable: ${issues.join(", ")}`; continue; }
      for (const s of slots) (bySlot[`${s.itemId}|${s.partId}`] ??= []).push({ photoId: p.id, confidence: s.confidence });
    }
    const placed = Object.values(bySlot).flat().length;
    return [{ bySlot, rejected }, `${placed} placements into ${Object.keys(bySlot).length} slots; ${Object.keys(rejected).length} photos set aside`];
  });

  // 9. Claims from the conversation ---------------------------------------------------------------
  const transcriptCands = await stage("claims", hasGemini() ? "Gemini: answers from the conversation" : "Answers from the conversation (replay)", ai, async () => {
    const { claims } = await extractClaims(visit.claimsFixture, relevant, cat);
    const c = claims.map((x) => claimToCandidate(x, segs));
    return [c, `${c.length} cited answers from ${new Set(c.flatMap((x) => x.evidence.map((e) => (e.kind === "transcript" ? e.segment : -1)))).size} segments`];
  });

  // 10. Promise ledger --------------------------------------------------------------------------
  const promises = await stage("ledger", "Promise ledger", "deterministic", () => {
    const m = matchPromises(promises0, photoRefs);
    const broken = m.filter((p) => p.status === "broken").length;
    return [m, `${m.length - broken} of ${m.length} announced photos found${broken ? `, ${broken} missing` : ""}`];
  });

  // 11. Reconcile -------------------------------------------------------------------------------
  const photoCands: Candidate[] = photoRefs.flatMap((p) =>
    (analyses[p.id]?.answers ?? []).map((a) => ({
      itemId: a.itemId, partIds: a.partIds?.length ? a.partIds : undefined, text: a.text, source: "photo" as const, confidence: a.confidence, why: a.why,
      evidence: [{ kind: "photo" as const, photoId: p.id, note: analyses[p.id].description }],
    })),
  ).filter((c) => !placement.rejected[(c.evidence[0] as { photoId: string }).photoId]);

  const items = await stage("reconcile", "Cross-check photo vs. conversation", "deterministic", () => {
    const res = reconcile(flat, [...photoCands, ...transcriptCands], placement.bySlot, ov, spoken, analyses, segs, Object.fromEntries(Object.entries(quality).map(([k, v]) => [k, v.issues])));
    const conflicts = res.filter((r) => r.status === "conflict").length;
    return [res, `${res.filter((r) => r.status === "filled").length} filled, ${conflicts} conflicts, ${res.filter((r) => r.status === "missing").length} missing`];
  });

  // 12. Evidence validator ----------------------------------------------------------------------
  const evidenceRejected = await stage("validate", "No evidence, no answer", "deterministic", () => {
    let n = 0;
    for (const r of items) if (r.status === "filled" && r.evidence.length === 0) { r.status = "needs_human"; r.note = "Answer had no evidence and was removed"; n++; }
    return [n, n ? `${n} unsupported answers removed` : "every answer cites a photo, a quote or a person"];
  });

  // 13. Domain rules ----------------------------------------------------------------------------
  const photos: PhotoView[] = photoRefs.map((p) => ({
    id: p.id, url: photoUrl(p.id), t: p.t, analysis: analyses[p.id],
    quality: { issues: quality[p.id].issues, metrics: quality[p.id].metrics as unknown as Record<string, number> },
    rejected: placement.rejected[p.id],
    added: (ov.addedPhotos ?? []).some((a) => a.id === p.id),
    placedIn: items.flatMap((r) => Object.entries(r.value.photos ?? {}).filter(([, ids]) => ids.includes(p.id)).map(([partId]) => ({ itemId: r.itemId, partId, title: r.slots?.find((s) => s.id === partId)?.title ?? r.title }))),
  }));
  // A broken promise can still be fulfilled later, e.g. by the homeowner's photo
  const SYN: [RegExp, RegExp][] = [[/fuse|connection box/i, /connection box|fuse|amp/i], [/meter/i, /meter/i], [/boiler|nameplate/i, /boiler|nameplate|heating/i], [/roof|tile/i, /roof|tile/i]];
  for (const pr of promises.filter((x) => x.status === "broken")) {
    const late = photos.find((ph) => ph.added && !ph.rejected && SYN.some(([a, b]) => a.test(pr.subject) && b.test(`${ph.analysis?.description} ${ph.placedIn?.map((x) => x.title).join(" ")}`)));
    if (late) { pr.status = "kept"; pr.photoIds = [late.id]; pr.lateBy = "homeowner"; }
  }
  const flags: Flag[] = await stage("rules", "Senior-consultant rules", "deterministic", () => {
    const f = applyRules({ items, photos, promises, segs, spoken, ack: new Set(ov.acknowledged ?? []) });
    return [f, `${f.filter((x) => x.level === "storm").length} storms, ${f.filter((x) => x.level === "cloud").length} clouds`];
  });

  const blockers = flags.filter((f) => f.blocksOffer).map((f) => f.title);
  const fill = items.filter((r) => r.status !== "human_only");
  return {
    visit: { id: visit.id, title: visit.title, note: visit.note, meetingName: tr.meetingName, durationS: Math.round(segs0.at(-1)?.t ?? 0) },
    mode: hasGemini() ? "gemini" : "replay",
    stages, roles, segments: segs, items, photos, promises, spokenNumbers: spoken, flags,
    forecast: { storms: flags.filter((f) => f.level === "storm").length, clouds: flags.filter((f) => f.level === "cloud").length, ready: blockers.length === 0, blockers },
    stats: {
      fillable: fill.length, filled: fill.filter((r) => r.status === "filled").length, missing: fill.filter((r) => r.status === "missing").length,
      conflict: fill.filter((r) => r.status === "conflict").length, needsHuman: fill.filter((r) => r.status === "needs_human").length, evidenceRejected,
    },
  };
}

// ------------------------------------------------------------------------------------------------
// Reconcile: one result per item, from all candidates. Authority order: user > photo ~ consultant > homeowner.
// ------------------------------------------------------------------------------------------------
const authority = (c: Candidate) => (c.source === "user" ? 3 : c.source === "photo" ? 2 : c.role === "consultant" ? 2 : 1);

function reconcile(
  flat: FlatItem[], cands: Candidate[], bySlot: Record<string, { photoId: string; confidence: number }[]>, ov: Overrides,
  spoken: { kind: string; value: string; segment: number; t: number }[], analyses: Record<string, PhotoAnalysis>, segs: (Segment & { role: Role })[],
  qualityIssues: Record<string, string[]> = {},
): ItemResult[] {
  const results: ItemResult[] = [];
  const filledPart = (itemId: string, partId: string) => !!results.find((r) => r.itemId === itemId)?.value.partIds?.includes(partId);
  for (const f of flat) {
    const it = f.item;
    if (!FILLABLE.has(it.type) && it.type !== "Signature") continue;
    const base: ItemResult = {
      itemId: it.id, type: it.type, title: "title" in it ? it.title : String((it as { type: string }).type), block: f.block, blockIndex: f.blockIndex, segment: f.segment,
      required: isRequired(it), status: "missing", value: {}, evidence: [], confidence: 0, candidates: [], zone: zoneOf(f),
      options: it.type === "Radio" || it.type === "Checkbox" ? it.parts.map((p) => ({ id: p.id, text: p.text })) : undefined,
      slots: it.type === "Image" ? it.parts.map((p) => ({ id: p.id, title: p.title, required: p.required, max: p.maxAttachments })) : undefined,
    };
    if (!isVisible(f, filledPart)) { results.push({ ...base, status: "not_applicable", note: "Hidden by a checklist condition" }); continue; }
    if (it.type === "Signature") { results.push({ ...base, status: "human_only", note: "A person signs. Never filled by the copilot." }); continue; }

    const mine = cands.filter((c) => c.itemId === it.id);
    const user = ov.items?.[it.id];
    if (user) mine.push({ itemId: it.id, partIds: user.partIds, text: user.text, source: "user", confidence: 1, why: user.note || "Set by the planner", evidence: [{ kind: "user", note: user.note || "Set by the planner" }] });
    base.candidates = mine;

    const tagged = !user && mine.find((c) => c.tag);
    if (tagged) {
      results.push({ ...base, status: tagged.tag === "pending" ? "needs_human" : "not_applicable", evidence: tagged.evidence, confidence: tagged.confidence,
        note: tagged.tag === "pending" ? `Pending: ${tagged.why}` : `Not applicable: ${tagged.why}` });
      continue;
    }

    if (it.type === "Checkbox" && /photo quality/i.test(base.title)) {
      // Filled from the deterministic quality gate, not from a model
      const placed = Object.values(bySlot).flat().map((x) => x.photoId);
      const issues = new Set(placed.flatMap((id) => qualityIssues[id] ?? []));
      const multi = Object.values(bySlot).some((l) => l.length > 1);
      const ok = (t: string) =>
        /reflection/i.test(t) ? !issues.has("glare") && !issues.has("reflection")
        : /brightness/i.test(t) ? !issues.has("too_dark")
        : /finger|shadow/i.test(t) ? !issues.has("finger")
        : /angles/i.test(t) ? multi : false;
      const parts = (base.options ?? []).filter((o) => ok(o.text)).map((o) => o.id);
      results.push({ ...base, status: "filled", value: { partIds: parts }, confidence: 0.9,
        evidence: [{ kind: "rule", note: `Quality gate over ${placed.length} placed photos (rejected photos are not counted)` }],
        note: "Checked by the photo quality gate: sharpness, brightness, glare, plus finger detection" });
      continue;
    }

    if (it.type === "Image") {
      const photos: Record<string, string[]> = {};
      const ev: Evidence[] = [];
      for (const p of it.parts) {
        const list = (bySlot[`${it.id}|${p.id}`] ?? []).sort((a, b) => b.confidence - a.confidence).slice(0, p.maxAttachments);
        if (list.length) { photos[p.id] = list.map((x) => x.photoId); list.forEach((x) => ev.push({ kind: "photo", photoId: x.photoId, note: analyses[x.photoId]?.description })); }
      }
      const n = Object.keys(photos).length;
      let status: Status = n ? "filled" : "missing";
      let note: string | undefined = n ? undefined : `No photo for ${it.parts.map((p) => `"${p.title}"`).join(", ")}`;
      // Meter photos: check the photographed reading against what the consultant read out
      if (n && /meter 1\.8\.0/i.test(it.title)) {
        const said = spoken.find((s) => s.kind === "reading");
        const seen = Object.values(photos).flat().map((id) => analyses[id]?.readings?.reading180).find(Boolean);
        if (said && seen && Math.round(parseFloat(seen)) !== Math.round(parseFloat(said.value))) {
          status = user?.status === "filled" ? "filled" : "conflict";
          const seg = segs[said.segment];
          ev.push({ kind: "transcript", segment: seg.i, t: seg.t, speaker: seg.speaker, role: seg.role, quote: seg.text });
          note = `Photo shows 1.8.0 = ${seen} kWh, consultant read out ${said.value} kWh. One of them is wrong, or it is a different meter.`;
          if (user?.status === "filled") note = `Planner confirmed the photo. ${note}`;
        }
      }
      results.push({ ...base, status, value: { photos }, evidence: ev, confidence: n ? 0.85 : 0, note });
      continue;
    }

    if (user) {
      results.push({ ...base, status: user.status ?? "filled", value: { partIds: user.partIds, text: user.text }, evidence: [{ kind: "user", note: user.note || "Set by the planner" }, ...mine.filter((c) => c.source !== "user").flatMap((c) => c.evidence)], confidence: 1, note: user.note });
      continue;
    }
    if (!mine.length) { results.push({ ...base, status: "missing", note: base.required ? "Required, but neither the photos nor the conversation answer it" : undefined }); continue; }

    if (it.type === "Freetext") {
      const best = [...mine].sort((a, b) => authority(b) - authority(a) || b.confidence - a.confidence)[0];
      let status: Status = best.confidence < 0.5 ? "needs_human" : "filled";
      let note: string | undefined;
      // Meter number: what was read out vs what the photo shows
      if (/meter number/i.test(it.title)) {
        const seen = Object.values(analyses).map((a) => a.readings?.meterNumber).find(Boolean);
        if (seen && best.text && seen.replace(/\W/g, "") !== best.text.replace(/\W/g, "")) { status = "conflict"; note = `Read out ${best.text}, photo shows ${seen}`; }
      }
      results.push({ ...base, status, value: { text: best.text }, evidence: mine.flatMap((c) => c.evidence), confidence: best.confidence, note });
      continue;
    }

    if (it.type === "Checkbox") {
      const parts = [...new Set(mine.flatMap((c) => c.partIds ?? []))];
      results.push({ ...base, status: parts.length ? "filled" : "missing", value: { partIds: parts }, evidence: mine.flatMap((c) => c.evidence), confidence: Math.max(...mine.map((c) => c.confidence)) });
      continue;
    }

    // Radio: group candidates by answer
    const groups = new Map<string, Candidate[]>();
    for (const c of mine) { const k = (c.partIds ?? []).join(","); if (k) groups.set(k, [...(groups.get(k) ?? []), c]); }
    const ranked = [...groups.entries()].map(([k, cs]) => ({ k, cs, auth: Math.max(...cs.map(authority)), conf: Math.max(...cs.map((c) => c.confidence)) }))
      .sort((a, b) => b.auth - a.auth || b.conf - a.conf);
    const top = ranked[0];
    const optText = (k: string) => k.split(",").map((id) => base.options?.find((o) => o.id === id)?.text).join(", ");
    if (!top) { results.push({ ...base, status: "missing" }); continue; }
    if (ranked.length === 1) {
      results.push({ ...base, status: top.conf < 0.5 ? "needs_human" : "filled", value: { partIds: top.k.split(",") }, evidence: top.cs.flatMap((c) => c.evidence), confidence: top.conf });
      continue;
    }
    const second = ranked[1];
    if (top.auth > second.auth) {
      // stronger source wins (photo or consultant over homeowner guess), but we keep the trail
      results.push({ ...base, status: "filled", value: { partIds: top.k.split(",") }, evidence: [...top.cs.flatMap((c) => c.evidence), ...second.cs.flatMap((c) => c.evidence)], confidence: top.conf,
        note: `Homeowner said "${optText(second.k)}". ${top.cs.some((c) => c.source === "photo") ? "Photo" : "Consultant"} says "${optText(top.k)}", which wins.` });
    } else {
      results.push({ ...base, status: "conflict", value: { partIds: top.k.split(",") }, evidence: ranked.flatMap((g) => g.cs.flatMap((c) => c.evidence)), confidence: top.conf,
        note: `Sources disagree: ${ranked.map((g) => `"${optText(g.k)}" (${g.cs.map((c) => (c.source === "photo" ? "photo" : c.role)).join(", ")})`).join(" vs ")}` });
    }
  }
  return results;
}
