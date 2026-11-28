import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { FlatItem } from "../checklist";
import type { Candidate, PhotoAnalysis, Role, Segment } from "../types";

/**
 * The two AI stages of the pipeline. Everything else is deterministic code.
 *
 *  1. analyzePhoto   : one photo -> slots it belongs to, observations, readings, answers it supports
 *  2. extractClaims  : relevant transcript segments -> candidate answers per checklist item, with segment ids
 *
 * With GEMINI_API_KEY set these call Gemini (structured JSON output) and cache results on disk.
 * Without a key they replay hand-labelled fixtures, and the UI says "replay".
 */

const ROOT = process.cwd();
const CACHE = path.join(ROOT, "data", "cache");
export const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
export const hasGemini = () => !!process.env.GEMINI_API_KEY;

const readJson = <T,>(p: string): T => JSON.parse(fs.readFileSync(p, "utf8"));

function cached<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const file = path.join(CACHE, crypto.createHash("sha1").update(key).digest("hex") + ".json");
  if (fs.existsSync(file)) return Promise.resolve(readJson<T>(file));
  return compute().then((v) => {
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(v, null, 1));
    return v;
  });
}

// --- aliases keep prompts short and stop the model from mangling UUIDs -------------------
export type Catalog = { alias: Record<string, string>; text: string; slotText: string };

export function buildCatalog(items: FlatItem[]): Catalog {
  const alias: Record<string, string> = {};
  const lines: string[] = [];
  const slots: string[] = [];
  let n = 0;
  for (const f of items) {
    const it = f.item;
    if (!["Radio", "Checkbox", "Freetext", "Image"].includes(it.type)) continue;
    const a = `I${++n}`;
    alias[a] = it.id;
    const t = "title" in it ? it.title : "";
    if (it.type === "Image") {
      it.parts.forEach((p, k) => {
        alias[`${a}.${k + 1}`] = p.id;
        slots.push(`${a}.${k + 1}: [${f.block} / ${f.segment}] ${t} -> ${p.title}${p.description ? ` (${p.description})` : ""}`);
      });
      continue;
    }
    const desc = "description" in it && it.description ? ` | hint: ${it.description.replace(/\s+/g, " ").slice(0, 160)}` : "";
    if (it.type === "Radio" || it.type === "Checkbox") {
      const opts = it.parts.map((p, k) => { alias[`${a}.${k + 1}`] = p.id; return `${a}.${k + 1}=${p.text}`; }).join("; ");
      lines.push(`${a} [${it.type === "Radio" ? "pick one" : "pick all that apply"}] [${f.block} / ${f.segment}] ${t}${desc} | options: ${opts}`);
    } else {
      lines.push(`${a} [free text] [${f.block} / ${f.segment}] ${t}${desc}`);
    }
  }
  return { alias, text: lines.join("\n"), slotText: slots.join("\n") };
}

async function gemini(parts: unknown[], schema: object): Promise<any> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const res = await ai.models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: parts as any }],
    config: { responseMimeType: "application/json", responseSchema: schema as any, temperature: 0.1 },
  });
  return JSON.parse(res.text ?? "{}");
}

const OBS_VOCAB =
  "old_meter_cabinet, wooden_board, screw_fuses, no_free_meter_space, modern_meter_cabinet, ferraris_meter, digital_meter, main_fuse_label, corrugated_fibre_cement, asbestos_suspect, beaver_tail, frankfurt_pan, flat_roof, roof_obstacle_chimney, roof_obstacle_dormer, shading_tree, existing_solar_thermal, existing_solar_or_pv, existing_wallbox, oil_boiler, oil_tanks, gas_boiler, hot_water_tank, combi_boiler_no_tank, instantaneous_heater, half_timbered, listed_suspect, tight_space_neighbour, narrow_passage, access_path, finger_in_frame, reflection, too_dark";

const PHOTO_SCHEMA = {
  type: "object",
  properties: {
    description: { type: "string" },
    slots: { type: "array", items: { type: "object", properties: { slot: { type: "string" }, confidence: { type: "number" } }, required: ["slot", "confidence"] } },
    observations: { type: "array", items: { type: "string" } },
    answers: { type: "array", items: { type: "object", properties: { item: { type: "string" }, options: { type: "array", items: { type: "string" } }, text: { type: "string" }, confidence: { type: "number" }, why: { type: "string" } }, required: ["item", "confidence", "why"] } },
    reading180: { type: "string" },
    meterNumber: { type: "string" },
    mainFuse: { type: "string" },
    issues: { type: "array", items: { type: "string" } },
  },
  required: ["description", "slots", "observations", "answers", "issues"],
};

