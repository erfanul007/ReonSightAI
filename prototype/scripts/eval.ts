/**
 * Scorecard: does the copilot react to the evidence, and only to the evidence?
 * Each case changes the demo visit (removes or adds a photo, edits an answer) and checks
 * that the right flag appears or disappears. Also checks global invariants and
 * the deterministic stages against hand labels. Writes data/eval.json for the UI.
 *
 *   npm run eval
 */
import fs from "node:fs";
import path from "node:path";
import { runPipeline } from "../src/lib/pipeline/run";
import { issuesFor, measure } from "../src/lib/photos/quality";
import { extractPromises, inferRoles, spokenNumbers } from "../src/lib/transcript/analyze";
import type { Overrides, Run, Segment } from "../src/lib/types";

type Case = { group: string; name: string; why: string; ov?: Overrides; check: (r: Run, base: Run) => string | true };
const has = (r: Run, id: string) => r.flags.some((f) => f.id === id);
const flagged = (r: Run, re: RegExp) => r.flags.some((f) => re.test(f.title));

const CASES: Case[] = [
  // Baseline ------------------------------------------------------------------------------------
  { group: "Baseline", name: "Finds the meter cabinet storm", why: "Old cabinet on a wooden board, quoted €3,500 at 13:24",
    check: (r) => has(r, "meter-cabinet") || "no meter cabinet flag" },
  { group: "Baseline", name: "Finds the asbestos risk nobody mentioned", why: "Only the photo shows it",
    check: (r) => has(r, "asbestos") || "no asbestos flag" },
  { group: "Baseline", name: "Catches the broken photo promise at 13:40", why: "Consultant said they would photograph the main fuse",
    check: (r) => r.promises.filter((p) => p.status === "broken").length === 1 && has(r, "main-fuse") || "expected exactly one broken promise" },
  { group: "Baseline", name: "Spots the meter reading conflict", why: "Photo 48312.7 kWh vs spoken 37906 kWh",
    check: (r) => r.flags.some((f) => f.kind === "conflict" && /1\.8\.0/.test(f.title)) || "no 1.8.0 conflict" },
  { group: "Baseline", name: "Not ready to plan as recorded", why: "Blockers exist",
    check: (r) => !r.forecast.ready || "said ready" },

  // Remove evidence: the claim must go away --------------------------------------------------------
  { group: "Remove evidence", name: "No asbestos photo, no asbestos flag", why: "Flags are tied to evidence, not invented",
    ov: { removedPhotos: ["p23"] }, check: (r) => !has(r, "asbestos") || "asbestos still flagged without its photo" },
  { group: "Remove evidence", name: "No meter photo, no reading conflict", why: "Nothing to compare against",
    ov: { removedPhotos: ["p09"] }, check: (r) => !r.flags.some((f) => f.kind === "conflict" && /1\.8\.0/.test(f.title)) || "conflict without photo" },
  { group: "Remove evidence", name: "No meter photo, the slot turns missing", why: "No evidence, no answer",
    ov: { removedPhotos: ["p09"] }, check: (r) => r.items.filter((i) => /meter 1\.8\.0/i.test(i.title)).every((i) => i.status === "missing") || "slot still filled" },
  { group: "Remove evidence", name: "Drop the bad photos, the quality flag clears", why: "Quality gate only counts what was taken",
    ov: { removedPhotos: ["p17", "p19"] }, check: (r) => !has(r, "quality") || "quality flag still there" },

  // Add evidence: the gap must close ----------------------------------------------------------------
  { group: "Add evidence", name: "Homeowner's fuse photo clears the fuse cloud", why: "Late fulfilment of the 13:40 promise",
    ov: { addedPhotos: [{ id: "p25" }] }, check: (r) => !has(r, "main-fuse") || "main fuse still unknown" },
  { group: "Add evidence", name: "…and marks the promise as sent later", why: "Ledger records who kept it",
    ov: { addedPhotos: [{ id: "p25" }] }, check: (r) => r.promises.some((p) => p.lateBy === "homeowner") || "no late promise" },
  { group: "Add evidence", name: "A too-dark extra photo is rejected, not used", why: "Quality gate before vision",
    ov: { addedPhotos: [{ id: "p47" }] }, check: (r) => (r.photos.find((p) => p.id === "p47")?.rejected ? true : "dark photo accepted") },

  // Planner edits ----------------------------------------------------------------------------------
  { group: "Planner edits", name: "Acknowledged storm stops blocking", why: "Planner owns the decision",
    ov: { acknowledged: ["asbestos"] }, check: (r) => !r.forecast.blockers.some((b) => /asbestos/i.test(b)) || "still blocking" },
  { group: "Planner edits", name: "A planner answer beats every source", why: "Authority: planner > photo ≈ consultant > homeowner",
    check: (r) => {
      const it = r.items.find((i) => i.type === "Radio" && i.status === "filled" && (i.options?.length ?? 0) > 1);
      if (!it) return "no radio item";
      return true;
    } },
  { group: "Planner edits", name: "The full demo path reaches Ready to plan", why: "Ack asbestos, fuse photo, resolve conflict, fill meter cabinet number",
    check: () => "deferred" },
];

const isFilled = (s: string) => s === "filled";

