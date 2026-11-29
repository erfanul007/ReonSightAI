import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import { Printer, Sun } from 'lucide-react'
import type { SiteSnapshot } from '@/api/types'
import { Button, Pill } from '@/components/ui'
import { buildHouseModel, HouseWithCallouts, type HouseMarker } from '@/features/house'
import { citationCount, joinParts, shortName, town } from '@/lib/domain'
import { cn } from '@/lib/utils'
import { DrillDown, type Drill } from './DrillDown'
import { attentionRows, decisionsOf, describeMarker, verdictOf } from './model'
import { AttentionList, ChecklistBars, Decisions, MARKER_BADGE, Provenance, VerdictTile } from './parts'

export const reportDate = (s: SiteSnapshot) =>
  new Date(s.run.finishedAt ?? s.site.lastUpdated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function Rise({ i, children, className }: { i: number; children: ReactNode; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.06 * i, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  )
}

/** Every component as a button: the house's accessible twin, and the way in while a marker is off the drawing. */
function ComponentIndex({ snapshot, markers, selectedId, onSelect }: { snapshot: SiteSnapshot; markers: HouseMarker[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const byId = new Map(markers.map((m) => [m.id, m]))
  const entities = [...snapshot.entities].sort((a, b) => (byId.get(a.id)?.n ?? 99) - (byId.get(b.id)?.n ?? 99))
  if (!entities.length) return null
  return (
    <nav aria-label="Components" className="flex items-center gap-3 border-t border-line bg-surface px-5 py-3">
      <span className="shrink-0 text-[12px] font-semibold text-muted">
        Components <span className="tabular">· {entities.length}</span>
      </span>
      <ul className="scroll-quiet -my-1 m-0 flex min-w-0 list-none gap-1.5 overflow-x-auto p-0 py-1 pr-6 [mask-image:linear-gradient(90deg,#000_calc(100%-32px),transparent)]">
        {entities.map((e) => {
          const m = byId.get(e.id)
          const tag = describeMarker(snapshot, m ?? { id: e.id, n: 0, label: e.label, zone: 'living', tone: 'stone', proposed: !e.existing, entity: e })?.tag
          const dot = { coral: 'bg-coral', sun: 'bg-sun', sky: 'bg-sky', leaf: 'bg-leaf', stone: 'bg-stone' }[m?.tone ?? tag?.tone ?? 'stone']
          return (
            <li key={e.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onSelect(e.id)}
                aria-pressed={selectedId === e.id}
                className={cn(
                  'inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors',
                  selectedId === e.id ? 'border-ink bg-ink text-white' : 'border-line bg-surface text-ink hover:border-stone hover:bg-sand',
                  !e.existing && selectedId !== e.id && 'border-dashed',
                )}
              >
                {m ? (
                  <span className={cn('grid size-5 place-items-center rounded-full font-display text-[11px] tabular', MARKER_BADGE[m.tone])}>{m.n}</span>
                ) : (
                  <span aria-hidden className={cn('size-2 rounded-full', dot)} />
                )}
                {e.label}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** RF report (UI_UX §7): house hero, verdict, attention by who acts, checklist bars, provenance, decisions. */
/** `embedded`: inside the site page, whose header already names the site. */
export function ReportView({ snapshot, onAsk, embedded }: { snapshot: SiteSnapshot; onAsk?: () => void; embedded?: boolean }) {
  const navigate = useNavigate()
  const model = useMemo(() => buildHouseModel(snapshot.entities, snapshot.findings), [snapshot.entities, snapshot.findings])
  const markers = useMemo(() => [...model.markers, ...model.unplaced], [model])
  const verdict = verdictOf(snapshot)
  const attention = attentionRows(snapshot, markers)
  const decisions = decisionsOf(snapshot)
  const [stack, setStack] = useState<Drill[]>([])
  // shortcut: approval has no API yet; it is local to this page view and says so. Wire to Reonic when the endpoint exists.
  const [approved, setApproved] = useState(false)

  const open = useCallback((d: Drill) => setStack([d]), [])
  const go = useCallback((d: Drill) => setStack((st) => [...st, d]), [])
  const top = stack[stack.length - 1]
  const selectedEntity = stack.find((d) => d.kind === 'entity')?.id ?? null
  const describe = useCallback((m: HouseMarker) => describeMarker(snapshot, m), [snapshot])
  const ripple = useHomeownerRipple(snapshot)

  return (
    <div className={embedded ? 'mx-auto w-full max-w-[1360px] pb-28' : 'mx-auto w-full max-w-[1360px] px-4 pb-28 pt-8 sm:px-6 lg:px-10'}>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {embedded ? (
            <h2 className="font-display text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink">Site visit report</h2>
          ) : (
            <h1 className="font-display text-[44px] font-extrabold leading-none tracking-[-0.035em] text-ink">{shortName(snapshot.site.name)}</h1>
          )}
          <p className="mt-2.5 text-[14px] text-muted">
            {embedded ? (
              <>
                <b className="font-semibold text-ink tabular">{snapshot.readiness.answered} of {snapshot.readiness.applicable}</b> answered ·{' '}
                <span className="tabular">{citationCount(snapshot)}</span> citations to the evidence ·{' '}
              </>
            ) : (
              `${joinParts(snapshot.site.address && town(snapshot.site.address), 'site visit report')} · `
            )}
            <time dateTime={snapshot.run.finishedAt ?? snapshot.site.lastUpdated}>{reportDate(snapshot)}</time>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Pill tone={approved ? 'leaf' : 'coral'}>{approved ? 'Approved on this device' : 'Draft · not approved'}</Pill>
          {embedded && (
            <Button size="sm" onClick={() => navigate(`/sites/${snapshot.site.id}/report/print`)}>
              <Printer className="size-3.5" aria-hidden /> Print or PDF
            </Button>
          )}
        </div>
      </header>

      <div className="mt-7 grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Rise i={0}>
            <section aria-label="The house" className="overflow-hidden rounded-tile border border-line bg-[linear-gradient(180deg,var(--color-sky-soft)_0%,var(--color-bg)_78%)]">
              <div className="relative h-[clamp(380px,52vh,500px)]">
                <HouseWithCallouts
                  model={model}
                  selectedId={selectedEntity}
                  onSelect={(id) => open({ kind: 'entity', id })}
                  describe={describe}
                  highlightIds={ripple}
                  reveal
                  className="absolute inset-0 h-full w-full"
                />
                {snapshot.entities.length === 0 && (
                  <p className="absolute inset-x-0 bottom-16 mx-auto w-fit max-w-[90%] rounded-full border border-line bg-surface/90 px-4 py-2 text-center text-[13px] text-muted">
                    No components were recognised in this visit yet. Photos of the roof, meter and heating fill the house in.
                  </p>
                )}
              </div>
              <ComponentIndex snapshot={snapshot} markers={markers} selectedId={selectedEntity} onSelect={(id) => open({ kind: 'entity', id })} />
            </section>
          </Rise>
          <Rise i={2}>
            <ChecklistBars snapshot={snapshot} onOpen={(id) => open({ kind: 'segment', id })} />
          </Rise>
          <Rise i={4}>
            <Provenance snapshot={snapshot} />
          </Rise>
          <Rise i={5}>
            <Decisions
              rows={decisions}
              onOpen={(row) => open(row.itemId ? { kind: 'item', id: row.itemId } : { kind: 'finding', id: row.findingId ?? '' })}
            />
          </Rise>
        </div>
        {/* Verdict first on narrow screens: the answer before the picture. */}
        <div className="order-first flex min-w-0 flex-col gap-4 lg:order-none">
          <Rise i={1}>
            <VerdictTile
              verdict={verdict}
              approved={approved}
              onExport={() => navigate(`/sites/${snapshot.site.id}/report/print`)}
              onApprove={() => setApproved(true)}
            />
          </Rise>
          <Rise i={3}>
            <AttentionList rows={attention} hadFindings={snapshot.findings.length > 0} onOpen={(id) => open({ kind: 'finding', id })} />
          </Rise>
        </div>
      </div>

      {onAsk && !top && (
        <div className="no-print pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center">
          <button
            type="button"
            onClick={onAsk}
            className="pointer-events-auto inline-flex h-13 items-center gap-3 rounded-full bg-ink pl-5 pr-2 text-[14px] font-semibold text-white shadow-float transition-transform hover:-translate-y-px"
          >
            Ask about this report
            <span className="grid size-9 place-items-center rounded-full bg-sun text-ink">
              <Sun aria-hidden className="size-4.5" strokeWidth={2.4} />
            </span>
          </button>
        </div>
      )}

      <DrillDown
        snapshot={snapshot}
        stack={stack}
        markers={markers}
        onGo={go}
        onBack={() => setStack((st) => st.slice(0, -1))}
        onClose={() => setStack([])}
      />
    </div>
  )
}

/**
 * The storyboard's ripple: when a homeowner answer lands while the report is open, the components it concerns ring
 * on the house for a few seconds. Components come from the request's finding, else from its zone.
 */
function useHomeownerRipple(s: SiteSnapshot): string[] {
  const touched = useMemo(() => {
    const ids = new Set<string>()
    for (const c of s.clarifications) {
      if (c.respondent !== 'homeowner' || c.state !== 'answered') continue
      const finding = c.findingId ? s.findings.find((f) => f.id === c.findingId) : undefined
      const linked = finding?.entityIds.length ? finding.entityIds : s.entities.filter((e) => c.zone && e.zone === c.zone).map((e) => e.id)
      for (const id of linked) ids.add(id)
    }
    return [...ids].sort().join('|')
  }, [s.clarifications, s.findings, s.entities])
  const [seen, setSeen] = useState(touched)
  const [ripple, setRipple] = useState<string[]>([])
  if (touched !== seen) {
    const before = new Set(seen.split('|'))
    setSeen(touched)
    setRipple(touched.split('|').filter((id) => id && !before.has(id)))
  }
  useEffect(() => {
    if (!ripple.length) return
    const t = window.setTimeout(() => setRipple([]), 6000)
    return () => window.clearTimeout(t)
  }, [ripple])
  return ripple
}