export async function analyzePhoto(photoId: string, file: string, cat: Catalog): Promise<PhotoAnalysis & { source: "gemini" | "replay" }> {
  if (!hasGemini()) {
    const fx = readJson<Record<string, PhotoAnalysis>>(path.join(ROOT, "data/fixtures/photo-analysis.json"))[photoId];
    return { ...(fx ?? { photoId, description: "No replay label for this photo", slots: [], observations: [], answers: [], readings: {}, issues: [] }), source: "replay" };
  }
  const bytes = fs.readFileSync(file);
  const key = `photo|${MODEL}|${crypto.createHash("sha1").update(bytes).digest("hex")}|${crypto.createHash("sha1").update(cat.slotText + cat.text).digest("hex")}`;
  const raw = await cached(key, () =>
    gemini(
      [
        { inlineData: { mimeType: "image/jpeg", data: bytes.toString("base64") } },
        {
          text: `You are a senior solar and heat pump site surveyor checking one photo from a home visit.
Return JSON only.
1. description: one factual sentence of what is visible.
2. slots: which upload slots this photo belongs in (0-2), from this list, with confidence 0-1. Empty if none fits.
${cat.slotText}
3. observations: tags from this vocabulary that are clearly visible: ${OBS_VOCAB}
4. answers: checklist answers this photo alone supports. Use item ids and option ids from the list below. Only answer what is visible. Never guess.
${cat.text}
5. reading180 / meterNumber / mainFuse: exact digits only if legible.
6. issues: any of blurry, too_dark, reflection, finger, obstructed, wrong_subject.`,
        },
      ],
      PHOTO_SCHEMA,
    ),
  );
  return {
    photoId,
    source: "gemini",
    description: raw.description,
    slots: (raw.slots || []).flatMap((s: any) => {
      const [it, pt] = [s.slot.split(".")[0], s.slot];
      return cat.alias[it] && cat.alias[pt] ? [{ itemId: cat.alias[it], partId: cat.alias[pt], confidence: s.confidence }] : [];
    }),
    observations: raw.observations || [],
    answers: (raw.answers || []).flatMap((a: any) =>
      cat.alias[a.item] ? [{ itemId: cat.alias[a.item], partIds: (a.options || []).map((o: string) => cat.alias[o]).filter(Boolean), text: a.text, confidence: a.confidence, why: a.why }] : [],
    ),
    readings: { reading180: raw.reading180 || undefined, meterNumber: raw.meterNumber || undefined, mainFuse: raw.mainFuse || undefined },
    issues: raw.issues || [],
  };
}

const CLAIMS_SCHEMA = {
  type: "object",
  properties: {
    answers: {
      type: "array",
      items: {
        type: "object",
        properties: { item: { type: "string" }, options: { type: "array", items: { type: "string" } }, text: { type: "string" }, segments: { type: "array", items: { type: "integer" } }, confidence: { type: "number" }, why: { type: "string" }, notApplicable: { type: "boolean" }, pending: { type: "boolean" } },
        required: ["item", "segments", "confidence", "why"],
      },
    },
  },
  required: ["answers"],
};

export type RawClaim = { itemId: string; partIds?: string[]; text?: string; segments: number[]; role?: Role; confidence: number; why: string; notApplicable?: boolean; pending?: boolean };

export async function extractClaims(fixture: string | undefined, segs: (Segment & { role: Role })[], cat: Catalog): Promise<{ claims: RawClaim[]; source: "gemini" | "replay" }> {
  if (!hasGemini()) {
    const claims = fixture ? readJson<RawClaim[]>(path.join(ROOT, "data/fixtures", fixture)) : [];
    return { claims, source: "replay" };
  }
  const convo = segs.map((s) => `#${s.i} [${s.role}] ${s.text}`).join("\n");
  const key = `claims|${MODEL}|${crypto.createHash("sha1").update(convo + cat.text).digest("hex")}`;
  const raw = await cached(key, () =>
    gemini(
      [
        {
          text: `You fill an installer's site-visit checklist from the conversation between a consultant and a homeowner.
Rules:
- Only answer an item when the conversation states it. Cite the segment numbers (#) you used.
- If the homeowner and the consultant disagree, return BOTH answers as separate entries.
- Never invent. Leave items out instead.
- Free text answers: short, factual, with numbers and units.
- Signature items are never answered.
- If the conversation makes an item not applicable (e.g. no existing system, nothing fed in), return it with notApplicable=true.
- If the conversation says it will be delivered later (e.g. a signed form), return it with pending=true.
Checklist items:
${cat.text}

Conversation (only segments about the house, systems and paperwork):
${convo}`,
        },
      ],
      CLAIMS_SCHEMA,
    ),
  );
  const claims: RawClaim[] = (raw.answers || []).flatMap((a: any) =>
    cat.alias[a.item]
      ? [{ itemId: cat.alias[a.item], partIds: (a.options || []).map((o: string) => cat.alias[o]).filter(Boolean), text: a.text || undefined, segments: a.segments || [], confidence: a.confidence, why: a.why, notApplicable: a.notApplicable || undefined, pending: a.pending || undefined }]
      : [],
  );
  return { claims, source: "gemini" };
}

export function claimToCandidate(c: RawClaim, segs: (Segment & { role: Role })[]): Candidate {
  const ev = c.segments.map((i) => segs.find((s) => s.i === i)).filter(Boolean) as (Segment & { role: Role })[];
  const role = ev.length ? (ev.some((s) => s.role === "consultant") ? (ev.every((s) => s.role === "consultant") ? "consultant" : c.role ?? "consultant") : "homeowner") : c.role;
  return {
    itemId: c.itemId,
    partIds: c.partIds?.length ? c.partIds : undefined,
    text: c.text,
    source: "transcript",
    role: c.role ?? role,
    confidence: c.confidence,
    why: c.why,
    tag: c.notApplicable ? "not_applicable" : c.pending ? "pending" : undefined,
    evidence: ev.map((s) => ({ kind: "transcript" as const, segment: s.i, t: s.t, speaker: s.speaker, role: s.role, quote: s.text })),
  };
}
