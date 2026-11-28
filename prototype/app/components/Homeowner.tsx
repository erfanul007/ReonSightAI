"use client";
import { useEffect, useState } from "react";
import type { Flag, Run } from "@/lib/types";

type Lib = { id: string; url: string; label: string };

/**
 * What the homeowner sees: an SMS with a link, a one-time code (Vonage Verify), then a camera
 * with a ghost outline of the shot we need. Picking from the camera roll uses Reonic's sample photos.
 */
export function Homeowner({ flag, run, onClose, onPhoto, onAnswer }: {
  flag: Flag; run: Run; onClose: () => void; onPhoto: (id: string) => void; onAnswer: (itemId: string, partIds?: string[], text?: string) => void;
}) {
  const [step, setStep] = useState<"sms" | "otp" | "cam" | "answer" | "sent">("sms");
  const [lib, setLib] = useState<Lib[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [req, setReq] = useState<{ requestId: string; demoCode?: string; live: boolean } | null>(null);
  const [err, setErr] = useState("");
  const item = run.items.find((i) => i.itemId === (flag.fix?.slot?.itemId ?? flag.itemIds[0]));
  const isPhoto = item?.type === "Image" || !!flag.fix?.slot;
  const slotTitle = item?.slots?.find((s) => s.id === flag.fix?.slot?.partId)?.title ?? item?.slots?.[0]?.title ?? item?.title ?? flag.title;
  const ask = isPhoto ? `one photo: ${slotTitle.toLowerCase()}` : `one answer: ${item?.title ?? flag.title}`;
  const hint = /connection box|fuse/i.test(slotTitle) ? "The grey box near the meter cabinet. Make the label with the amps readable." : "Fill the frame, good light, no fingers.";

  useEffect(() => { fetch("/api/library").then((r) => r.json()).then(setLib); }, []);

  const startOtp = async () => {
    setStep("otp");
    const r = await fetch("/api/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "start" }) }).then((x) => x.json());
    setReq(r);
  };
  const checkOtp = async () => {
    const r = await fetch("/api/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "check", requestId: req?.requestId, code }) }).then((x) => x.json());
    if (r.ok) { setErr(""); setStep(isPhoto ? "cam" : "answer"); } else setErr(r.error || "Wrong code");
  };
  const upload = async (f: File) => {
    const fd = new FormData();
    fd.append("file", f);
    const r = await fetch("/api/upload", { method: "POST", body: fd }).then((x) => x.json());
    if (r.id) { setStep("sent"); setTimeout(() => onPhoto(r.id), 900); }
  };

  const used = new Set(run.photos.map((p) => p.id));
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="phone-wrap" onClick={onClose}>
        <div className="phone" onClick={(e) => e.stopPropagation()}>
          <div className="status"><span>9:41</span><span>●●● 5G</span></div>

          {step === "sms" && (
            <div className="sms">
              <div className="small" style={{ textAlign: "center", color: "#888" }}>Solar Becker GmbH · SMS</div>
              <div className="bubble">Hi! Thanks for having us today. To finish your offer we only need {ask}. It takes 30 seconds: <a onClick={startOtp} style={{ cursor: "pointer" }}>reonsight.app/v/8F2K</a></div>
              <div className="small" style={{ color: "#888" }}>Sent via Vonage · {run.flags.find((f) => f.id === flag.id)?.title ?? flag.title}</div>
            </div>
          )}

          {step === "otp" && (
            <div className="sms" style={{ justifyContent: "center", textAlign: "center" }}>
              <div style={{ fontSize: 40 }}>🔐</div>
              <b>Confirm it's you</b>
              <div className="small" style={{ color: "#555" }}>We sent a code to the number on your offer. This keeps photos of your home private.</div>
              <div className="otp"><input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••" style={{ width: 160, letterSpacing: 6 }} autoFocus /></div>
              {req?.demoCode && <div className="small" style={{ color: "#888" }}>Demo mode, no Vonage key: code {req.demoCode}</div>}
              {req?.live && <div className="small" style={{ color: "#0a7" }}>Code sent by Vonage Verify</div>}
              {err && <div className="small" style={{ color: "#d33" }}>{err}</div>}
              <button className="iosbtn" onClick={checkOtp} disabled={code.length < 4}>Verify</button>
            </div>
          )}

          {step === "cam" && (
            <div className="cam">
              <div className="view">
                {sel && <img src={lib.find((l) => l.id === sel)?.url} alt="" />}
                <div className="ghost-frame" style={sel ? { borderColor: "#3ddc97" } : undefined}>
                  <span className="lbl">{slotTitle}</span>
                  {!sel && <span style={{ padding: 16 }}>{hint}</span>}
                </div>
              </div>
              <div className="roll">
                {lib.filter((l) => !used.has(l.id)).map((l) => <img key={l.id} src={l.url} alt={l.label} title={l.label} className={sel === l.id ? "sel" : ""} onClick={() => setSel(l.id)} />)}
              </div>
              <div style={{ display: "flex", gap: 8, padding: 10, background: "#0b0f14" }}>
                <label className="iosbtn" style={{ background: "#333", textAlign: "center" }}>📷 Camera<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
                <button className="iosbtn" disabled={!sel} onClick={() => { setStep("sent"); setTimeout(() => onPhoto(sel!), 900); }}>Send photo</button>
              </div>
            </div>
          )}

          {step === "answer" && item && (
            <div className="sms">
              <b>{item.title}</b>
              {item.options?.map((o) => <button key={o.id} className="iosbtn" style={{ background: "#fff", color: "#0a84ff", border: "1px solid #ccd" }} onClick={() => { setStep("sent"); setTimeout(() => onAnswer(item.itemId, [o.id]), 700); }}>{o.text}</button>)}
              {!item.options && <AnswerText onSend={(t) => { setStep("sent"); setTimeout(() => onAnswer(item.itemId, undefined, t), 700); }} />}
            </div>
          )}

          {step === "sent" && (
            <div className="sms" style={{ justifyContent: "center", alignItems: "center", textAlign: "center" }}>
              <div style={{ fontSize: 54 }}>✓</div>
              <b>Thank you!</b>
              <div className="small" style={{ color: "#555" }}>Your installer has it now.</div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function AnswerText({ onSend }: { onSend: (t: string) => void }) {
  const [t, setT] = useState("");
  return (
    <>
      <textarea value={t} onChange={(e) => setT(e.target.value)} style={{ background: "#fff", color: "#111" }} />
      <button className="iosbtn" disabled={!t.trim()} onClick={() => onSend(t)}>Send</button>
    </>
  );
}
