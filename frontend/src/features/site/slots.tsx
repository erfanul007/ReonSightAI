// Canvas slots per phase. Each slot is one component taking `{ snapshot, siteId }`; later tasks replace its
// contents: WorkingSlot → E2 evidence flow (T5), NeedsYouSlot → Q3 question stage (T6), ReportSlot → RF report (T7).
import { useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { motion } from 'motion/react'
import { useReviewAnswer } from '@/api/hooks'
import type { EvidenceRef, SiteSnapshot } from '@/api/types'
import { Button, Tile } from '@/components/ui'
import { buildHouseModel, IsoHouse } from '@/features/house'
import { QuestionStage } from '@/features/questions'
import { EvidenceFlow } from '@/features/evidence-flow'
import { Report } from '@/features/report'
import { EntityInspector } from '@/features/report/EntityInspector'
import { EvidenceViewer, WhyTrail } from '@/features/why'
import { X1_COPY } from '@/features/assistant'
import { Enter, failedGrey, phaseIn, useChangedIds } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { LongWait } from './LongWait'
import { overlay, type SitePhase } from './phase'

export type SlotProps = { snapshot: SiteSnapshot; siteId: string; onOpenChat?: () => void }

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** X1: a failed or stale run keeps the last result on screen, greyed, with when it was made (no spinner). */
export function LastResult({ snapshot, children }: { snapshot: SiteSnapshot; children: ReactNode }) {
  const over = overlay(snapshot)
  const at = snapshot.run.finishedAt ?? snapshot.run.startedAt
  return (
    <div data-overlay={over ?? undefined} className="relative grid gap-3">
      {over && (
        <p role="status" className="justify-self-start rounded-full bg-sand px-3 py-1 text-xs font-semibold text-muted">
          {over === 'failed' ? `${X1_COPY.failedLabel} · ` : `${X1_COPY.newEvidence} · `}
          {at ? X1_COPY.lastResultAt(clock(at)) : X1_COPY.noResultYet}
        </p>
      )}
      <motion.div initial={false} animate={{ opacity: over ? 0.6 : 1 }} transition={failedGrey} className={cn(over && 'grayscale')}>
        {children}
      </motion.div>
    </div>
  )
}

const RUN = '__run'

/**
 * The site's own house (D35): markers coloured by open findings; blue where an open homeowner request waits.
 * M3: diffs each snapshot against the previous one. A run finishing pops the markers (`reveal`); outside a run, a
 * changed entity (an answer published, a homeowner photo) rings its marker. The first snapshot replays nothing.
 */
export function SiteHouse({ snapshot, compact }: { snapshot: SiteSnapshot; compact?: boolean }) {
  const model = useMemo(() => {
    const asked = new Set(snapshot.clarifications
      .filter((c) => c.respondent === 'homeowner' && c.state === 'open' && c.findingId).map((c) => c.findingId))
    const waiting = new Set(snapshot.findings.filter((f) => asked.has(f.id)).flatMap((f) => f.entityIds))
    return buildHouseModel(snapshot.entities, { findings: snapshot.findings, waiting })
  }, [snapshot])
  const sigs = useMemo(() => {
    const tone = new Map([...model.zones.flatMap((z) => z.markers), ...model.unplaced].map((m) => [m.id, m.tone]))
    return Object.fromEntries([
      [RUN, `${snapshot.run.id}:${snapshot.run.status}`],
      ...snapshot.entities.map((e) => [e.id, `${tone.get(e.id)}|${JSON.stringify(e.assertions)}`]),
    ])
  }, [snapshot, model])
  const diff = useChangedIds(sigs)
  const runChanged = diff.ids.has(RUN)
  const done = snapshot.run.status === 'completed' || snapshot.run.status === 'partial'
  const [params, setParams] = useSearchParams()
  const highlight = params.get('highlight') ?? undefined
  return (
    <Tile className="grid place-items-center overflow-hidden border-0 bg-linear-to-b from-[#DCEBFF] to-[#FFF3DA]">
      <IsoHouse model={model} compact={compact} className="w-full max-w-[560px]" highlightId={highlight}
        reveal={runChanged && done ? diff.n : 0}
        ringIds={runChanged || snapshot.run.status === 'running' ? undefined : diff.ids} ringKey={diff.n}
        onMarkerClick={(id) => setParams((p) => { p.set('highlight', id); return p })} />
    </Tile>
  )
}

export function WorkingSlot({ snapshot }: SlotProps) {
  return (
    <div data-slot="working" className="grid content-start gap-4">
      <EvidenceFlow snapshot={snapshot} />
      {snapshot.run.status === 'running' && <LongWait startedAt={snapshot.run.startedAt} />}
      <SiteHouse snapshot={snapshot} />
    </div>
  )
}

export function NeedsYouSlot({ snapshot }: SlotProps) {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') ?? ''
  const setView = (v: string) => setParams((p) => { p.set('view', v); return p })
  return (
    <div data-slot="needs-you" className="grid content-start gap-4">
      <QuestionStage snapshot={snapshot} activeId={view.startsWith('question:') ? view.slice(9) : undefined}
        onActiveChange={(id) => setView(`question:${id}`)} onDone={() => setView('report')} />
      <SiteHouse snapshot={snapshot} />
    </div>
  )
}

export function ReportSlot({ snapshot, siteId, onOpenChat }: SlotProps) {
  return (
    <div data-slot="report">
      <Report snapshot={snapshot} siteId={siteId} onOpenChat={onOpenChat} />
    </div>
  )
}

/** `?evidence=<id>&t=<s>&seg=<i>` opens the viewer; every Cite on the site routes here. */
export function useOpenEvidence() {
  const [, setParams] = useSearchParams()
  return (ref: EvidenceRef) => setParams((p) => {
    p.set('evidence', ref.evidenceId)
    if (ref.tSeconds !== undefined) p.set('t', String(ref.tSeconds)); else p.delete('t')
    if (ref.segmentIndex !== undefined) p.set('seg', String(ref.segmentIndex)); else p.delete('seg')
    return p
  })
}

function Overlays({ siteId, snapshot }: { siteId: string; snapshot: SiteSnapshot }) {
  const [params, setParams] = useSearchParams()
  const openEvidence = useOpenEvidence()
  const review = useReviewAnswer(siteId)
  const view = params.get('view') ?? ''
  const highlight = params.get('highlight')
  const evidenceId = params.get('evidence')
  const num = (k: string) => (params.has(k) ? Number(params.get(k)) : undefined)
  const drop = (...ks: string[]) => setParams((p) => { ks.forEach((k) => p.delete(k)); return p })
  const highlightedEntity = highlight && !view.startsWith('why:') ? snapshot.entities.find((e) => e.id === highlight) : undefined
  return (
    <>
      {view.startsWith('why:') && (
        <Enter key={view} preset={phaseIn} className="grid gap-2">
          <Button variant="ghost" className="justify-self-end"
            onClick={() => setParams((p) => { if (p.get('from') === 'report') p.set('view', 'report'); else p.delete('view'); p.delete('from'); return p })}>Close</Button>
          <WhyTrail
            snapshot={snapshot}
            itemId={view.slice(4)}
            onOpenEvidence={openEvidence}
            onReview={async (cmd) => {
              await review.mutateAsync({ itemId: view.slice(4), cmd, expectedRevision: snapshot.revision })
            }}
          />
        </Enter>
      )}
      {highlightedEntity && (
        <Enter key={`entity-${highlightedEntity.id}`} preset={phaseIn}>
          <EntityInspector
            siteId={siteId}
            snapshot={snapshot}
            entity={highlightedEntity}
            onOpenEvidence={openEvidence}
            onOpenItem={(itemId) => setParams((p) => { p.set('view', `why:${itemId}`); p.set('from', 'report'); return p })}
            onOpenFinding={(findingId) => setParams((p) => { p.set('view', `question:${findingId}`); p.delete('highlight'); return p })}
            onClose={() => drop('highlight')}
          />
        </Enter>
      )}
      {evidenceId && (
        <EvidenceViewer snapshot={snapshot} evidenceId={evidenceId} tSeconds={num('t')} segmentIndex={num('seg')}
          onClose={() => drop('evidence', 't', 'seg')} />
      )}
    </>
  )
}

/** The canvas for a phase; `start` has no canvas (the chat is the stage). The Why trail and viewer sit on top. */
export function CanvasSlot({ phase, ...props }: SlotProps & { phase: Exclude<SitePhase, 'start'> }) {
  const slot = phase === 'working' ? <WorkingSlot {...props} />
    : phase === 'needs-you' ? <NeedsYouSlot {...props} /> : <ReportSlot {...props} />
  const [params] = useSearchParams()
  const trailOnly = phase === 'report' && (params.get('view') ?? '').startsWith('why:')
  return (
    <div className="grid content-start gap-4">
      <Overlays siteId={props.siteId} snapshot={props.snapshot} />
      {!trailOnly && slot}
    </div>
  )
}
