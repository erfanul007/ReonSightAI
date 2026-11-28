/** Gradium speech: text to speech for the driveway briefing, speech to text for voice notes. */
const BASE = "https://api.gradium.ai/api";
export const hasGradium = () => !!process.env.GRADIUM_API_KEY;
const VOICE = () => process.env.GRADIUM_VOICE_ID || "Bla6SbVMczYnOhfK";

export async function tts(text: string): Promise<ArrayBuffer> {
  const r = await fetch(`${BASE}/speech/tts`, {
    method: "POST",
    headers: { "x-api-key": process.env.GRADIUM_API_KEY!, "content-type": "application/json" },
    body: JSON.stringify({ text, voice_id: VOICE(), output_format: "wav", only_audio: true }),
  });
  if (!r.ok) throw new Error(`Gradium TTS ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.arrayBuffer();
}

export async function stt(wav: ArrayBuffer, language = "en"): Promise<string> {
  const q = encodeURIComponent(JSON.stringify({ language }));
  const r = await fetch(`${BASE}/speech/asr?json_config=${q}`, {
    method: "POST",
    headers: { "x-api-key": process.env.GRADIUM_API_KEY!, "content-type": "audio/wav" },
    body: wav,
  });
  if (!r.ok) throw new Error(`Gradium STT ${r.status}: ${(await r.text()).slice(0, 200)}`);
  // Newline-delimited JSON: {"type":"text","text":...} pieces, then end_text
  const parts: string[] = [];
  for (const line of (await r.text()).split("\n")) {
    if (!line.trim()) continue;
    const m = JSON.parse(line) as { type: string; text?: string; message?: string };
    if (m.type === "error") throw new Error(`Gradium STT: ${m.message}`);
    if (m.type === "text" && m.text) parts.push(m.text.trim());
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
