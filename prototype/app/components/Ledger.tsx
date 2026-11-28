"use client";
import type { Run } from "@/lib/types";
import { mmss, photoUrl } from "./bits";

export function Ledger({ run, onAsk }: { run: Run; onAsk: () => void }) {
  const D = Math.max(run.visit.durationS, 60);
  const W = 1000;
  const X = (t: number) => 30 + (t / D) * (W - 60);
  const timed = run.photos.filter((p) => p.t !== undefined);
  const ticks = Array.from({ length: Math.floor(D / 300) + 1 }, (_, i) => i * 300);
  const broken = run.promises.filter((p) => p.status === "broken");
  return (
    <div className="panel ledger">
      <div className="panel-h" style={{ padding: 0, marginBottom: 6 }}>
        <h2>Photo promise ledger</h2>
        <span className="small muted">Every time the consultant says “I'll take a picture”, we expect a photo. {run.promises.length - broken.length} of {run.promises.length} found.</span>
      </div>
      <svg viewBox={`0 0 ${W} 250`} role="img" aria-label="Timeline of announced photos and photos taken">
        <line x1="30" x2={W - 30} y1="120" y2="120" stroke="var(--line-strong)" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={X(t)} x2={X(t)} y1="116" y2="124" stroke="var(--line-strong)" />
            <text x={X(t)} y="140" textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">{mmss(t)}</text>
          </g>
        ))}
        <text x="30" y="22" fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">CONSULTANT SAYS “I'LL TAKE A PICTURE”</text>
        <text x="30" y="166" fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">PHOTOS TAKEN</text>
        {run.promises.map((p) =>
          p.photoIds.map((id) => {
            const ph = timed.find((x) => x.id === id);
            return ph ? <line key={p.id + id} x1={X(p.t)} y1="78" x2={X(ph.t!)} y2="178" stroke="rgba(61,220,151,.45)" /> : null;
          }),
        )}
        {run.promises.map((p) => {
          const c = p.status === "broken" ? "var(--storm)" : "var(--good)";
          return (
            <g key={p.id}>
              <path d={`M${X(p.t)} 62 l9 9 l-9 9 l-9 -9 z`} fill={c} />
              {p.status === "broken" && (
                <g>
                  <line x1={X(p.t)} x2={X(p.t)} y1="80" y2="120" stroke={c} strokeDasharray="3 3" />
                  <text x={X(p.t)} y="48" textAnchor="middle" fontSize="12" fontWeight="700" fill={c}>missing · {mmss(p.t)}</text>
                </g>
              )}
            </g>
          );
        })}
        {timed.map((p, i) => (
          <g key={p.id}>
            <image href={p.url} x={X(p.t!) - 18} y={178 + (i % 2) * 34} width="36" height="30" preserveAspectRatio="xMidYMid slice" opacity={p.rejected ? 0.4 : 1} />
            <rect x={X(p.t!) - 18} y={178 + (i % 2) * 34} width="36" height="30" fill="none" stroke={p.rejected ? "var(--cloud)" : "var(--line-strong)"} />
          </g>
        ))}
      </svg>
      <div className="plist">
        {run.promises.map((p) => (
          <div key={p.id} className={`pcard ${p.status === "broken" ? "broken" : ""}`}>
            {p.photoIds[0] ? <img className="ph" src={photoUrl(run, p.photoIds.at(-1)!)} alt="" /> : <div className="ph">✕</div>}
            <div>
              <div className="mono small" style={{ color: p.status === "broken" ? "var(--storm)" : "var(--good)" }}>{mmss(p.t)} · {p.status === "broken" ? "announced, never taken" : p.status === "retaken" ? "retaken after a bad shot" : p.lateBy ? "sent later by the homeowner" : "kept"}</div>
              <div className="small">“{p.quote}”</div>
              {p.status === "broken" && <button className="btn small" style={{ marginTop: 6 }} onClick={onAsk}>📱 Ask the homeowner for it</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
