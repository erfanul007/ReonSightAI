// RF (ui-ux/canvas/report.html): R3's house as the hero (left), R1's verdict and attention beside it (372 px), the
// checklist bars and provenance under the house.
import { reportCsv } from './reportCsv'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { api } from '@/api'
import { keys, useDraftFollowup, useExport } from '@/api/hooks'
import type { EvidenceKind, EvidenceRef, SiteSnapshot } from '@/api/types'
import { Button, Tile } from '@/components/ui'
import { buildHouseModel, ComponentList, IsoHouse, TONE_LABEL, ZONE_LABEL, type HouseMarker, type HouseModel, type MarkerTone } from '@/features/house'
import { X1_COPY } from '@/features/assistant'
import { cn } from '@/lib/utils'
import { ChecklistBlockDrawer } from './ChecklistBlockDrawer'
import { EvidenceDrawer } from './EvidenceDrawer'
import { approveReason, reportModel, verdictLine, WHO_LABEL, type AttentionRow } from './reportModel'

export type ReportProps = { snapshot: SiteSnapshot; siteId: string; onOpenChat?: () => void }

export function useHouseModel(snapshot: SiteSnapshot) {
  return useMemo(() => {
    const asked = new Set(snapshot.clarifications
      .filter((c) => c.respondent === 'homeowner' && c.state === 'open' && c.findingId).map((c) => c.findingId))
    const waiting = new Set(snapshot.findings.filter((f) => asked.has(f.id)).flatMap((f) => f.entityIds))
    return buildHouseModel(snapshot.entities, { findings: snapshot.findings, waiting })
  }, [snapshot])
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 0) // revoking in the same tick can cancel the download
}

