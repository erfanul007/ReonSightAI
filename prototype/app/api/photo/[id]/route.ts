import fs from "node:fs";
import { photoFile } from "@/lib/pipeline/run";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[a-z0-9]+$/i.test(id)) return new Response("bad id", { status: 400 });
  const f = photoFile(id);
  if (!fs.existsSync(f)) return new Response("not found", { status: 404 });
  return new Response(fs.readFileSync(f), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=3600" } });
}
