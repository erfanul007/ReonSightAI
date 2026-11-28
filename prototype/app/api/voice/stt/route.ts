import { NextResponse } from "next/server";
import { hasGradium, stt } from "@/lib/voice";

export const runtime = "nodejs";

/** Body: a WAV recording. Returns { text }. */
export async function POST(req: Request) {
  if (!hasGradium()) return NextResponse.json({ error: "Voice notes need GRADIUM_API_KEY in .env.local" }, { status: 501 });
  const buf = await req.arrayBuffer();
  if (buf.byteLength > 10_000_000) return NextResponse.json({ error: "Recording too long" }, { status: 413 });
  try {
    return NextResponse.json({ text: await stt(buf), voice: "gradium" });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