export function Report({ snapshot, siteId, onOpenChat }: ReportProps) {
  const m = useMemo(() => reportModel(snapshot), [snapshot])
  const house = useHouseModel(snapshot)
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const exportData = useExport(siteId)
  const draftSms = useDraftFollowup(siteId)
  const approve = useMutation({
    mutationFn: () => api.approveHandover(siteId, snapshot.revision),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.snapshot(siteId) }),
  })
  const [exportError, setExportError] = useState(false)
  const [openBlock, setOpenBlock] = useState<number | 'all' | null>(null)
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const [smsNotice, setSmsNotice] = useState<string | null>(null)
  const reason = approveReason(m.verdict)
  const highlight = params.get('highlight') ?? undefined
  const setParam = (k: string, v: string) => setParams((p) => { p.set(k, v); return p })
  const openWhy = (itemId: string) => setParams((p) => { p.set('view', `why:${itemId}`); p.set('from', 'report'); return p })
  const openEvidence = (ref: EvidenceRef) => setParams((p) => {
    p.set('evidence', ref.evidenceId)
    if (ref.tSeconds !== undefined) p.set('t', String(ref.tSeconds)); else p.delete('t')
    if (ref.segmentIndex !== undefined) p.set('seg', String(ref.segmentIndex)); else p.delete('seg')
    return p
  })
  const openHomeowner = snapshot.clarifications.filter((c) => c.respondent === 'homeowner' && c.state === 'open')
  const { answered, applicable } = snapshot.readiness

  const callouts = useMemo(() => pickCallouts(house, snapshot), [house, snapshot])
  const left = callouts.filter((_, i) => i % 2 === 0)
  const right = callouts.filter((_, i) => i % 2 === 1)
  const total = house.zones.reduce((n, z) => n + z.markers.length, 0) + house.unplaced.length
  const firstBlock = m.attention.find((r) => r.blocks)
  const onMarker = (id: string) => setParam('highlight', id)
  const callout = (c: Callout) => <CalloutCard key={c.m.id} c={c} hi={c.m.id === highlight} onClick={() => onMarker(c.m.id)} />

  return (
    <div data-slot="report" className="grid content-start gap-3.5 lg:min-h-[680px] lg:grid-cols-[minmax(0,1fr)_372px] lg:grid-rows-[1fr_auto]">
      {/* RF hero: the house on the sky with a callout per component that matters (board R3). */}
      <section aria-label="The house"
        className="relative grid content-between gap-3 overflow-hidden rounded-tile bg-linear-to-b from-[#DCEBFF] to-[#FFF3DA] p-3.5 lg:col-start-1 lg:row-start-1">
        <p className="justify-self-center rounded-full bg-white/70 px-2.5 py-0.5 text-xs text-muted">Schematic · not to scale · click a component</p>
        <div className="grid items-center gap-3 md:grid-cols-[210px_minmax(0,1fr)_210px]">
          <div className="grid content-center gap-3 max-md:order-2">{left.map(callout)}</div>
          {/* compact: the callouts and the list name the components here, as on board R3 */}
          <IsoHouse model={house} compact highlightId={highlight} onMarkerClick={onMarker}
            className="w-full min-w-0 [&_[data-caption]]:hidden [&_[data-sky]]:hidden [&_figcaption]:justify-center" />
          <div className="grid content-center gap-3 max-md:order-3">{right.map(callout)}</div>
        </div>
        {total > 0 && (
          <details className="justify-self-center text-xs">
            <summary className="mx-auto w-fit cursor-pointer rounded-full bg-white/70 px-3 py-1 font-semibold text-ink">All {total} components as a list</summary>
            <ComponentList model={house} className="mt-2 w-[min(560px,80vw)] rounded-card bg-surface p-3" highlightId={highlight} onMarkerClick={onMarker} />
          </details>
        )}
      </section>

      {/* RF's right column is as tall as the house and checklist; a long attention list scrolls inside it. */}
      <div className="lg:relative lg:col-start-2 lg:row-span-2 lg:row-start-1">
      <div className="flex flex-col gap-3.5 lg:absolute lg:inset-0">
        <Tile className="grid shrink-0 gap-2 border-0 bg-ink text-white">
          <h2 className="text-xs font-semibold text-sage">Can planning start?</h2>
          <p className="font-display text-[44px] leading-none tracking-[-0.035em]" data-testid="verdict">{m.verdict.word}</p>
          <p className="text-sm text-[#C7D6CF]">
            <span>{verdictLine(m.verdict)}</span>
            {firstBlock && <>. First: {firstBlock.what}{firstBlock.booked ? ' (booked, still blocks)' : ''}.</>}
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <Button variant="sun" onClick={() => navigate(`/sites/${encodeURIComponent(siteId)}/report/print`)}>Export PDF</Button>
            <Button variant="secondary" disabled={!m.verdict.ready || approve.isPending || approve.isSuccess}
              aria-describedby={reason ? 'approve-reason' : undefined} onClick={() => approve.mutate()}>
              {approve.isSuccess ? 'Approved' : 'Approve'}
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {reason ? <small id="approve-reason" className="text-xs text-sage">{reason}</small> : <span />}
            <Button variant="link" className="min-h-8 text-xs text-sage enabled:hover:text-white" disabled={exportData.isPending}
              onClick={() => { setExportError(false); exportData.mutate(undefined, {
                onSuccess: (blob) => download(blob, `${siteId}-report.json`), onError: () => setExportError(true) }) }}>
              Export data
            </Button>
            <Button variant="link" className="min-h-8 text-xs text-sage enabled:hover:text-white"
              onClick={() => download(reportCsv(snapshot), `${siteId}-report.csv`)}>
              Export CSV
            </Button>
          </div>
          {approve.isError && <p role="alert" className="text-xs text-coral-soft">{X1_COPY.approveFailed(approve.error.message)}</p>}
          {exportError && <p role="alert" className="text-xs text-coral-soft">{X1_COPY.exportFailed}</p>}
        </Tile>

        <Tile className="min-h-0 overflow-y-auto pb-20 lg:flex-1">
          <h2 className="mb-2.5 flex justify-between text-xs font-semibold text-muted">
            <span>Needs attention · by who acts</span><span className="tabular">{m.attention.length}</span>
          </h2>
          {openHomeowner.length > 0 && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-card bg-sky-soft/60 px-3 py-2 text-xs">
              <span className="font-semibold text-ink">
                {openHomeowner.length} open homeowner {openHomeowner.length === 1 ? 'request' : 'requests'}
              </span>
              <Button
                variant="secondary"
                className="min-h-8 px-2.5 py-1 text-xs"
                disabled={draftSms.isPending}
                onClick={() => {
                  setSmsNotice(null)
                  draftSms.mutate(
                    { clarificationIds: openHomeowner.map((c) => c.id) },
                    {
                      onSuccess: () => {
                        setSmsNotice('SMS draft is ready in the assistant chat.')
                        onOpenChat?.()
                      },
                      onError: (err) => setSmsNotice(err instanceof Error ? err.message : 'Could not draft SMS.'),
                    },
                  )
                }}
              >
                {draftSms.isPending ? 'Drafting…' : 'Draft homeowner SMS'}
              </Button>
              {smsNotice && <p role="status" className="basis-full text-xs font-semibold text-sky">{smsNotice}</p>}
            </div>
          )}
          {m.attention.length ? (
            <ol aria-label="Needs attention" className="grid">
              {m.attention.map((r, i) => <Attention key={r.key} row={r} n={i + 1} onWhy={openWhy} />)}
            </ol>
          ) : (
            <p className="text-sm text-muted">Nothing needs attention.</p>
          )}
        </Tile>
      </div>
      </div>

      <div className="grid content-start gap-3.5 md:grid-cols-[1.6fr_1fr] lg:col-start-1 lg:row-start-2">
        <Tile className="px-[18px] py-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-muted">Checklist · {answered} of {applicable} answered</h2>
            <Button variant="link" className="min-h-0 py-0 text-xs" onClick={() => setOpenBlock(openBlock === 'all' ? null : 'all')}>
              {openBlock === 'all' ? 'Hide list' : 'Browse all'}
            </Button>
          </div>
          <ul aria-label="Checklist by block" className="grid">
            {m.bars.filter((b) => b.applicable).map((b) => {
              const p = (100 * b.answered) / b.applicable
              const active = openBlock === b.blockIndex
              return (
                <li key={`${b.blockIndex}-${b.name}`} data-testid="bar" data-answered={b.answered} data-applicable={b.applicable}>
                  <button
                    type="button"
                    aria-expanded={active}
                    onClick={() => setOpenBlock(active ? null : b.blockIndex)}
                    className={cn(
                      'group grid w-full grid-cols-[minmax(0,1.6fr)_1fr_44px_14px] items-center gap-2.5 rounded-xl px-1.5 py-1 text-left text-[13px] leading-tight transition hover:bg-sand',
                      active && 'bg-sand font-semibold',
                    )}
                  >
                    <span>{b.name}</span>
                    <span className="flex h-2.5 overflow-hidden rounded-full bg-sand">
                      <i className="block h-full bg-leaf" style={{ width: `${p}%` }} />
                      {p < 100 && <i className="block h-full bg-sun" style={{ width: `${100 - p}%` }} />}
                    </span>
                    <span className="text-right font-semibold tabular">{b.answered}/{b.applicable}</span>
                    <ChevronRight aria-hidden className="size-3.5 text-stone transition group-hover:text-ink" />
                  </button>
                </li>
              )
            })}
          </ul>
        </Tile>
        <Tile className="px-4 py-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-muted">How we know</h2>
            <Button variant="link" className="min-h-0 py-0 text-xs" onClick={() => setSourcesOpen((v) => !v)}>
              {sourcesOpen ? 'Hide sources' : 'Sources & visits'}
            </Button>
          </div>
          <Provenance snapshot={snapshot} model={m.provenance} />
        </Tile>
      </div>

      {openBlock !== null && (
        <div className="lg:col-span-2">
          <ChecklistBlockDrawer
            snapshot={snapshot}
            blockIndex={openBlock}
            onSelectItem={openWhy}
            onClose={() => setOpenBlock(null)}
          />
        </div>
      )}

      {sourcesOpen && (
        <div className="lg:col-span-2">
          <EvidenceDrawer
            siteId={siteId}
            snapshot={snapshot}
            onOpenEvidence={openEvidence}
            onClose={() => setSourcesOpen(false)}
          />
        </div>
      )}
    </div>
  )
}

