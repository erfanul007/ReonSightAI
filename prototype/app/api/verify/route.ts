import crypto from "node:crypto";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * Two-factor check before a homeowner can upload photos of their home.
 * Trigger: the homeowner opens the SMS link. Delivery: Vonage Verify sends an OTP to their phone.
 * Verification: we check the code with Vonage. Result: upload unlocked, or denied.
 *
 * Needs VONAGE_API_KEY, VONAGE_API_SECRET and HOMEOWNER_PHONE (E.164, e.g. 4917612345678).
 * Without them it runs in demo mode: the code is generated here and shown on screen.
 */
const demo = new Map<string, { code: string; exp: number; tries: number }>();

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { action?: string; requestId?: string; code?: string };
  const key = process.env.VONAGE_API_KEY;
  const secret = process.env.VONAGE_API_SECRET;
  const phone = process.env.HOMEOWNER_PHONE;
  const live = !!(key && secret && phone);

  if (body.action === "start") {
    if (live) {
      const r = await fetch("https://api.nexmo.com/verify/json", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ api_key: key!, api_secret: secret!, number: phone!, brand: process.env.VONAGE_BRAND || "ReonSight", code_length: "6" }),
      }).then((x) => x.json());
      if (r.status !== "0") return NextResponse.json({ error: r.error_text || "Vonage error" }, { status: 502 });
      return NextResponse.json({ requestId: r.request_id, live: true });
    }
    const requestId = crypto.randomUUID();
    const code = String(crypto.randomInt(100000, 999999));
    demo.set(requestId, { code, exp: Date.now() + 5 * 60_000, tries: 0 });
    return NextResponse.json({ requestId, demoCode: code, live: false });
  }

  if (body.action === "check") {
    const code = String(body.code || "").replace(/\D/g, "");
    if (!body.requestId || !code) return NextResponse.json({ ok: false, error: "Missing code" }, { status: 400 });
    if (live) {
      const r = await fetch("https://api.nexmo.com/verify/check/json", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ api_key: key!, api_secret: secret!, request_id: body.requestId, code }),
      }).then((x) => x.json());
      return NextResponse.json(r.status === "0" ? { ok: true } : { ok: false, error: r.error_text || "Wrong code" });
    }
    const d = demo.get(body.requestId);
    if (!d || d.exp < Date.now()) return NextResponse.json({ ok: false, error: "Code expired" });
    if (++d.tries > 5) { demo.delete(body.requestId); return NextResponse.json({ ok: false, error: "Too many attempts" }); }
    const ok = crypto.timingSafeEqual(Buffer.from(d.code), Buffer.from(code.padEnd(d.code.length, "x").slice(0, d.code.length)));
    if (ok) demo.delete(body.requestId);
    return NextResponse.json(ok ? { ok: true } : { ok: false, error: "Wrong code" });
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
