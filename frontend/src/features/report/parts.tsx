import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { AlertTriangle, Camera, ChevronRight, CircleDashed, FileDown, GitCompare, Lock, ShieldCheck, type LucideIcon } from 'lucide-react'
import type { Finding, SiteSnapshot } from '@/api/types'
import { Button, Tag } from '@/components/ui'
import type { HouseMarker } from '@/features/house'
import { segmentShort } from '@/features/why/answerText'
import type { SegmentStat } from '@/lib/domain'
import { cn } from '@/lib/utils'
import {
  ACTOR_TONE, blockShort, checklistSummary, decisionTime,
  type AttentionRow, type DecisionRow, type Verdict, provenanceOf,
} from './model'

// ---------- shared

export function TileHead({ title, meta, id }: { title: ReactNode; meta?: ReactNode; id?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-[12px] font-semibold text-muted">{title}</h2>
      {meta !== undefined && <span className="text-[12px] font-semibold text-muted tabular">{meta}</span>}
    </div>
  )
}

export const MARKER_BADGE: Record<HouseMarker['tone'], string> = {
  coral: 'bg-coral text-white',
  sun: 'bg-sun text-ink',
  sky: 'bg-sky text-white',
  leaf: 'bg-leaf text-white',
  stone: 'bg-stone text-white',
}

const KIND_ICON: Record<Finding['kind'], LucideIcon> = { risk: AlertTriangle, conflict: GitCompare, gap: CircleDashed, quality: Camera }

export function FindingBadge({ row, className }: { row: Pick<AttentionRow, 'n' | 'tone' | 'finding'>; className?: string }) {
  const base = 'grid size-7 shrink-0 place-items-center rounded-full font-display text-[13px] font-extrabold tabular'
  if (row.n !== undefined && row.tone)
    return (
      <span className={cn(base, MARKER_BADGE[row.tone], className)} aria-label={`Marker ${row.n}`}>
        {row.n}
      </span>
    )
  const Icon = KIND_ICON[row.finding.kind]
  return (
    <span aria-hidden className={cn(base, row.finding.blocksReadiness ? 'bg-coral-soft text-coral-text' : 'bg-sand text-muted', className)}>
      <Icon className="size-3.5" strokeWidth={2.4} />
    </span>
  )
}

// ---------- verdict

export function VerdictTile({
  verdict, approved, onExport, onApprove,
}: { verdict: Verdict; approved: boolean; onExport: () => void; onApprove: () => void }) {
  return (
    <section aria-labelledby="verdict-q" className="rounded-tile bg-ink p-6 text-white">
      <h2 id="verdict-q" className="text-[12px] font-semibold text-sage">Can planning start?</h2>
      <p className="mt-3 font-display text-[44px] font-extrabold leading-[0.95] tracking-[-0.035em]" aria-live="polite">
        {verdict.headline}
      </p>
      <p className="mt-3.5 text-[15px] leading-[1.5] text-white/85">{verdict.reason}</p>
      <div className="mt-6 grid grid-cols-2 gap-2.5">
        <Button variant="sun" size="lg" onClick={onExport}>
          <FileDown aria-hidden className="size-4.5" strokeWidth={2.4} />
          Export draft
        </Button>
        {verdict.ready ? (
          <Button variant="onInk" size="lg" onClick={onApprove} aria-pressed={approved} className={cn(approved && 'border-leaf bg-leaf hover:border-leaf hover:bg-leaf')}>
            <ShieldCheck aria-hidden className="size-4.5" strokeWidth={2.4} />
            {approved ? 'Approved' : 'Approve'}
          </Button>
        ) : (
          <Button variant="locked" size="lg" disabled aria-describedby="approve-reason" className="border-sage/45 text-sage">
            <Lock aria-hidden className="size-4" strokeWidth={2.4} />
            Approve
          </Button>
        )}
      </div>
      <p id="approve-reason" className="mt-3 text-[12px] font-semibold text-sage">
        {verdict.ready
          ? approved ? 'Approved on this device. Saving approvals to Reonic comes next.' : 'Nothing blocks planning. Approval is your call.'
          : 'Approval opens once nothing blocks planning.'}
      </p>
    </section>
  )
}