type Callout = { m: HouseMarker; detail: string }
const CALLOUT_RANK: Record<MarkerTone, number> = { risk: 0, waiting: 1, conflict: 2, proposed: 3, fine: 4 }
const MAX_CALLOUTS = 6 // board RF: three a side; the rest are on the house and in the list

/** The components worth a callout: risks first, then waiting, decided, proposed, fine; shown in house order. */
function pickCallouts(house: HouseModel, s: SiteSnapshot): Callout[] {
  const byId = new Map(s.entities.map((e) => [e.id, e]))
  return [...house.zones.flatMap((z) => z.markers), ...house.unplaced]
    .sort((a, b) => CALLOUT_RANK[a.tone] - CALLOUT_RANK[b.tone] || a.n - b.n)
    .slice(0, MAX_CALLOUTS)
    .sort((a, b) => a.n - b.n)
    .map((m) => ({ m, detail: (byId.get(m.id)?.assertions ?? []).slice(0, 2).map((a) => a.value).join(' · ') || ZONE_LABEL[m.zone] }))
}

const CALLOUT_TONE: Record<MarkerTone, { card: string; chip: string }> = {
  risk: { card: 'border-2 border-coral', chip: 'bg-coral-soft text-coral-text' },
  waiting: { card: 'border border-line', chip: 'bg-sky-soft text-sky' },
  conflict: { card: 'border border-line', chip: 'bg-sun-soft text-sun-text' },
  proposed: { card: 'border border-line', chip: 'bg-sand text-muted' },
  fine: { card: 'border border-line', chip: 'bg-mint text-leaf' },
}