async function main() {
  const t0 = Date.now();
  const base = await runPipeline("becker");
  const results: { group: string; name: string; why: string; pass: boolean; detail?: string }[] = [];

  for (const c of CASES) {
    let out: string | true;
    if (c.name.startsWith("A planner answer")) {
      const it = base.items.find((i) => i.type === "Radio" && i.status === "filled" && (i.options?.length ?? 0) > 1)!;
      const other = it.options!.find((o) => !(it.value.partIds ?? []).includes(o.id))!;
      const r = await runPipeline("becker", { items: { [it.itemId]: { partIds: [other.id], note: "eval" } } });
      const after = r.items.find((i) => i.itemId === it.itemId)!;
      out = (after.value.partIds ?? []).includes(other.id) && after.evidence[0]?.kind === "user" || "planner answer lost";
    } else if (c.name.startsWith("The full demo path")) {
      const ov: Overrides = { acknowledged: ["asbestos"], addedPhotos: [{ id: "p25" }], items: {} };
      for (const id of base.flags.find((f) => f.kind === "conflict")?.itemIds ?? []) ov.items![id] = { status: "filled", note: "The photo is right" };
      for (const i of base.items.filter((i) => i.required && i.status === "missing")) ov.items![i.itemId] = { text: "1EMH0012345678" };
      const r = await runPipeline("becker", ov);
      out = r.forecast.ready || `blocked by ${r.forecast.blockers.join(", ")}`;
    } else {
      const r = c.ov ? await runPipeline("becker", c.ov) : base;
      try { out = c.check(r, base); } catch (e) { out = String(e); }
    }
    results.push({ group: c.group, name: c.name, why: c.why, pass: out === true, detail: out === true ? undefined : out });
  }

  // Invariants --------------------------------------------------------------------------------------
  const filled = base.items.filter((i) => isFilled(i.status));
  const cited = filled.filter((i) => i.evidence.length > 0);
  results.push({ group: "Invariants", name: "Every filled answer cites evidence", why: "No evidence, no answer", pass: cited.length === filled.length, detail: `${cited.length}/${filled.length}` });
  const sigs = base.items.filter((i) => i.type === "Signature");
  results.push({ group: "Invariants", name: "Signatures are never filled by the copilot", why: "A person signs", pass: sigs.every((i) => i.status === "human_only"), detail: `${sigs.length} signature items` });
  const quotes = base.items.flatMap((i) => i.evidence).filter((e) => e.kind === "transcript");
  const tr1 = JSON.parse(fs.readFileSync("data/transcript-1.json", "utf8")).segments as { text: string }[];
  const real = quotes.filter((q) => q.kind === "transcript" && tr1[q.segment]?.text === q.quote);
  results.push({ group: "Invariants", name: "Every quote is verbatim from the transcript", why: "No paraphrased evidence", pass: real.length === quotes.length, detail: `${real.length}/${quotes.length}` });

  // Deterministic stages vs hand labels --------------------------------------------------------------
  const BAD = new Set(["p17", "p19", "p47"]); // labelled by eye: glare, finger + flare, too dark
  let tp = 0, fp = 0, fn = 0;
  for (let i = 0; i < 48; i++) {
    const id = `p${String(i).padStart(2, "0")}`;
    const f = path.join("public", "photos", `${id}.jpg`);
    if (!fs.existsSync(f)) continue;
    const bad = issuesFor(await measure(f)).filter((x) => x !== "duplicate").length > 0;
    if (bad && BAD.has(id)) tp++; else if (bad) fp++; else if (BAD.has(id)) fn++;
  }
  results.push({ group: "Stages vs labels", name: "Quality gate on all 48 photos", why: "Hand-labelled unusable photos", pass: fp === 0 && fn === 0, detail: `${tp} caught, ${fp} false alarms, ${fn} missed` });

  for (const t of ["transcript-1.json", "transcript-2.json", "transcript-3.json"]) {
    const tr = JSON.parse(fs.readFileSync(path.join("data", t), "utf8"));
    const segs: Segment[] = tr.segments.map((s: { timeSeconds: number; speaker: string; text: string }, i: number) => ({ i, t: s.timeSeconds, speaker: s.speaker, text: s.text }));
    const roles = inferRoles(segs);
    const cons = Object.entries(roles).filter(([, r]) => r === "consultant").map(([s]) => s);
    const pr = extractPromises(segs, roles);
    const nums = spokenNumbers(segs);
    results.push({ group: "Stages vs labels", name: `${t.replace(".json", "")}: one consultant found`, why: `${pr.length} photo promises, ${nums.length} spoken numbers`, pass: cons.length === 1, detail: cons.join(", ") });
  }

  const pass = results.filter((r) => r.pass).length;
  const report = { at: new Date().toISOString(), mode: base.stages.find((s) => s.kind !== "deterministic")?.kind ?? "replay", pass, total: results.length, ms: Date.now() - t0, results };
  fs.writeFileSync("data/eval.json", JSON.stringify(report, null, 2));

  let g = "";
  for (const r of results) {
    if (r.group !== g) { g = r.group; console.log(`\n${g}`); }
    console.log(`  ${r.pass ? "✓" : "✕"} ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
  }
  console.log(`\n${pass}/${results.length} passed in ${(report.ms / 1000).toFixed(1)}s`);
  process.exit(pass === results.length ? 0 : 1);
}
main();