// ---------- needs attention

export function AttentionList({ rows, onOpen, hadFindings = true }: { rows: AttentionRow[]; onOpen: (findingId: string) => void; hadFindings?: boolean }) {
  const firstOther = rows.findIndex((r) => !r.finding.blocksReadiness)
  return (
    <section aria-labelledby="attention-h" className="rounded-tile border border-line bg-surface p-5 pb-3">
      <TileHead id="attention-h" title="Needs attention · by who acts" meta={rows.length} />
      {rows.length === 0 ? (
        <p className="pb-3 text-[14px] text-muted">{hadFindings ? 'Nothing open. Every finding has been decided.' : 'No findings from this visit.'}</p>
      ) : (
        <ol className="-mx-2 m-0 list-none p-0">
          {rows.map((row, i) => (
            <li key={row.finding.id}>
              {i === firstOther && i > 0 && (
                <p className="mx-2 mb-1 mt-3 border-t border-line pt-3 text-[11.5px] font-semibold text-muted">Then, by who acts</p>
              )}
              <button
                type="button"
                onClick={() => onOpen(row.finding.id)}
                className="group grid w-full grid-cols-[28px_1fr_16px] items-start gap-3 rounded-[14px] px-2 py-3 text-left transition-colors hover:bg-sand"
              >
                <FindingBadge row={row} className="mt-px" />
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold leading-snug text-ink">{row.finding.title}</span>
                  <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted">{row.detail}</span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {row.finding.blocksReadiness && <Tag tone="coral">Blocks planning</Tag>}
                    <Tag tone={ACTOR_TONE[row.finding.actor]}>
                      <span className="sr-only">Who acts: </span>
                      {row.actor}
                    </Tag>
                    {row.finding.kind === 'quality' && <Tag tone="stone">Nice to have</Tag>}
                  </span>
                </span>
                <ChevronRight aria-hidden className="mt-1 size-4 text-stone opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

// ---------- checklist bars

function Bar({ seg, delay }: { seg: SegmentStat; delay: number }) {
  const reduce = useReducedMotion()
  const done = seg.applicable ? (seg.answered / seg.applicable) * 100 : 0
  return (
    <span aria-hidden className="flex h-2 w-full overflow-hidden rounded-full bg-sand">
      <motion.span
        className="h-full origin-left rounded-full bg-leaf"
        style={{ width: `${done}%` }}
        initial={reduce ? false : { scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
      />
      {seg.open > 0 && (
        <motion.span
          className={cn('h-full flex-1 rounded-full bg-sun', done > 0 && 'ml-0.5')}
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: delay + 0.55 }}
        />
      )}
    </span>
  )
}

export function ChecklistBars({ snapshot, onOpen }: { snapshot: SiteSnapshot; onOpen: (segmentId: string) => void }) {
  const sum = checklistSummary(snapshot)
  const groups: { name: string; segments: SegmentStat[] }[] = []
  for (const seg of sum.segments) {
    const name = blockShort(seg.block)
    const g = groups.find((entry) => entry.name === name)
    if (g) g.segments.push(seg)
    else groups.push({ name, segments: [seg] })
  }
  const meta = [sum.notApplicable ? `${sum.notApplicable} not applicable` : null, sum.everyAnswerCited ? 'every answer cited' : null]
    .filter(Boolean)
    .join(' · ')
  let k = 0
  return (
    <section aria-labelledby="checklist-h" className="rounded-tile border border-line bg-surface p-5">
      <TileHead
        id="checklist-h"
        title={<>Checklist · <span className="tabular">{sum.answered} of {sum.applicable}</span> answered</>}
        meta={meta}
      />
      <div className="grid gap-x-10 gap-y-4 md:grid-cols-2">
        {[groups.slice(0, 1), groups.slice(1)].map((col, c) => (
          <div key={c} className="space-y-4">
            {col.map((g) => (
              <div key={g.name}>
                <p className="mb-1 text-[11.5px] font-bold text-ink">{g.name}</p>
                <ul className="-mx-2 m-0 list-none p-0">
                  {g.segments.map((seg) => (
                    <li key={seg.id}>
                      <button
                        type="button"
                        onClick={() => onOpen(seg.id)}
                        aria-label={`${segmentShort(seg.name)}: ${seg.answered} of ${seg.applicable} answered`}
                        className="grid w-full grid-cols-[minmax(0,1fr)_minmax(80px,38%)_44px] items-center gap-3 rounded-[11px] px-2 py-1.5 text-left transition-colors hover:bg-sand"
                      >
                        <span className="truncate text-[13px] text-ink">{segmentShort(seg.name)}</span>
                        <Bar seg={seg} delay={0.15 + 0.04 * k++} />
                        <span className={cn('text-right text-[13px] font-semibold tabular', seg.open ? 'text-ink' : 'text-leaf')}>
                          {seg.answered}/{seg.applicable}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-4 text-[12px] font-semibold text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-leaf" />Answered</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-sun" />Open</span>
      </p>
    </section>
  )
}

// ---------- how we know

export function Provenance({ snapshot }: { snapshot: SiteSnapshot }) {
  const p = provenanceOf(snapshot)
  const cells = [
    { n: p.photos, label: 'photos', sub: p.stills ? `+ ${p.stills} clip stills` : 'no clips' },
    { n: p.facts, label: 'facts noticed', sub: `in ${snapshot.entities.length} components` },
    { n: p.answers, label: 'answers', sub: `${p.citations} citations` },
    { n: p.heldBack, label: 'held back by the Skeptic', sub: 'for a person to decide' },
  ]
  return (
    <section aria-labelledby="how-h" className="rounded-tile border border-line bg-surface p-5">
      <TileHead id="how-h" title="How we know" meta="evidence → facts → answers → second opinion" />
      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {cells.map((c, i) => (
          <div key={c.label} className={cn('relative rounded-card px-4 py-3.5', i === 3 ? 'bg-sun-soft' : 'bg-sand')}>
            <dt className="sr-only">{c.label}</dt>
            <dd className="m-0">
              <span className="block font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] text-ink tabular">{c.n}</span>
              <span className="mt-2 block text-[13px] font-semibold leading-tight text-ink">{c.label}</span>
              <span className="mt-0.5 block text-[12px] text-muted tabular">{c.sub}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[12px] leading-snug text-muted">
        Held back: answers the second-opinion check would not publish as filled, because sources disagree or the call needs a person.
      </p>
    </section>
  )
}

// ---------- decided by a person

export function Decisions({ rows, onOpen }: { rows: DecisionRow[]; onOpen: (row: DecisionRow) => void }) {
  return (
    <section aria-labelledby="decided-h" className="rounded-tile border border-line bg-surface p-5 pb-3">
      <TileHead id="decided-h" title="Decided by a person" meta={rows.length || undefined} />
      {rows.length === 0 ? (
        <p className="pb-3 text-[13.5px] leading-snug text-muted">
          Nothing yet. Every answer here is the assistant’s draft until you accept or correct it.
        </p>
      ) : (
        <ul className="-mx-2 m-0 list-none p-0">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onOpen(row)}
                className="grid w-full grid-cols-[1fr_auto] gap-3 rounded-[14px] px-2 py-2.5 text-left transition-colors hover:bg-sand"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-semibold text-ink">{row.title}</span>
                  <span className="block truncate text-[12.5px] text-muted">{row.detail}</span>
                </span>
                <span className="pt-0.5 text-[12px] font-semibold text-muted tabular">{decisionTime(row)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
