import { NextResponse } from "next/server";
import { runPipeline } from "@/lib/pipeline/run";
import type { Overrides } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { visitId?: string; overrides?: Overrides };
  const visitId = (body.visitId || "becker").replace(/[^a-z0-9-]/gi, "");
  try {
    return NextResponse.json(await runPipeline(visitId, body.overrides ?? {}));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
