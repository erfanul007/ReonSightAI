import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  Camera, CircleAlert, CircleCheck, CircleDashed, Clock3, Gauge, Info, Lock, MessageSquareQuote,
  Send, Video,
} from 'lucide-react'
import { useDraftFollowup, useSnapshot } from '@/api/hooks'
import { HTTP_MODE } from '@/api/http/client'
import type { Evidence } from '@/api/types'
import { SmsDraftCard } from '@/features/followup'
import { formatTime, isNotFound } from '@/lib/utils'
import type { PromiseLedger, PromiseStatus, SpokenPromise, SpokenReading } from './types'
import { usePromiseLedger, useRequestPromisedPhoto } from './usePromises'
import './promises.css'

type Filter = 'all' | 'missing' | 'kept' | 'noted'

const STATUS: Record<PromiseStatus, { label: string; icon: typeof CircleCheck }> = {
  kept: { label: 'In the visit', icon: CircleCheck },
  missing: { label: 'Not in the visit', icon: CircleAlert },
  waiting: { label: 'Checked after analysis', icon: Clock3 },
  noted: { label: 'No checklist slot', icon: Info },
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** `/sites/:siteId/promises`: every shot the consultant announced, checked against what came home. */
export function PromiseLedgerPage() {
  const { siteId = '' } = useParams()
  const ledger = usePromiseLedger(siteId)
  const snapshot = useSnapshot(siteId)
  const [filter, setFilter] = useState<Filter>('all')
  const [current, setCurrent] = useState<string | null>(null)
  const evidence = useMemo(
    () => new Map((snapshot.data?.evidence ?? []).map((e) => [e.id, e])),
    [snapshot.data?.evidence],
  )

  const focus = (id: string) => {
    setCurrent(id)
    setFilter('all')
    requestAnimationFrame(() => document.getElementById('rs-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  return (
    <div className="rs-ledger">
      {/* the site page's crumb: the way back, the site, this view */}
      <nav className="rs-ledger__bar" aria-label="Breadcrumb">
        <Link to="/" className="rs-ledger__crumb">Sites</Link>
        <span aria-hidden className="rs-ledger__sep">/</span>
        <Link to={'/sites/' + encodeURIComponent(siteId)} className="rs-ledger__crumb" aria-label="Back to the visit">
          {snapshot.data ? snapshot.data.site.address.split(',')[0].trim() || snapshot.data.site.name : 'The visit'}
        </Link>
        <span aria-hidden className="rs-ledger__sep">/</span>
        <span className="rs-ledger__here">Said on site</span>
        <span className="rs-ledger__mode" data-live={HTTP_MODE}>
          <i aria-hidden /> {HTTP_MODE ? 'Live' : 'Demo replay'}
        </span>
      </nav>
      <main className="rs-ledger__main">
        {ledger.isPending ? (
          <div className="rs-list" aria-busy="true" aria-label="Loading the promise ledger">
            <div className="rs-skeleton" style={{ height: 260 }} />
            <div className="rs-skeleton" />
            <div className="rs-skeleton" />
          </div>
        ) : ledger.isError ? (
          isNotFound(ledger.error) ? (
            <div className="rs-empty" role="alert">
              <p style={{ color: 'var(--l-ink)', fontWeight: 700 }}>There’s nothing at this address.</p>
              <p>The link may be old, or the site was removed.</p>
              <Link to="/" className="rs-btn" style={{ marginTop: 14, display: 'inline-flex', textDecoration: 'none' }}>
                All sites
              </Link>
            </div>
          ) : (
            <div className="rs-empty" role="alert">
              <p>The promise ledger could not be loaded. {String((ledger.error as Error).message ?? '')}</p>
              <button className="rs-btn rs-btn--quiet" style={{ marginTop: 14 }} onClick={() => ledger.refetch()}>
                Try again
              </button>
            </div>
          )
        ) : (
          <Ledger
            siteId={siteId}
            ledger={ledger.data}
            evidence={evidence}
            filter={filter}
            setFilter={setFilter}
            current={current}
            focus={focus}
          />
        )}
      </main>
    </div>
  )
}

function Ledger({
  siteId, ledger, evidence, filter, setFilter, current, focus,
}: {
  siteId: string
  ledger: PromiseLedger
  evidence: Map<string, Evidence>
  filter: Filter
  setFilter: (f: Filter) => void
  current: string | null
  focus: (id: string) => void
}) {
  const { counts, promises, readings } = ledger
  const visible = promises.filter((p) =>
    filter === 'all' ? true : filter === 'missing' ? p.status === 'missing' || p.status === 'waiting' : p.status === filter,
  )

  // one sun-yellow primary per view (UI_UX §1): the first missing photo we can ask for
  const firstAsk = visible.find((p) => p.status === 'missing' && p.homeownerSafe && !p.clarificationId)?.id

  if (promises.length === 0 && readings.length === 0) {
    return (
      <div className="rs-empty">
        <MessageSquareQuote aria-hidden size={28} style={{ margin: '0 auto 10px', color: 'var(--l-sun-text)' }} />
        <p style={{ color: 'var(--l-ink)', fontWeight: 700 }}>No promised photos yet.</p>
        <p>Add the visit's transcript. ReonSight lists every photo the consultant announced out loud and checks it against the upload.</p>
      </div>
    )
  }

  return (
    <>
      <Hero ledger={ledger} filter={filter} setFilter={setFilter} current={current} focus={focus} />
      <div className="rs-body">
        <section aria-label="Promised photos">
          <div className="rs-filters" role="group" aria-label="Show">
            {(
              [
                ['all', 'All', counts.promised],
                ['missing', ledger.analysed ? 'Not in the visit' : 'Waiting for analysis', counts.missing + counts.waiting],
                ['kept', 'In the visit', counts.kept],
                ['noted', 'No checklist slot', counts.noted],
              ] as const
            ).filter(([key, , n]) => key === 'all' || n > 0 || key === filter).map(([key, label, n]) => (
              <button key={key} className="rs-filter" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label}
                <b>{n}</b>
              </button>
            ))}
          </div>
          <ol className="rs-list">
            {visible.map((p) => (
              <PromiseCard
                key={p.id}
                siteId={siteId}
                promise={p}
                evidence={evidence}
                current={current === p.id}
                primary={p.id === firstAsk}
              />
            ))}
            {visible.length === 0 && <li className="rs-empty">Nothing here.</li>}
          </ol>
        </section>
        <Readings readings={readings} current={current} />
      </div>
    </>
  )
}

function Hero({
  ledger, filter, setFilter, current, focus,
}: {
  ledger: PromiseLedger
  filter: Filter
  setFilter: (f: Filter) => void
  current: string | null
  focus: (id: string) => void
}) {
  const { counts, promises, readings, analysed } = ledger
  const shots = counts.promised
  const title = !analysed ? (
    <>
      <em>{shots} {plural(shots, 'photo', 'photos')}</em> promised on site.
    </>
  ) : counts.missing > 0 ? (
    <>
      <em>
        {counts.missing} promised {plural(counts.missing, 'photo is', 'photos are')}
      </em>{' '}
      not in the visit.
    </>
  ) : (
    <>Every promised photo is in the visit.</>
  )
  const lead = !analysed
    ? `The consultant announced ${shots} ${plural(shots, 'shot', 'shots')} out loud during the visit. Each one is checked against the photos as soon as the analysis has run.`
    : `The consultant announced ${shots} ${plural(shots, 'shot', 'shots')} out loud. ${counts.kept} ${plural(counts.kept, 'is', 'are')} in the visit. ` +
      (counts.missing > 0
        ? 'The missing ones are listed in the consultant’s own words, so you can get them before anyone drives out again.'
        : 'Nothing promised was forgotten.')
  const end = Math.max(60, ...promises.map((p) => p.tSeconds), ...readings.map((r) => r.tSeconds)) * 1.04
  const pct = (t: number) => `${Math.min(100, (t / end) * 100).toFixed(2)}%`

  return (
    <section className="rs-hero" aria-labelledby="rs-hero-title">
      <span className="rs-hero__eyebrow">
        <MessageSquareQuote size={15} aria-hidden /> Said on site
      </span>
      <h2 id="rs-hero-title" className="rs-hero__title">{title}</h2>
      <p className="rs-hero__lead">{lead}</p>

      <div className="rs-stats">
        <Stat value={counts.promised} label="Promised out loud" onClick={() => setFilter('all')} pressed={filter === 'all'} />
        <Stat value={counts.kept} label="In the visit" tone="kept" onClick={() => setFilter('kept')} pressed={filter === 'kept'} />
        <Stat
          value={analysed ? counts.missing : counts.waiting}
          label={analysed ? 'Not in the visit' : 'Waiting for analysis'}
          tone={analysed ? 'missing' : undefined}
          onClick={() => setFilter('missing')}
          pressed={filter === 'missing'}
        />
        <Stat value={readings.filter((r) => r.kind === 'meter_number').length} label="Meter numbers read aloud" />
      </div>

      <div className="rs-timeline" aria-label="When each shot was announced">
        <div className="rs-timeline__track">
          {readings.map((r) => (
            <button
              key={r.id}
              className="rs-pin rs-pin--reading"
              style={{ left: pct(r.tSeconds) }}
              data-current={current === r.id}
              aria-label={`${formatTime(r.tSeconds)}: ${readingLabel(r)} ${r.value}`}
              title={`${formatTime(r.tSeconds)} · ${readingLabel(r)}`}
              onClick={() => focus(r.id)}
            />
          ))}
          {promises.map((p) => (
            <button
              key={p.id}
              className="rs-pin"
              style={{ left: pct(p.tSeconds) }}
              data-status={p.status}
              data-current={current === p.id}
              aria-label={`${formatTime(p.tSeconds)}: ${p.subject}, ${STATUS[p.status].label}`}
              title={`${formatTime(p.tSeconds)} · ${p.subject}`}
              onClick={() => focus(p.id)}
            />
          ))}
        </div>
        <div className="rs-timeline__scale" aria-hidden>
          <span>0:00</span>
          <span>{formatTime(end / 2)}</span>
          <span>{formatTime(end)}</span>
        </div>
        <div className="rs-timeline__legend" aria-hidden>
          <span><i style={{ background: 'var(--l-leaf-glow)' }} /> In the visit</span>
          <span><i style={{ background: 'var(--l-coral)' }} /> Not in the visit</span>
          {!analysed && <span><i style={{ background: 'var(--l-sun)' }} /> Waiting for analysis</span>}
          <span><i style={{ background: 'var(--l-sage)' }} /> No checklist slot</span>
          <span><i style={{ background: 'var(--l-sage)', borderRadius: 2 }} /> Number read aloud</span>
        </div>
      </div>
    </section>
  )
}

function Stat({ value, label, tone, onClick, pressed }: {
  value: number; label: string; tone?: 'kept' | 'missing'; onClick?: () => void; pressed?: boolean
}) {
  const body = (
    <>
      <div className="rs-stat__value">{value}</div>
      <div className="rs-stat__label">{label}</div>
    </>
  )
  return onClick ? (
    <button className="rs-stat" data-tone={tone} onClick={onClick} aria-pressed={pressed}>{body}</button>
  ) : (
    <div className="rs-stat" data-tone={tone}>{body}</div>
  )
}

function PromiseCard({ siteId, promise: p, evidence, current, primary }: {
  siteId: string; promise: SpokenPromise; evidence: Map<string, Evidence>; current: boolean; primary: boolean
}) {
  const request = useRequestPromisedPhoto(siteId)
  const draftSms = useDraftFollowup(siteId)
  const [followupId, setFollowupId] = useState<string | null>(null)
  const Status = STATUS[p.status]
  const Medium = p.medium === 'video' ? Video : Camera
  const open = p.status === 'missing' || p.status === 'waiting'
  return (
    <li id={'rs-' + p.id} className="rs-card" data-status={p.status} data-current={current} aria-label={p.subject}>
      <div className="rs-card__time">
        <span className="rs-cite" title={`${p.sourceId}, segment ${p.segment}`}>
          {formatTime(p.tSeconds)}
        </span>
        <span className="rs-card__medium">
          <Medium size={13} aria-hidden /> {p.medium === 'video' ? 'Video' : p.shots > 1 ? `${p.shots} shots` : 'Photo'}
        </span>
      </div>
      <div>
        <div className="rs-card__head">
          <span className="rs-card__subject">{p.subject}</span>
          <span className="rs-chip" data-tone={p.status}>
            <Status.icon size={14} aria-hidden /> {Status.label}
          </span>
        </div>
        <blockquote className="rs-quote">{p.quote}</blockquote>
        <div className="rs-card__slot">
          {p.itemTitle ? (
            <>
              <CircleDashed size={13} aria-hidden /> Checklist photo: <strong>{p.itemTitle}</strong>
            </>
          ) : (
            <>
              <Info size={13} aria-hidden /> The checklist has no photo slot for this. It stays here for the planner.
            </>
          )}
        </div>
        <div className="rs-card__foot">
          {p.status === 'kept' && <Thumbs kept={p.keptEvidence} evidence={evidence} />}
          {open && p.clarificationId && p.homeownerEvidence.length > 0 ? (
            <>
              <span className="rs-chip" data-tone="asked">
                <Send size={13} aria-hidden /> The homeowner sent a photo: review it in the checklist
              </span>
              <Thumbs kept={p.homeownerEvidence} evidence={evidence} />
            </>
          ) : open && p.clarificationId ? (
            <>
              <span className="rs-chip" data-tone="asked">
                <Send size={13} aria-hidden /> {p.requestState === 'answered' ? 'The homeowner answered' : 'Asked the homeowner'}
              </span>
              {p.requestState !== 'answered' && !followupId && (
                <button
                  type="button"
                  className="rs-btn rs-btn--quiet"
                  disabled={draftSms.isPending}
                  onClick={() =>
                    draftSms.mutate(
                      { clarificationIds: [p.clarificationId!] },
                      { onSuccess: (f) => setFollowupId(f.id) },
                    )
                  }
                >
                  {draftSms.isPending ? 'Drafting SMS…' : 'Send SMS to homeowner'}
                </button>
              )}
              {draftSms.isError && (
                <p className="rs-error" role="alert">
                  {String((draftSms.error as Error).message)}
                </p>
              )}
              {followupId && (
                <div style={{ flexBasis: '100%', marginTop: 8 }}>
                  <SmsDraftCard siteId={siteId} followupId={followupId} />
                </div>
              )}
            </>
          ) : null}
          {open && !p.clarificationId && p.homeownerSafe && p.requestQuestion && (
            <>
              <button
                className={primary ? 'rs-btn' : 'rs-btn rs-btn--quiet'}
                disabled={request.isPending}
                onClick={() => request.mutate(p.id)}
              >
                <Send size={15} aria-hidden /> {request.isPending ? 'Asking…' : 'Ask the homeowner'}
              </button>
              <p className="rs-ask">
                We’ll ask: <q>{p.requestQuestion}</q>
              </p>
            </>
          )}
          {open && !p.homeownerSafe && p.itemIds.length > 0 && (
            <span className="rs-chip" data-tone="locked" title="Never ask a homeowner to open electrical equipment or climb the roof.">
              <Lock size={13} aria-hidden /> Consultant only: needs opening equipment
            </span>
          )}
          {request.isError && (
            <p className="rs-error" role="alert">
              {String((request.error as Error).message)}
            </p>
          )}
        </div>
      </div>
    </li>
  )
}

function Thumbs({ kept, evidence }: { kept: SpokenPromise['keptEvidence']; evidence: Map<string, Evidence> }) {
  return (
    <div className="rs-thumbs">
      {kept.slice(0, 4).map((k) => {
        const e = evidence.get(k.sourceId) ?? evidence.get(k.evidenceId)
        const url = e?.thumbUrl ?? e?.url
        return (
          <span key={k.evidenceId} className="rs-thumb" title={e?.label ?? k.sourceId}>
            {url && <img src={url} alt={e?.label ?? k.sourceId} loading="lazy" />}
            <span>{k.sourceId === '?' ? 'photo' : k.sourceId}</span>
          </span>
        )
      })}
      {kept.length > 4 && <span className="rs-chip" data-tone="noted">+{kept.length - 4}</span>}
    </div>
  )
}

const readingLabel = (r: SpokenReading) =>
  r.kind === 'meter_number' ? 'Meter number' : r.kind === 'register_1_8_0' ? '1.8.0 consumption' : '2.8.0 feed-in'

/** "1ESY1161842907" → "1 ESY 1161 8429 07": how it is printed on the meter, easy to compare by eye. */
export const groupMeter = (id: string) => {
  const m = /^(\d)([A-Z]{3})(\d+)$/.exec(id)
  return m ? [m[1], m[2], ...(m[3].match(/.{1,4}/g) ?? [])].join(' ') : id
}

function Readings({ readings, current }: { readings: SpokenReading[]; current: string | null }) {
  return (
    <aside className="rs-panel" aria-labelledby="rs-readings-title">
      <h2 id="rs-readings-title" className="rs-panel__title">
        <Gauge size={20} aria-hidden /> Read aloud
      </h2>
      <p className="rs-panel__lead">
        Meter numbers and readings the consultant said at the meter, parsed from the transcript and compared with the checklist.
      </p>
      {readings.length === 0 && <p className="rs-panel__lead">No meter numbers were read aloud.</p>}
      {readings.map((r) => (
        <div key={r.id} id={'rs-' + r.id} className="rs-reading" data-current={current === r.id}>
          <div className="rs-reading__kind">
            <span>{readingLabel(r)}</span>
            <span className="rs-cite">{formatTime(r.tSeconds)}</span>
          </div>
          <div className="rs-reading__value">
            {r.kind === 'meter_number' ? groupMeter(r.value) : Number(r.value).toLocaleString('en-US')}
            {r.unit && <small>{r.unit}</small>}
          </div>
          {r.meter && <div className="rs-reading__said">On meter {groupMeter(r.meter)}</div>}
          <div className="rs-reading__said">Said: “{r.quote}”</div>
          {r.kind === 'meter_number' && (
            <div className="rs-reading__check">
              {r.check === 'matches' ? (
                <span className="rs-chip" data-tone="kept"><CircleCheck size={13} aria-hidden /> Matches the checklist</span>
              ) : r.check === 'differs' ? (
                <span className="rs-chip" data-tone="missing" title={r.checklistValue ?? ''}>
                  <CircleAlert size={13} aria-hidden /> Checklist says {r.checklistValue}
                </span>
              ) : (
                <span className="rs-chip" data-tone="waiting"><CircleDashed size={13} aria-hidden /> Not in the checklist yet</span>
              )}
            </div>
          )}
        </div>
      ))}
    </aside>
  )
}
