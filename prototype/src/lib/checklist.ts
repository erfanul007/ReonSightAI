import type { Checklist, ChecklistItem, ConditionalAction } from "./checklist.types";
import type { Zone } from "./types";

export type FlatItem = {
  item: ChecklistItem;
  blockIndex: number;
  block: string;
  segment: string;
  blockCond?: ConditionalAction;
  segmentCond?: ConditionalAction;
};

export const FILLABLE = new Set(["Radio", "Checkbox", "Freetext", "Image"]);

export function flatten(cl: Checklist): FlatItem[] {
  const out: FlatItem[] = [];
  cl.blocks.forEach((b, bi) =>
    b.segments.forEach((s) =>
      s.items.forEach((item) =>
        out.push({ item, blockIndex: bi, block: b.name, segment: s.name, blockCond: b.conditionalAction, segmentCond: s.conditionalAction }),
      ),
    ),
  );
  return out;
}

/** Zone on the house drawing. Keyword based so it works for any checklist built from the same blocks. */
export function zoneOf(f: FlatItem): Zone {
  const s = `${f.block} ${f.segment} ${"title" in f.item ? f.item.title : ""}`.toLowerCase();
  if (/grid operator|registration/.test(f.block.toLowerCase())) return "grid";
  if (/meter|z[äa]hler|connection box/.test(s)) return "meter";
  if (/roof|tile|scaffold|dach/.test(s)) return "roof";
  if (/outdoor|outside|neighbour|garden/.test(s)) return "outdoor";
  if (/heat|hot water|boiler|heating|solar thermal|indoor|passage/.test(s)) return "heating";
  return "customer";
}

/** Evaluates show/hide conditions against the current answers (partFilled semantics from checklist.types.ts). */
export function isVisible(f: FlatItem, filledParts: (itemId: string, partId: string) => boolean): boolean {
  const check = (c?: ConditionalAction) => {
    if (!c) return true;
    const holds = filledParts(c.condition.itemId, c.condition.partId) === c.condition.filled;
    return c.action === "show" ? holds : !holds;
  };
  return check(f.blockCond) && check(f.segmentCond) && check(f.item.conditionalAction);
}

export function isRequired(item: ChecklistItem): boolean {
  if (item.type === "Radio" || item.type === "Freetext" || item.type === "Signature") return item.required;
  if (item.type === "Checkbox") return item.parts.some((p) => p.required);
  if (item.type === "Image") return item.parts.some((p) => p.required);
  return false;
}
