import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Last scorecard written by `npm run eval`. */
export async function GET() {
  const f = path.join(process.cwd(), "data/eval.json");
  return NextResponse.json(fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
}
