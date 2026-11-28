"use client";
import { useEffect, useState } from "react";

type R = { group: string; name: string; why: string; pass: boolean; detail?: string };
type Report = { at: string; pass: number; total: number; ms: number; results: R[] };

/** Stress tests: change the evidence, check the copilot changes its mind, and only then. */
export function Scorecard() {
  const [rep, setRep] = useState<Report | null | undefined>(undefined);
  useEffect(() => { fetch("/api/eval").then((r) => r.json()).then(setRep).catch(() => setRep(null)); }, []);
  if (rep === undefined) return <div className="panel small muted">Loading scorecard…</div>;
  if (!rep) return <div className="panel small muted">No scorecard yet. Run <span className="mono">npm run eval</span>.</div>;
  const groups = [...new Set(rep.results.map((r) => r.group))];
  return (
    <div className="panel scorecard">
      <div className="panel-h" style={{ padding: 0, marginBottom: 10 }}>
        <h2>Scorecard</h2>
        <span className="small muted">We remove and add evidence and check that the copilot changes its answer, and only then. {rep.pass} of {rep.total} pass · {(rep.ms / 1000).toFixed(1)} s · <span className="mono">npm run eval</span></span>
      </div>
      <div className="sc-grid">
        {groups.map((g) => (
          <div key={g} className="sc-group">
            <div className="mono small muted" style={{ letterSpacing: ".08em", textTransform: "uppercase", marginBottom: 6 }}>{g}</div>
            {rep.results.filter((r) => r.group === g).map((r) => (
              <div key={r.name} className={`sc-row ${r.pass ? "ok" : "fail"}`}>
                <span className="sc-dot">{r.pass ? "✓" : "✕"}</span>
                <div>
                  <div className="small"><b>{r.name}</b>{r.detail && <span className="mono muted"> · {r.detail}</span>}</div>
                  <div className="small muted">{r.why}</div>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
