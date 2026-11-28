import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
const MAX = 15 * 1024 * 1024;

/** Accepts one image, normalises it to JPEG and stores it under data/uploads. */
export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "no file" }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "file too large" }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  let jpg: Buffer;
  try {
    jpg = await sharp(buf).rotate().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  } catch {
    return NextResponse.json({ error: "not an image" }, { status: 415 });
  }
  const id = `u${Date.now().toString(36)}`;
  const dir = path.join(process.cwd(), "data", "uploads");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.jpg`), jpg);
  return NextResponse.json({ id });
}
