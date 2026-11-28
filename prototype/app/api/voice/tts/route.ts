import { NextResponse } from "next/server";
import { hasGradium, tts } from "@/lib/voice";

export const runtime = "nodejs";

/** 204 means "no Gradium key": the browser falls back to its own voice. */
export async function POST(req: Request) {
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text?.trim()) return NextResponse.json({ error: "No text" }, { status: 400 });
  if (!hasGradium()) return new Response(null, { status: 204 });
  try {
    return new Response(await tts(text.slice(0, 2000)), { headers: { "content-type": "audio/wav", "x-voice": "gradium" } });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