/** Board `.co`: 210 px white card, "n · name", one detail line, a status chip. Highlights its marker on the house. */
function CalloutCard({ c, hi, onClick }: { c: Callout; hi: boolean; onClick: () => void }) {
  const t = CALLOUT_TONE[c.m.tone]
  return (
    <button type="button" onClick={onClick} aria-pressed={hi}
      className={cn('grid justify-items-start gap-0.5 rounded-2xl bg-surface px-3 py-2.5 text-left text-[12.5px] shadow-[0_10px_26px_-14px_rgb(0_0_0/35%)] transition hover:-translate-y-px',
        t.card, hi && 'outline-2 outline-offset-2 outline-sky')}>
      <b className="font-display text-sm leading-tight">{c.m.n} · {c.m.label}</b>
      <small className="line-clamp-2 text-xs text-muted">{c.detail}</small>
      <span className={cn('mt-1 rounded-[10px] px-2 py-0.5 text-[11px] leading-snug font-bold', t.chip)}>
        {TONE_LABEL[c.m.tone]}{c.m.proposed && c.m.tone !== 'proposed' ? ' · proposed' : ''}
      </span>
    </button>
  )
}

// Board `.att` colours: blockers coral, the homeowner sky, other things you can do sun, the planner stone.
const ATT_TONE = {
  block: { n: 'bg-coral text-white', who: 'bg-coral-soft text-coral-text' },
  homeowner: { n: 'bg-sky text-white', who: 'bg-sky-soft text-sky' },
  you: { n: 'bg-sun text-ink', who: 'bg-sun-soft text-sun-text' },
  planner: { n: 'bg-stone text-white', who: 'bg-sand text-muted' },
}

function Attention({ row, n, onWhy }: { row: AttentionRow; n: number; onWhy: (itemId: string) => void }) {
  const t = ATT_TONE[row.blocks ? 'block' : row.who]
  return (
    <li className="grid grid-cols-[26px_1fr] gap-x-2.5 gap-y-1 border-t border-line py-2 first:border-t-0 first:pt-0.5">
      <span className={cn('grid size-[26px] place-items-center rounded-lg font-display text-xs', t.n)}>{n}</span>
      <div className="min-w-0 text-[13.5px]">
        <b className="block font-semibold">{row.what}</b>
        <small className="block text-xs leading-snug text-muted">
          {row.booked && <span className="font-semibold text-coral-text">Booked, still blocks · </span>}
          {row.detail}
        </small>
      </div>
      <div className="col-start-2 flex items-center gap-2">
        <span data-who={row.who} className={cn('rounded-full px-2.5 py-[3px] text-[11.5px] font-bold whitespace-nowrap', t.who)}>
          {WHO_LABEL[row.who]}
        </span>
        {row.itemId && (
          <Button variant="link" className="min-h-0 py-0 text-xs" onClick={() => onWhy(row.itemId!)}>Why?</Button>
        )}
      </div>
    </li>
  )
}

const KIND_LABEL: Record<EvidenceKind, string> = { photo: 'photo', video: 'clip', transcript: 'transcript', note: 'note', voice_note: 'voice note', human: 'human input' }

export const kindLabel = (k: EvidenceKind, n: number) => (n === 1 ? KIND_LABEL[k] : `${KIND_LABEL[k]}s`)

export function Provenance({ snapshot, model }: { snapshot: SiteSnapshot; model: ReturnType<typeof reportModel>['provenance'] }) {
  const stats: [number, string][] = [
    ...model.byKind.map(([k, n]): [number, string] => [n, kindLabel(k, n)]),
    [model.facts, 'facts noticed'],
    [snapshot.readiness.answered, 'answers'],
  ]
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2">
        {stats.map(([n, label]) => (
          <div key={label} className="rounded-[14px] bg-sand px-3 py-2.5 text-xs text-muted">
            <b className="block font-display text-2xl leading-none font-extrabold text-ink tabular">{n}</b>{label}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted">
        From the professional: {model.professional} · from the homeowner: {model.homeowner}
      </p>
    </div>
  )
}

export function ReportSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading report" className="grid gap-4">
      <div className="h-72 motion-safe:animate-pulse rounded-tile bg-sand" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-48 motion-safe:animate-pulse rounded-tile bg-sand" />
        <div className="h-48 motion-safe:animate-pulse rounded-tile bg-sand" />
      </div>
    </div>
  )
}
