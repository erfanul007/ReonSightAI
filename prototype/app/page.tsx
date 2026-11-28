"use client";
import { SpeakButton, VoiceNote, briefing } from "./components/Voice";
import { Scorecard } from "./components/Scorecard";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Evidence, Flag, ItemResult, Overrides, Run, Zone } from "@/lib/types";
import { House, ZONES } from "./components/House";
import { EvChip, Logo, PhotoTags, STATUS, Thumbs, mmss, photoUrl } from "./components/bits";
import { Homeowner } from "./components/Homeowner";
import { Ledger } from "./components/Ledger";

type Tab = "checklist" | "ledger" | "photos" | "transcript" | "score";

export default function Page() {
  const [run, setRun] = useState<Run | null>(null);
  const [ov, setOv] = useState<Overrides>({});
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState(0);
  const [tab, setTab] = useState<Tab>("checklist");
  const [zone, setZone] = useState<Zone | undefined>();
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [openEv, setOpenEv] = useState<Evidence | null>(null);
  const [ask, setAsk] = useState<Flag | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const first = useRef(true);

  const execute = useCallback(async (next: Overrides, animate: boolean) => {
    setBusy(true);
    const res = await fetch("/api/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitId: "becker", overrides: next }) });
    const data = (await res.json()) as Run;
    setBusy(false);
    if (animate) {
      setRevealed(0);
      setRun(data);
      data.stages.forEach((_, i) => setTimeout(() => setRevealed(i + 1), 260 * (i + 1)));
    } else {
      setRun(data);
      setRevealed(data.stages.length);
    }
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; execute({}, true); }
  }, [execute]);

  const update = (fn: (o: Overrides) => Overrides, msg?: string) => {
    const next = fn(ov);
    setOv(next);
    execute(next, false);
    if (msg) { setToast(msg); setTimeout(() => setToast(null), 2600); }
  };

  const showAll = !!run && revealed >= run.stages.length;
  const flags = showAll ? run!.flags : [];
  const items = run?.items ?? [];

  return (
    <>
      <header className="top">
        <div className="logo"><Logo /> ReonSight <small>Site visit copilot</small></div>
        {run && (
          <div className="visit">
            <b>{run.visit.title}</b>
            <span className="small muted">{run.visit.meetingName} · {mmss(run.visit.durationS)} conversation · {run.photos.length} photos</span>
          </div>
        )}
        <div className="spacer" />
        {run && <span className={`badge ${run.mode === "gemini" ? "live" : "replay"}`} title={run.mode === "gemini" ? "AI stages run on Gemini" : "No GEMINI_API_KEY: AI stages replay hand-labelled answers"}>{run.mode === "gemini" ? "● Gemini live" : "◌ Replay mode"}</span>}
        <button className="btn ghost" onClick={() => { setOv({}); execute({}, true); }} disabled={busy}>↺ Reset visit</button>
        <button className="btn primary" onClick={() => execute(ov, true)} disabled={busy}>{busy ? "Running…" : "▶ Run pipeline"}</button>
      </header>

      <main className="wrap">
        {!run ? <p className="muted">Loading visit…</p> : (
          <>
            <div className="hero">
              <div className="panel">
                <div className="panel-h"><h2>The house</h2><span className="small muted">Click an area to filter the checklist</span></div>
                <div className="house">
                  <House items={showAll ? items : []} flags={flags} onZone={(z) => { setZone(zone === z ? undefined : z); setTab("checklist"); }} active={zone} />
                </div>
                <div className="legend">
                  <span><i className="dot" style={{ background: "var(--storm)" }} /> Storm: costs money or a second visit</span>
                  <span><i className="dot" style={{ background: "var(--cloud)" }} /> Cloud: check before the offer</span>
                  <span><i className="dot" style={{ background: "var(--good)" }} /> Clear</span>
                </div>
              </div>
              <Forecast run={run} flags={flags} showAll={showAll} onAsk={setAsk} onOpenItem={setOpenItem} onOpenEv={setOpenEv}
                onAck={(f) => update((o) => ({ ...o, acknowledged: [...(o.acknowledged ?? []), f.id] }), `Noted for the offer: ${f.title}`)} />
            </div>

            <section className="panel pipe">
              <div className="panel-h" style={{ padding: 0 }}><h2>Pipeline</h2><span className="small muted">{run.stages.filter((s) => s.kind === "deterministic").length} code stages, {run.stages.filter((s) => s.kind !== "deterministic").length} AI stages. Not one giant prompt.</span></div>
              <div className="pipe-row">
                {run.stages.map((s, i) => (
                  <div key={s.id} className={`stage ${s.kind === "deterministic" ? "" : s.kind} ${i < revealed ? "on" : ""}`}>
                    <div className="stage-n"><span>{i + 1}. {s.name}</span><span className="stage-k">{s.kind === "deterministic" ? "code" : s.kind === "ai" ? "gemini" : "replay"}</span></div>
                    <div className="stage-s">{s.summary}</div>
                    <div className="stage-ms">{s.ms} ms</div>
                  </div>
                ))}
              </div>
            </section>

            <nav className="tabs">
              {([["checklist", "Checklist", `${run.stats.filled}/${run.stats.fillable}`], ["ledger", "Photo promises", `${run.promises.filter((p) => p.status !== "broken").length}/${run.promises.length}`], ["photos", "Photos", run.photos.length], ["transcript", "Conversation", run.segments.length], ["score", "Scorecard", "✓"]] as const).map(([id, label, n]) => (
                <button key={id} className={`tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>{label}<span className="n">{n}</span></button>
              ))}
            </nav>

            {tab === "checklist" && <Checklist run={run} zone={zone} clearZone={() => setZone(undefined)} onOpen={setOpenItem} onEv={setOpenEv} />}
            {tab === "ledger" && <Ledger run={run} onAsk={() => setAsk(run.flags.find((f) => f.kind === "promise") ?? null)} />}
            {tab === "photos" && <Photos run={run} onRemove={(id) => update((o) => ({ ...o, removedPhotos: [...(o.removedPhotos ?? []), id] }), "Photo removed")} />}
            {tab === "transcript" && <Transcript run={run} />}
            {tab === "score" && <Scorecard />}
          </>
        )}
      </main>

      {run && openItem && (
        <ItemDrawer run={run} item={items.find((i) => i.itemId === openItem)!} onClose={() => setOpenItem(null)} onEv={setOpenEv}
          onSave={(id, v) => {
            // A conflict shown once can cover the same question in several blocks: resolve them together
            const group = v.status === "filled" && run ? run.flags.find((f) => f.kind === "conflict" && f.itemIds.includes(id))?.itemIds ?? [id] : [id];
            update((o) => ({ ...o, items: { ...(o.items ?? {}), ...Object.fromEntries(group.map((g) => [g, v])) } }), "Checklist updated"); setOpenItem(null);
          }}
          onAsk={(it) => { setOpenItem(null); setAsk({ id: `ask-${it.itemId}`, level: "cloud", kind: "missing", zone: it.zone, title: it.title, detail: "", evidence: [], itemIds: [it.itemId], blocksOffer: false, fix: { action: "ask_homeowner", label: "Ask", slot: it.slots ? { itemId: it.itemId, partId: it.slots[0].id } : undefined } }); }} />
      )}
      {run && openEv && <EvidenceModal run={run} e={openEv} onClose={() => setOpenEv(null)} />}
      {run && ask && (
        <Homeowner flag={ask} run={run} onClose={() => setAsk(null)}
          onPhoto={(id) => { setAsk(null); update((o) => ({ ...o, addedPhotos: [...(o.addedPhotos ?? []), { id }] }), "Homeowner's photo arrived and was sorted"); }}
          onAnswer={(itemId, partIds, text) => { setAsk(null); update((o) => ({ ...o, items: { ...(o.items ?? {}), [itemId]: { partIds, text, note: "Answered by the homeowner via SMS link" } } }), "Homeowner answered"); }} />
      )}
      {toast && <div className="toast">✓ {toast}</div>}
    </>
  );
}

// ------------------------------------------------------------------------------------------------
function Forecast({ run, flags, showAll, onAsk, onAck, onOpenItem, onOpenEv }: { run: Run; flags: Flag[]; showAll: boolean; onAsk: (f: Flag) => void; onAck: (f: Flag) => void; onOpenItem: (id: string) => void; onOpenEv: (e: Evidence) => void }) {
  const storms = flags.filter((f) => f.level === "storm").length;
  const clouds = flags.length - storms;
  const icon = !showAll ? "◌" : storms ? "⛈" : clouds ? "⛅" : "☀";
  return (
    <div className="panel forecast">
      <div className="panel-h"><h2>Install-day forecast</h2>{showAll && <SpeakButton text={briefing(run, flags)} />}</div>
      <div className="fc-head">
        <div className="fc-icon">{icon}</div>
        <div>
          <div className="fc-title">{!showAll ? "Reading the visit…" : storms ? `${storms} storm${storms > 1 ? "s" : ""}, ${clouds} cloud${clouds === 1 ? "" : "s"}` : clouds ? `Mostly clear, ${clouds} cloud${clouds === 1 ? "" : "s"}` : "Clear skies"}</div>
          <div className="fc-sub">{showAll ? "What would surprise the installer if nobody acts now." : ""}</div>
          {showAll && <div className={`verdict ${run.forecast.ready ? "ready" : "blocked"}`}>{run.forecast.ready ? "✓ Ready to plan" : `✕ Blocked by ${run.forecast.blockers.length}`}</div>}
        </div>
      </div>
      <div className="flags">
        {showAll && flags.length === 0 && <div className="cleared">☀ Nothing left that would surprise the installer.</div>}
        {flags.map((f) => (
          <div key={f.id} className={`flag ${f.level}`}>
            <div className="flag-t"><span>{f.level === "storm" ? "⛈" : "☁"}</span><span>{f.title}</span><span className="k">{f.kind}</span></div>
            <p>{f.detail}</p>
            {f.consequence && <div className="cons">{f.consequence}</div>}
            <div className="row">
              {f.evidence.slice(0, 5).map((e, i) => <EvChip key={i} e={e} run={run} onOpen={onOpenEv} />)}
              <span className="spacer" />
              {f.fix?.action === "ask_homeowner" && <button className="btn small" onClick={() => onAsk(f)}>📱 {f.fix.label}</button>}
              {f.fix?.action === "retake" && <button className="btn small" onClick={() => onAsk(f)}>📱 {f.fix.label}</button>}
              {f.fix?.action === "resolve" && <button className="btn small" onClick={() => onOpenItem(f.itemIds[0])}>⚖ {f.fix.label}</button>}
              {f.level === "storm" && <button className="btn small ghost" onClick={() => onAck(f)}>✓ Noted in offer</button>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
function Value({ it, run }: { it: ItemResult; run: Run }) {
  if (it.type === "Image") {
    const ids = Object.values(it.value.photos ?? {}).flat();
    return ids.length ? <Thumbs ids={ids} run={run} /> : <span className="empty">no photo</span>;
  }
  if (it.value.partIds?.length) return <>{it.value.partIds.map((id) => <span key={id} className="opt">{it.options?.find((o) => o.id === id)?.text}</span>)}</>;
  if (it.value.text) return <span>{it.value.text}</span>;
  return <span className="empty">{it.status === "human_only" ? "signed on site by a person" : "—"}</span>;
}

function Checklist({ run, zone, clearZone, onOpen, onEv }: { run: Run; zone?: Zone; clearZone: () => void; onOpen: (id: string) => void; onEv: (e: Evidence) => void }) {
  const items = run.items.filter((i) => !zone || i.zone === zone);
  const blocks = useMemo(() => {
    const m = new Map<string, Map<string, ItemResult[]>>();
    for (const it of items) {
      const bk = `${it.blockIndex}|${it.block}`;
      if (!m.has(bk)) m.set(bk, new Map());
      const seg = m.get(bk)!;
      seg.set(it.segment, [...(seg.get(it.segment) ?? []), it]);
    }
    return m;
  }, [items]);
  const s = run.stats;
  return (
    <>
      <div className="stats">
        <div className="stat"><b style={{ color: "var(--good)" }}>{s.filled}</b><span>filled with evidence</span></div>
        <div className="stat"><b style={{ color: "var(--storm)" }}>{s.conflict}</b><span>conflicts</span></div>
        <div className="stat"><b style={{ color: "var(--cloud)" }}>{s.missing}</b><span>missing</span></div>
        <div className="stat"><b style={{ color: "var(--human)" }}>{s.needsHuman}</b><span>need a human</span></div>
        <div className="stat"><b>{s.evidenceRejected}</b><span>answers without evidence</span></div>
        {zone && <button className="btn small" onClick={clearZone}>Showing {ZONES.find((z) => z.id === zone)?.label} · show all ✕</button>}
      </div>
      {[...blocks.entries()].map(([bk, segs]) => (
        <div key={bk} className="block">
          <div className="block-h">{bk.split("|")[1]}<span className="bar" /></div>
          {[...segs.entries()].map(([seg, its]) => (
            <div key={seg} className="seg">
              <div className="seg-h">{seg}<span className="spacer" /><span className="small muted">{its.filter((i) => i.status === "filled").length}/{its.filter((i) => !["human_only", "not_applicable"].includes(i.status)).length}</span></div>
              {its.map((it) => (
                <div key={it.itemId} className="item" onClick={() => onOpen(it.itemId)}>
                  <i className="dot" style={{ background: STATUS[it.status].c }} title={STATUS[it.status].label} />
                  <div>
                    <div className="item-t">{it.title}{it.required && <span className="muted"> *</span>}</div>
                    {it.note && <div className="item-note">{it.note}</div>}
                    {!it.note && it.status !== "filled" && <div className="item-note">{STATUS[it.status].label}</div>}
                  </div>
                  <div className="val"><Value it={it} run={run} /></div>
                  <div className="ev">{it.evidence.slice(0, 4).map((e, i) => <EvChip key={i} e={e} run={run} onOpen={onEv} />)}{it.evidence.length > 4 && <span className="chip">+{it.evidence.length - 4}</span>}</div>
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

// ------------------------------------------------------------------------------------------------
function ItemDrawer({ run, item, onClose, onSave, onEv, onAsk }: {
  run: Run; item: ItemResult; onClose: () => void; onEv: (e: Evidence) => void;
  onSave: (id: string, v: { partIds?: string[]; text?: string; status?: ItemResult["status"]; note?: string }) => void; onAsk: (it: ItemResult) => void;
}) {
  const [sel, setSel] = useState<string[]>(item.value.partIds ?? []);
  const [text, setText] = useState(item.value.text ?? "");
  const toggle = (id: string) => setSel(item.type === "Radio" ? [id] : sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer">
        <div className="crumb">{item.block} › {item.segment}</div>
        <h3>{item.title}</h3>
        <span className="badge" style={{ borderColor: STATUS[item.status].c, color: STATUS[item.status].c }}>{STATUS[item.status].label}</span>
        {item.note && <p className="muted">{item.note}</p>}

        {item.type === "Image" && (
          <section>
            <h4>Slots</h4>
            {item.slots?.map((s) => {
              const ids = item.value.photos?.[s.id] ?? [];
              return (
                <div key={s.id} className={`slot ${ids.length ? "filled" : ""}`}>
                  <div><b>{s.title}</b> <span className="small muted">max {s.max}{s.required ? " · required" : ""}</span></div>
                  {ids.length ? <div style={{ marginTop: 8 }}><Thumbs ids={ids} run={run} /></div> : <div className="small muted" style={{ marginTop: 6 }}>Empty.</div>}
                </div>
              );
            })}
            <div className="row" style={{ display: "flex", gap: 8 }}>
              <button className="btn small" onClick={() => onAsk(item)}>📱 Ask the homeowner for this photo</button>
              {item.status === "conflict" && <button className="btn small" onClick={() => onSave(item.itemId, { status: "filled", note: "Planner checked the photo and accepts it" })}>✓ The photo is right</button>}
            </div>
          </section>
        )}

        {(item.type === "Radio" || item.type === "Checkbox") && (
          <section>
            <h4>{item.type === "Radio" ? "Pick one" : "Pick all that apply"}</h4>
            <div className="opts">{item.options?.map((o) => <button key={o.id} className={sel.includes(o.id) ? "on" : ""} onClick={() => toggle(o.id)}>{o.text}</button>)}</div>
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button className="btn primary small" onClick={() => onSave(item.itemId, { partIds: sel, note: "Set by the planner" })} disabled={!sel.length}>Save and recompute</button>
              <button className="btn small" onClick={() => onAsk(item)}>📱 Ask the homeowner</button>
              <VoiceNote onText={(t) => setText((x) => (x ? x + " " : "") + t)} />
            </div>
          </section>
        )}

        {item.type === "Freetext" && (
          <section>
            <h4>Answer</h4>
            <textarea value={text} onChange={(e) => setText(e.target.value)} />
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button className="btn primary small" onClick={() => onSave(item.itemId, { text, note: "Edited by the planner" })} disabled={!text.trim()}>Save and recompute</button>
              <button className="btn small" onClick={() => onAsk(item)}>📱 Ask the homeowner</button>
            </div>
          </section>
        )}

        <section>
          <h4>Evidence</h4>
          {item.evidence.length === 0 && <p className="muted small">None. That is why it is not filled.</p>}
          {item.evidence.map((e, i) => (
            <div key={i} className="cand" onClick={() => onEv(e)} style={{ cursor: "pointer" }}>
              {e.kind === "photo" && <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 10 }}><img className="thumb" style={{ width: 110, height: 78 }} src={photoUrl(run, e.photoId)} alt="" /><div><div className="who">📷 {e.photoId}</div><div className="small">{e.note}</div></div></div>}
              {e.kind === "transcript" && <><div className="who" style={{ color: e.role === "consultant" ? "var(--cyan)" : "var(--cloud)" }}>{e.role} · {mmss(e.t)}</div><div className={`quote ${e.role}`}>“{e.quote}”</div></>}
              {e.kind === "user" && <div className="who" style={{ color: "var(--good)" }}>✎ {e.note}</div>}
              {e.kind === "rule" && <div className="who">⚙ {e.note}</div>}
            </div>
          ))}
        </section>

        {item.candidates.length > 1 && (
          <section>
            <h4>What each source said</h4>
            {item.candidates.map((c, i) => (
              <div key={i} className="cand">
                <div className="who" style={{ color: c.source === "photo" ? "var(--cyan)" : c.role === "homeowner" ? "var(--cloud)" : "var(--ink2)" }}>{c.source === "photo" ? "photo" : c.source === "user" ? "planner" : c.role} · confidence {Math.round(c.confidence * 100)}%</div>
                <div>{c.partIds?.map((id) => item.options?.find((o) => o.id === id)?.text).join(", ") ?? c.text}</div>
                <div className="small muted">{c.why}</div>
              </div>
            ))}
          </section>
        )}
        <div style={{ marginTop: 22 }}><button className="btn ghost" onClick={onClose}>Close</button></div>
      </aside>
    </>
  );
}

// ------------------------------------------------------------------------------------------------
function EvidenceModal({ run, e, onClose }: { run: Run; e: Evidence; onClose: () => void }) {
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer">
        {e.kind === "photo" && (() => {
          const p = run.photos.find((x) => x.id === e.photoId);
          return (
            <>
              <div className="crumb">Photo {e.photoId}{p?.t !== undefined ? ` · taken at ${mmss(p.t)}` : ""}</div>
              <h3>{p?.analysis?.description ?? e.note}</h3>
              <img className="bigimg" src={photoUrl(run, e.photoId)} alt="" />
              <section><h4>Placed in</h4>{p?.placedIn?.length ? p.placedIn.map((s, i) => <div key={i}>→ {s.title}</div>) : <div className="muted">{p?.rejected ?? "—"}</div>}</section>
              {p && <section><h4>Quality gate</h4><PhotoTags p={p} /><div className="small mono muted" style={{ marginTop: 6 }}>sharpness {String(p.quality.metrics.sharpness)} · brightness {String(p.quality.metrics.brightness)} · centre glare {String(p.quality.metrics.centreGlare)}</div></section>}
              {p?.analysis?.observations.length ? <section><h4>Noticed</h4>{p.analysis.observations.map((o) => <span key={o} className="tag">{o.replace(/_/g, " ")}</span>)}</section> : null}
            </>
          );
        })()}
        {e.kind === "transcript" && (
          <>
            <div className="crumb">Conversation · {mmss(e.t)}</div>
            <h3>{e.role === "consultant" ? "The consultant said" : "The homeowner said"}</h3>
            <div className="tr">
              {run.segments.filter((s) => Math.abs(s.i - e.segment) <= 4).map((s) => (
                <div key={s.i} className={`seg-line ${s.i === e.segment ? "hit" : ""}`}>
                  <span className="mono muted">{mmss(s.t)}</span>
                  <span className="r" style={{ color: s.role === "consultant" ? "var(--cyan)" : "var(--cloud)" }}>{s.role}</span>
                  <span>{s.text}</span>
                </div>
              ))}
            </div>
          </>
        )}
        <div style={{ marginTop: 22 }}><button className="btn ghost" onClick={onClose}>Close</button></div>
      </aside>
    </>
  );
}

// ------------------------------------------------------------------------------------------------
function Photos({ run, onRemove }: { run: Run; onRemove: (id: string) => void }) {
  return (
    <div className="pgrid">
      {run.photos.map((p) => (
        <div key={p.id} className={`pcell ${p.rejected ? "rej" : ""}`}>
          <img src={p.url} alt={p.id} />
          <div className="b">
            <div style={{ display: "flex", gap: 6 }}><b className="mono">{p.id}</b>{p.t !== undefined && <span className="muted mono">{mmss(p.t)}</span>}{p.added && <span className="tag" style={{ color: "var(--good)" }}>added</span>}<span className="spacer" /><button className="btn small ghost" onClick={() => onRemove(p.id)} title="Remove from visit">✕</button></div>
            <div className="muted" style={{ margin: "4px 0" }}>{p.analysis?.description}</div>
            {p.placedIn?.length ? p.placedIn.map((s, i) => <div key={i} className="small">→ {s.title}</div>) : <div className="small" style={{ color: "var(--cloud)" }}>{p.rejected}</div>}
            <div><PhotoTags p={p} /></div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Transcript({ run }: { run: Run }) {
  const [onlyRelevant, setOnly] = useState(false);
  const cited = new Set(run.items.flatMap((i) => i.evidence.flatMap((e) => (e.kind === "transcript" ? [e.segment] : []))));
  return (
    <div className="tr">
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10 }}>
        <label className="small"><input type="checkbox" checked={onlyRelevant} onChange={(e) => setOnly(e.target.checked)} /> Hide small talk</label>
        <span className="small muted">{run.segments.filter((s) => s.relevant).length} of {run.segments.length} segments are about the house · {cited.size} cited as evidence</span>
      </div>
      {run.segments.filter((s) => !onlyRelevant || s.relevant).map((s) => (
        <div key={s.i} className={`seg-line ${s.relevant ? "" : "dim"} ${cited.has(s.i) ? "hit" : ""}`}>
          <span className="mono muted">{mmss(s.t)}</span>
          <span className="r" style={{ color: s.role === "consultant" ? "var(--cyan)" : "var(--cloud)" }}>{s.role}</span>
          <span>{s.text}</span>
        </div>
      ))}
    </div>
  );
}
