import type { Evidence, Flag, ItemResult, PhotoPromise, PhotoView, Role, Segment } from "../types";

/**
 * Senior-consultant rules. Each rule is plain code a Reonic expert can read and change.
 * Storm = will cost money or a second visit if ignored. Cloud = needs a look before the offer.
 */
type Ctx = {
  items: ItemResult[];
  photos: PhotoView[];
  promises: PhotoPromise[];
  segs: (Segment & { role: Role })[];
  spoken: { kind: string; value: string; segment: number; t: number }[];
  ack: Set<string>;
};

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const q = (s: Segment & { role: Role }): Evidence => ({ kind: "transcript", segment: s.i, t: s.t, speaker: s.speaker, role: s.role, quote: s.text });

export function applyRules(c: Ctx): Flag[] {
  const flags: Flag[] = [];
  const used = c.photos.filter((p) => !p.rejected);
  const withObs = (tag: string) => used.filter((p) => p.analysis?.observations.includes(tag));
  const said = (re: RegExp) => c.segs.filter((s) => re.test(s.text));
  const item = (re: RegExp, block?: number) => c.items.find((r) => re.test(r.title) && (block === undefined || r.blockIndex === block));
  const optText = (r?: ItemResult) => r?.value.partIds?.map((id) => r.options?.find((o) => o.id === id)?.text).join(", ");
  const push = (f: Omit<Flag, "blocksOffer"> & { blocksOffer?: boolean }) => {
    if (c.ack.has(f.id)) return;
    flags.push({ blocksOffer: f.level === "storm" || f.kind === "conflict", ...f });
  };

  // R1 Meter cabinet must be replaced -------------------------------------------------------
  const oldCab = [...withObs("old_meter_cabinet"), ...withObs("screw_fuses"), ...withObs("wooden_board")];
  const repl = item(/meter cabinet replacement/i);
  if (oldCab.length || optText(repl) === "Yes") {
    const cost = said(/(thirty-five hundred|three thousand five hundred|€\s?3[.,]?500)/i)[0];
    const tags = [...new Set(oldCab.flatMap((p) => p.analysis!.observations))].filter((t) => /fuse|board|space|old/.test(t)).map((t) => t.replace(/_/g, " "));
    push({
      id: "meter-cabinet", level: "storm", kind: "risk", zone: "meter",
      title: "Meter cabinet must be replaced",
      detail: `${tags.length ? `Photo shows ${tags.join(", ")}. ` : ""}It will not pass the grid operator, so PV and heat pump cannot connect until it is replaced.`,
      consequence: cost ? `Consultant quoted ${cost.text.match(/thirty-five hundred/i) ? "€3,500" : "a replacement"} at ${mmss(cost.t)}. Put it in the offer, not on installation day.` : "Typically one of the most expensive surprises. Price it into the offer.",
      evidence: [...[...new Set(oldCab)].map((p) => ({ kind: "photo" as const, photoId: p.id, note: p.analysis?.description })), ...repl?.evidence.filter((e) => e.kind === "transcript") ?? [], ...(cost ? [q(cost)] : [])],
      itemIds: repl ? [repl.itemId] : [], blocksOffer: false,
    });
  }

  // R2 Possible asbestos ----------------------------------------------------------------------
  const asb = withObs("asbestos_suspect");
  if (asb.length) {
    const talked = said(/asbestos|eternit|fibre[- ]cement|corrugated/i);
    push({
      id: "asbestos", level: "storm", kind: talked.length ? "risk" : "overlooked", zone: "roof",
      title: "Possible asbestos roof",
      detail: `Corrugated fibre-cement sheets on ${asb.map((p) => (p.placedIn?.some((s) => /not to cover/i.test(s.title)) ? "a roof not planned for PV" : "the roof")).join(", ")}. Older sheets of this kind may contain asbestos.${talked.length ? "" : " Nobody mentioned it during the visit."}`,
      consequence: "Must be tested before any work on or near it; removal needs a certified contractor. Affects scaffolding and cable routes.",
      evidence: [...asb.map((p) => ({ kind: "photo" as const, photoId: p.id, note: p.analysis?.description })), ...talked.map(q)],
      itemIds: [item(/photos of the roof surfaces/i)?.itemId].filter(Boolean) as string[],
    });
  }

  // R3 Main fuse unknown ------------------------------------------------------------------------
  const fuseSeen = used.map((p) => p.analysis?.readings?.mainFuse).find(Boolean);
  const hcb = item(/service connection box/i);
  const hpPlanned = c.items.some((r) => r.zone === "heating" && r.status === "filled");
  const fusePromise = c.promises.find((p) => /fuse|connection box/i.test(p.subject) && p.status === "broken");
  if (!fuseSeen && hpPlanned) {
    push({
      id: "main-fuse", level: "cloud", kind: fusePromise ? "promise" : "missing", zone: "meter",
      title: "Main fuse rating unknown",
      detail: `A heat pump${c.items.some((r) => /battery|wallbox/i.test(r.value.text ?? "")) ? " plus battery" : ""} draws a lot of current. Without the house connection box photo nobody knows if the main fuse is big enough.${fusePromise ? ` At ${mmss(fusePromise.t)} the consultant said they would photograph it. There is no such photo.` : ""}`,
      consequence: "If it is too small, the grid operator must upgrade the connection: weeks of delay.",
      evidence: fusePromise ? [q(c.segs[fusePromise.segment])] : [],
      itemIds: hcb ? [hcb.itemId] : [],
      fix: { action: "ask_homeowner", label: "Ask the homeowner for a photo", slot: hcb?.slots ? { itemId: hcb.itemId, partId: hcb.slots[0].id } : undefined },
    });
  } else if (fuseSeen) {
    const amps = parseInt(fuseSeen.replace(/.*x\s*/i, ""), 10);
    if (amps && amps < 35) push({ id: "main-fuse-small", level: "storm", kind: "risk", zone: "meter", title: `Main fuse only ${fuseSeen}`, detail: "Likely too small for heat pump plus PV and battery.", evidence: [], itemIds: hcb ? [hcb.itemId] : [] });
  }

  // R4 Other broken photo promises ------------------------------------------------------------
  for (const p of c.promises.filter((x) => x.status === "broken" && x !== fusePromise)) {
    push({ id: `promise-${p.id}`, level: "cloud", kind: "promise", zone: "customer", title: `Announced photo missing (${mmss(p.t)})`, detail: `"${p.quote}" No photo was taken around that time.`, evidence: [q(c.segs[p.segment])], itemIds: [], fix: { action: "retake", label: "Ask for the photo" } });
  }

  // R5 Conflicts ------------------------------------------------------------------------------
  const conflicts = new Map<string, ItemResult[]>();
  for (const r of c.items.filter((x) => x.status === "conflict")) conflicts.set(`${r.title}|${r.note}`, [...(conflicts.get(`${r.title}|${r.note}`) ?? []), r]);
  for (const rs of conflicts.values()) {
    const r = rs[0];
    push({ id: `conflict-${r.itemId}`, level: "cloud", kind: "conflict", zone: r.zone, title: `Conflict: ${r.title.replace(/\s*\(.*\)$/, "")}`, detail: r.note ?? "Sources disagree.", evidence: r.evidence, itemIds: rs.map((x) => x.itemId), fix: { action: "resolve", label: "Decide which is right" } });
  }

  // R6 Listed building --------------------------------------------------------------------------
  const listed = item(/listed/i);
  const timber = withObs("listed_suspect");
  if (timber.length) push({ id: "listed", level: "storm", kind: "overlooked", zone: "roof", title: "Building may be listed", detail: "Half-timbered facade in an old town. Heritage rules can forbid visible PV.", evidence: timber.map((p) => ({ kind: "photo" as const, photoId: p.id })), itemIds: listed ? [listed.itemId] : [] });
  else if (listed && listed.status === "missing") push({ id: "listed-unknown", level: "cloud", kind: "missing", zone: "roof", title: "Heritage protection not asked", detail: "Nobody asked whether the building is listed. One question to the homeowner settles it.", evidence: [], itemIds: [listed.itemId], fix: { action: "ask_homeowner", label: "Ask the homeowner" } });

  // R7 Hot water storage needed ---------------------------------------------------------------------
  const hw = item(/how is hot water supplied/i);
  const hwText = optText(hw) ?? "";
  if (withObs("combi_boiler_no_tank").length || (hwText && !/storage tank/i.test(hwText))) {
    push({ id: "hot-water-tank", level: "cloud", kind: "risk", zone: "heating", title: "New hot water tank needed", detail: "No storage tank today. A heat pump needs one, and it needs floor space.", evidence: hw?.evidence ?? [], itemIds: hw ? [hw.itemId] : [] });
  }

  // R8 Access and ceiling height (from the consultant's measurements) -------------------------------
  const passage = item(/narrowest and lowest passage/i);
  const nums = (passage?.value.text ?? "").match(/(\d{2,3})\s*cm/g)?.map((x) => parseInt(x, 10)) ?? [];
  const ceiling = (c.items.map((r) => r.value.text ?? "").join(" ").match(/ceiling[^.]*?(\d)[.,](\d{2})\s*m/i) || [])[0];
  if (nums.some((n) => n < 80) || ceiling) {
    push({ id: "access", level: "cloud", kind: "risk", zone: "heating", title: "Tight way in, low boiler room", detail: `${passage?.value.text ?? ""} ${ceiling ? "Ceiling too low for a standard buffer tank." : ""}`.trim(), consequence: said(/seven hundred fifteen/i).length ? "Special low tank: +€715 (quoted on site)." : "Plan a compact or low indoor unit.", evidence: passage?.evidence ?? [], itemIds: passage ? [passage.itemId] : [], blocksOffer: false });
  }

  // R9 Neighbour distance -------------------------------------------------------------------------
  const dist = optText(item(/neighbouring buildings/i));
  if (dist && /< 5 m|5-10 m/.test(dist)) push({ id: "noise", level: "cloud", kind: "risk", zone: "outdoor", title: "Heat pump close to neighbours", detail: `Only ${dist} away. Check noise limits before choosing the spot.`, evidence: [], itemIds: [] });

  // R10 Required answers still missing (one flag per zone) ----------------------------------------
  const missing = c.items.filter((r) => r.required && r.status === "missing" && r.type !== "Image" && !flags.some((f) => f.itemIds.includes(r.itemId)));
  const byZone = new Map<string, ItemResult[]>();
  missing.forEach((r) => byZone.set(r.zone, [...(byZone.get(r.zone) ?? []), r]));
  for (const [zone, rs] of byZone) {
    push({ id: `missing-${zone}`, level: "cloud", kind: "missing", zone: zone as Flag["zone"], title: `${rs.length} required answer${rs.length > 1 ? "s" : ""} missing`, detail: rs.map((r) => r.title).join(" · "), evidence: [], itemIds: rs.map((r) => r.itemId), fix: { action: "ask_homeowner", label: "Ask the homeowner" }, blocksOffer: zone !== "grid" });
  }

  // R11 Unusable photos --------------------------------------------------------------------------
  const bad = c.photos.filter((p) => p.quality.issues.length);
  if (bad.length) push({ id: "quality", level: "cloud", kind: "quality", zone: "customer", title: `${bad.length} photo${bad.length > 1 ? "s" : ""} unusable`, detail: bad.map((p) => `${p.quality.issues.join(" + ")}`).join(" · "), evidence: bad.map((p) => ({ kind: "photo" as const, photoId: p.id })), itemIds: [], blocksOffer: false });

  return flags.sort((a, b) => (a.level === b.level ? 0 : a.level === "storm" ? -1 : 1));
}
