import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** The Reonic sample photos, offered as "the homeowner's camera roll" in the demo. */
export async function GET() {
  const fx = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/fixtures/photo-analysis.json"), "utf8")) as Record<string, { description: string }>;
  const ids = fs.readdirSync(path.join(process.cwd(), "public/photos")).filter((f) => f.endsWith(".jpg")).map((f) => f.replace(".jpg", "")).sort();
  return NextResponse.json(ids.map((id) => ({ id, url: `/photos/${id}.jpg`, label: fx[id]?.description ?? "" })));
}
