"use client";
import { useRef, useState } from "react";
import type { Flag, Run } from "@/lib/types";

/** What a senior consultant would say before the junior drives off. */
export function briefing(run: Run, flags: Flag[]): string {
  const storms = flags.filter((f) => f.level === "storm");
  const asks = flags.filter((f) => f.fix?.action === "ask_homeowner" || f.kind === "promise");
  const lines = [
    run.forecast.ready ? "Good news. This visit is ready to plan." : `Before you leave the driveway: this visit is blocked by ${run.forecast.blockers.length} thing${run.forecast.blockers.length === 1 ? "" : "s"}.`,
    ...storms.map((f) => `${f.title}. ${f.detail.split(". ")[0]}.`),
    ...asks.slice(0, 2).map((f) => `Still open: ${f.title.toLowerCase()}. You are still on site, so ${f.kind === "promise" || f.fix?.slot ? "take that photo now" : "ask before you go"}.`),
  ];
  return lines.join(" ");
}

/** Plays text with Gradium; falls back to the browser's voice without a key. */
export function SpeakButton({ text, label = "🔊 Driveway briefing" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [src, setSrc] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);
  const stop = () => { audio.current?.pause(); speechSynthesis?.cancel(); setState("idle"); };
  const play = async () => {
    if (state !== "idle") return stop();
    setState("loading");
    const r = await fetch("/api/voice/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }).catch(() => null);
    if (r?.status === 200) {
      const a = new Audio(URL.createObjectURL(await r.blob()));
      audio.current = a; a.onended = () => setState("idle"); setSrc("Gradium");
      setState("playing"); await a.play();
    } else {
      const u = new SpeechSynthesisUtterance(text); u.lang = "en-GB"; u.rate = 1.05;
      u.onend = () => setState("idle"); setSrc("browser voice");
      setState("playing"); speechSynthesis.speak(u);
    }
  };
  return (
    <button className="btn small" onClick={play} title={text}>
      {state === "loading" ? "…" : state === "playing" ? "■ Stop" : label}
      {src && state === "playing" && <span className="mono muted" style={{ marginLeft: 6, fontSize: 10 }}>{src}</span>}
    </button>
  );
}

/** Hold-free voice note: record, encode WAV in the browser, transcribe with Gradium. */
export function VoiceNote({ onText }: { onText: (t: string) => void }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [msg, setMsg] = useState("");
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream); const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setMsg("Transcribing…");
        const wav = await toWav(new Blob(chunks));
        const r = await fetch("/api/voice/stt", { method: "POST", headers: { "content-type": "audio/wav" }, body: wav }).then((x) => x.json());
        if (r.text) { onText(r.text); setMsg("Transcribed by Gradium"); } else setMsg(r.error ?? "Could not transcribe");
      };
      mr.start(); setRec(mr); setMsg("Recording… tap again to stop");
    } catch { setMsg("No microphone access"); }
  };
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
      <button className={`btn small ${rec ? "rec" : ""}`} onClick={() => { if (rec) { rec.stop(); setRec(null); } else start(); }}>{rec ? "■ Stop" : "🎙 Voice note"}</button>
      {msg && <span className="small muted">{msg}</span>}
    </span>
  );
}

async function toWav(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext({ sampleRate: 24000 });
  const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
  const pcm = buf.getChannelData(0);
  const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); out.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, 24000, true); out.setUint32(28, 48000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  w(36, "data"); out.setUint32(40, pcm.length * 2, true);
  pcm.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  ctx.close();
  return new Blob([out], { type: "audio/wav" });
}
