"use client";
import type { Evidence, PhotoView, Run, Status } from "@/lib/types";

export const STATUS: Record<Status, { c: string; label: string }> = {
  filled: { c: "var(--good)", label: "Filled" },
  missing: { c: "var(--cloud)", label: "Missing" },
  conflict: { c: "var(--storm)", label: "Conflict" },
  needs_human: { c: "var(--human)", label: "Needs human" },
  human_only: { c: "var(--na)", label: "Signature" },
  not_applicable: { c: "var(--na)", label: "Not applicable" },
};

export const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export function photoUrl(run: Run, id: string) {
  return run.photos.find((p) => p.id === id)?.url ?? (id.startsWith("u") ? `/api/photo/${id}` : `/photos/${id}.jpg`);
}

export function EvChip({ e, run, onOpen }: { e: Evidence; run: Run; onOpen?: (e: Evidence) => void }) {
  if (e.kind === "photo") {
    const p = run.photos.find((x) => x.id === e.photoId);
    return (
      <span className="chip" onClick={(ev) => { ev.stopPropagation(); onOpen?.(e); }}>
        📷 {e.photoId}
        <span className="tip">
          <img src={photoUrl(run, e.photoId)} alt="" />
          {e.note ?? p?.analysis?.description}
        </span>
      </span>
    );
  }
  if (e.kind === "transcript") {
    return (
      <span className={`chip ${e.role}`} onClick={(ev) => { ev.stopPropagation(); onOpen?.(e); }}>
        🗣 {mmss(e.t)}
        <span className="tip">
          <div className="small muted mono" style={{ marginBottom: 4 }}>{e.role} · {e.speaker} · {mmss(e.t)}</div>
          “{e.quote}”
        </span>
      </span>
    );
  }
  if (e.kind === "user") return <span className="chip user">✎ planner</span>;
  return <span className="chip">⚙ rule</span>;
}

export function Thumbs({ ids, run }: { ids: string[]; run: Run }) {
  return (
    <div className="thumbs">
      {ids.map((id) => <img key={id} className="thumb" src={photoUrl(run, id)} alt={id} />)}
    </div>
  );
}

export function PhotoTags({ p }: { p: PhotoView }) {
  return (
    <>
      {p.quality.issues.map((i) => <span key={i} className="tag bad">{i.replace(/_/g, " ")}</span>)}
      {p.analysis?.observations.filter((o) => /asbestos|old_meter|screw|wooden|listed|half_timbered|combi/.test(o)).map((o) => <span key={o} className="tag risk">{o.replace(/_/g, " ")}</span>)}
    </>
  );
}

export function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
      <path d="M4 15 L16 5 L28 15" fill="none" stroke="var(--cyan)" strokeWidth="2.2" strokeLinejoin="round" />
      <rect x="7" y="14" width="18" height="13" rx="2" fill="none" stroke="var(--cyan)" strokeWidth="2.2" />
      <circle cx="16" cy="20.5" r="3.6" fill="none" stroke="var(--good)" strokeWidth="2.2" />
      <circle cx="16" cy="20.5" r="1.2" fill="var(--good)" />
    </svg>
  );
}
