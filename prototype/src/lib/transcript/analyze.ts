import type { PhotoPromise, Role, Segment } from "../types";

// ---------------------------------------------------------------------------
// Stage: speaker roles. Transcripts only say "Speaker 1..4". The consultant is the
// speaker who narrates photos, measures and talks product; everyone else is household.
// ---------------------------------------------------------------------------
const CONSULTANT_CUES =
  /\b(let me (take|get|measure|read|photograph)|i'll (take|photograph|get)|picture|photo|kilowatt|subsid|module|heat load|core hole|scaffold|grid operator|we'd|we do|offer)\b/gi;

export function inferRoles(segs: Segment[]): Record<string, Role> {
  const score: Record<string, number> = {};
  for (const s of segs) {
    score[s.speaker] ??= 0;
    score[s.speaker] += (s.text.match(CONSULTANT_CUES) || []).length + (s.text.trim().endsWith("?") ? 0.5 : 0);
  }
  const consultant = Object.entries(score).sort((a, b) => b[1] - a[1])[0]?.[0];
  return Object.fromEntries(Object.keys(score).map((k) => [k, k === consultant ? "consultant" : "homeowner"]));
}

// ---------------------------------------------------------------------------
// Stage: relevance. Most of a visit is coffee, sales and finance. We keep segments
// that touch the house, the systems or the paperwork.
// ---------------------------------------------------------------------------
const RELEVANT =
  /\b(roof|tile|rafter|pitch|dormer|chimney|meter|fuse|cabinet|boiler|heating|heat pump|hot water|tank|litre|radiator|basement|stairs|door|wide|high|ceiling|wall|insulat|window|neighbour|metres?|garden|scaffold|hedge|pv|solar|battery|wallbox|kilowatt|kwp|owner|bought|listed|heritage|built|fifties|square|floors|date of birth|module (one|two)|grid|core hole|picture|photo|close-up)\b/i;

export function isRelevant(s: Segment): boolean {
  return RELEVANT.test(s.text);
}

// ---------------------------------------------------------------------------
// Stage: spoken numbers. "One E S Y, one one six one, two zero four ..." -> 1ESY1161204...
// and "one point eight point zero, thirty-seven thousand nine hundred six" -> 37906
// ---------------------------------------------------------------------------
const DIGIT: Record<string, string> = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };
const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};

export function wordsToNumber(words: string): number | null {
  const toks = words.toLowerCase().replace(/-/g, " ").split(/[\s,]+/).filter(Boolean);
  let total = 0;
  let cur = 0;
  let seen = false;
  for (const t of toks) {
    if (t in SMALL) { cur += SMALL[t]; seen = true; }
    else if (t === "hundred") { cur *= 100; seen = true; }
    else if (t === "thousand") { total += cur * 1000; cur = 0; seen = true; }
    else if (t === "and") continue;
    else break;
  }
  return seen ? total + cur : null;
}

export type SpokenNumber = { segment: number; t: number; kind: "meter_number" | "reading"; raw: string; value: string };

export function spokenNumbers(segs: Segment[]): SpokenNumber[] {
  const out: SpokenNumber[] = [];
  for (const s of segs) {
    // meter ids: runs of digit words and single capital letters, at least 8 symbols, within one sentence
    for (const sentence of s.text.split(/[.!?]\s+/)) {
      const toks = sentence.split(/[\s,.]+/).filter(Boolean);
      let run: string[] = [];
      let raw: string[] = [];
      const flush = () => {
        if (run.length >= 8 && run.some((c) => /[A-Z]/.test(c))) out.push({ segment: s.i, t: s.t, kind: "meter_number", raw: raw.join(" "), value: run.join("") });
        run = [];
        raw = [];
      };
      for (const tok of toks) {
        const low = tok.toLowerCase();
        if (low in DIGIT) { run.push(DIGIT[low]); raw.push(tok); }
        else if (/^[A-Z]$/.test(tok) && tok !== "I") { run.push(tok); raw.push(tok); }
        else flush();
      }
      flush();
    }
    // readings: "one point eight point zero, <number words>"
    const m = s.text.match(/one point eight point zero[,:]?\s+([a-z\s-]+)/i);
    if (m) {
      const v = wordsToNumber(m[1]);
      if (v !== null) out.push({ segment: s.i, t: s.t, kind: "reading", raw: m[0], value: String(v) });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Stage: photo promises. The consultant narrates the photos they take. Each
// narration is an expected shot; we later match it to an actual photo by time.
// ---------------------------------------------------------------------------
const PROMISE =
  /(let me (get|take|grab) (a |some )?(picture|photo|still|close-up|shot)s?|i'?ll (take|get|grab) (a |some )?(picture|photo|still|close-up)s?|i'?ll photograph|let me photograph|i'?m (going to photograph|taking some stills)|(picture|photo)s? of (that|those|the|where)|close-up (of|on)|(^|\. )photo[,.]|\bphoto\.$|take that again|i'?ve got pictures)/i;

export function extractPromises(segs: Segment[], roles: Record<string, Role>): PhotoPromise[] {
  const out: PhotoPromise[] = [];
  segs.forEach((s, idx) => {
    if (roles[s.speaker] !== "consultant" || !PROMISE.test(s.text)) return;
    const prev = segs[idx - 1];
    const subject = /\b(that|it|this|the whole thing|one|those)\b/i.test(s.text) && prev ? `${prev.text} ${s.text}` : s.text;
    out.push({ id: `pr${s.i}`, segment: s.i, t: s.t, quote: s.text, subject, status: "broken", photoIds: [] });
  });
  return out;
}

export function matchPromises(promises: PhotoPromise[], photos: { id: string; t?: number }[]): PhotoPromise[] {
  const ps = promises.map((p) => ({ ...p, photoIds: [] as string[], status: "broken" as PhotoPromise["status"] }));
  const isRetake = (p: PhotoPromise) => /again/i.test(p.quote);
  const isLater = (p: PhotoPromise) => /\blater\b/i.test(p.quote);
  const anchors = ps.filter((p) => !isRetake(p) && !isLater(p));
  // A photo belongs to the most recent promise before it (max 45 s), or to one spoken just after it (max 15 s).
  for (const ph of photos) {
    if (ph.t === undefined) continue;
    const before = anchors.filter((p) => ph.t! - p.t >= 0 && ph.t! - p.t <= 45).at(-1);
    const after = anchors.find((p) => p.t - ph.t! > 0 && p.t - ph.t! <= 15);
    const target = before ?? after;
    if (target) target.photoIds.push(ph.id);
  }
  for (const p of anchors) if (p.photoIds.length) p.status = "kept";
  for (const p of ps) {
    if (isRetake(p)) {
      const prior = anchors.filter((a) => a.t <= p.t).at(-1);
      if (prior && prior.photoIds.length > 1) {
        prior.status = "retaken";
        p.status = "kept";
        p.photoIds = prior.photoIds.slice(-1);
      }
    } else if (isLater(p)) {
      const later = photos.filter((ph) => ph.t !== undefined && ph.t > p.t && ph.t - p.t < 300);
      const kept = ps.find((q) => q !== p && q.t > p.t && q.t - p.t < 300 && /close-up/i.test(q.quote) && q.photoIds.length);
      if (kept && later.length) {
        p.status = "kept";
        p.photoIds = kept.photoIds;
      }
    }
  }
  return ps;
}
