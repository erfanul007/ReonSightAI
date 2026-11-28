import sharp from "sharp";

/** Deterministic photo quality metrics. No AI involved: cheap, explainable, testable. */
export type QualityMetrics = {
  sharpness: number; // variance of the Laplacian on a 512px greyscale copy; low = blurry
  brightness: number; // mean luma 0..255
  clippedHighlights: number; // share of pixels >= 250 (glare, reflections, sun)
  centreGlare: number; // share of clipped pixels in the central box, where the subject usually is
  crushedShadows: number; // share of pixels <= 18 (too dark)
  dhash: string; // 64-bit difference hash, hex, for near-duplicate detection
};

export type QualityIssue = "blurry" | "too_dark" | "glare" | "duplicate";

export const QUALITY_THRESHOLDS = {
  blurry: 60,
  tooDarkMean: 75,
  tooDarkShare: 0.3,
  glareShare: 0.08,
  centreGlare: 0.02,
  duplicateHamming: 6,
};

export async function measure(input: string | Buffer): Promise<QualityMetrics> {
  const W = 512;
  const { data, info } = await sharp(input)
    .rotate()
    .resize({ width: W, withoutEnlargement: false })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  let sum = 0;
  let hi = 0;
  let lo = 0;
  let cHi = 0;
  let cN = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    sum += v;
    if (v >= 250) hi++;
    if (v <= 18) lo++;
    const x = i % w;
    const y = (i / w) | 0;
    if (x > w * 0.25 && x < w * 0.75 && y > h * 0.25 && y < h * 0.75) {
      cN++;
      if (v >= 250) cHi++;
    }
  }
  // Laplacian (4-neighbour) variance
  let n = 0;
  let mean = 0;
  let m2 = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = data[i - 1] + data[i + 1] + data[i - w] + data[i + w] - 4 * data[i];
      n++;
      const d = lap - mean;
      mean += d / n;
      m2 += d * (lap - mean);
    }
  }
  const dh = await sharp(input).rotate().resize(9, 8, { fit: "fill" }).greyscale().raw().toBuffer();
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += dh[y * 9 + x] > dh[y * 9 + x + 1] ? "1" : "0";
  const dhash = BigInt("0b" + bits).toString(16).padStart(16, "0");
  return {
    sharpness: Math.round(m2 / n),
    brightness: Math.round(sum / data.length),
    clippedHighlights: +(hi / data.length).toFixed(4),
    centreGlare: +(cHi / Math.max(1, cN)).toFixed(4),
    crushedShadows: +(lo / data.length).toFixed(4),
    dhash,
  };
}

export function hamming(a: string, b: string): number {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b);
  let c = 0;
  while (x) {
    c += Number(x & 1n);
    x >>= 1n;
  }
  return c;
}

export function issuesFor(m: QualityMetrics): QualityIssue[] {
  const t = QUALITY_THRESHOLDS;
  const out: QualityIssue[] = [];
  if (m.sharpness < t.blurry) out.push("blurry");
  if (m.brightness < t.tooDarkMean || m.crushedShadows > t.tooDarkShare) out.push("too_dark");
  if (m.clippedHighlights > t.glareShare || m.centreGlare > t.centreGlare) out.push("glare");
  return out;
}
