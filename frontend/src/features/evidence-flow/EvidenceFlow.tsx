// E2 evidence flow: sources → facts → components → answers → checks, ribbons sized by real link counts.
import { useState } from 'react'
import { motion } from 'motion/react'
import { Check, Circle, CircleAlert, LoaderCircle } from 'lucide-react'
import type { Run, RunStage, SiteSnapshot } from '@/api/types'
import { Tile } from '@/components/ui'
import { flowParticles, Tick, useReduced } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useActivity } from '@/api/hooks'
import { activityLines, ago, STEPS } from './activity'
import { flowCounts, type FlowNode } from './flowCounts'

export type EvidenceFlowProps = { snapshot: SiteSnapshot; className?: string }

const COLOR: Record<FlowNode, string> = {
  photos: 'var(--color-sun)',
  videos: 'var(--color-sun)',
  statements: 'var(--color-sky)',
  notes: 'var(--color-stone)',
  facts: 'var(--color-ink)',
  components: 'var(--color-leaf)',
  answers: 'var(--color-leaf)',
  checks: 'var(--color-coral)',
}
const COLUMN: Record<FlowNode, number> = { photos: 0, videos: 0, statements: 0, notes: 0, facts: 1, components: 2, answers: 3, checks: 4 }
const CAPTIONS = [
  ['What we got', 'Your photos, clips and conversation'],
  ['What we noticed', 'Each fact with its source'],
  ["What's in the house", 'Facts grouped into components'],
  ['What we answered', 'Checklist items with sources'],
  ['What we flagged', 'Risks, gaps and conflicts'],
]

const VIEW_H = 300
const NODE_W = 132
const x = (col: number) => 12 + col * 176

type Node = { id: FlowNode; value: number; label: string; sub?: string; y: number; h: number }

function layout(snapshot: SiteSnapshot) {
  const c = flowCounts(snapshot)
  const sources = (['photos', 'videos', 'statements', 'notes'] as const).filter((g) => c.sources[g] > 0)
  const raw: Omit<Node, 'y' | 'h'>[] = [
    ...(sources.length ? sources : (['photos'] as const)).map((g) => ({ id: g, value: c.sources[g], label: g })),
    { id: 'facts', value: c.facts, label: 'facts' },
    { id: 'components', value: c.components, label: 'components', sub: c.unplaced ? `${c.unplaced} not placed` : undefined },
    { id: 'answers', value: c.answered, label: 'answered', sub: `${c.open} still open` },
    { id: 'checks', value: c.flagged, label: 'flagged', sub: c.blockers ? `${c.blockers} block readiness` : undefined },
  ]
  const max = Math.max(1, ...raw.map((n) => n.value))
  // A box is its text plus a part that grows with its count. In a crowded column (four kinds of source, one of
  // them a 300-line transcript) the growing part shrinks so the column fits; only when the text alone does not
  // fit does the drawing get taller.
  const GAP = 14
  const PAD = 8
  const columns = [0, 1, 2, 3, 4].map((col) => {
    const inCol = raw.filter((n) => COLUMN[n.id] === col)
    const base = inCol.map((n) => 64 + (n.sub ? 16 : 0))
    const grow = inCol.map((n) => (150 * n.value) / max)
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
    const room = VIEW_H - 2 * PAD - GAP * (inCol.length - 1) - sum(base)
    const k = Math.min(1, Math.max(0, room) / (sum(grow) || 1))
    const hs = base.map((b, i) => b + Math.round(grow[i] * k))
    return { inCol, hs, total: sum(hs) + GAP * (inCol.length - 1) }
  })
  const height = Math.max(VIEW_H, ...columns.map((c) => c.total + 2 * PAD))
  const nodes: Node[] = []
  for (const { inCol, hs, total } of columns) {
    let y = (height - total) / 2
    inCol.forEach((n, i) => {
      nodes.push({ ...n, y, h: hs[i] })
      y += hs[i] + GAP
    })
  }
  return { counts: c, nodes, height }
}

const ORDER: RunStage[] = ['planning', 'extracting', 'linking', 'analysing', 'verifying', 'publishing']

type StepState = 'done' | 'current' | 'stopped' | 'upcoming'
function stepState(run: Run, stage: RunStage): StepState {
  if (run.status === 'completed' || run.status === 'partial') return 'done'
  if (run.status === 'idle' || !run.stage) return 'upcoming'
  const d = ORDER.indexOf(stage) - ORDER.indexOf(run.stage)
  if (d < 0) return 'done'
  if (d > 0) return 'upcoming'
  return run.status === 'running' ? 'current' : 'stopped'
}

const STEP_ICON = { done: Check, current: LoaderCircle, stopped: CircleAlert, upcoming: Circle }
const STEP_WORD = { done: 'Done', current: 'Working', stopped: 'Stopped', upcoming: 'Waiting' }
const STEP_TILE = {
  done: 'bg-mint text-leaf',
  current: 'bg-sun text-[#5a3d00]',
  stopped: 'bg-coral-soft text-coral-text',
  upcoming: 'bg-sand text-muted', // the board fades to .55; muted text on sand keeps AA contrast instead
}

export function EvidenceFlow({ snapshot, className }: EvidenceFlowProps) {
  const reduced = useReduced()
  const { counts, nodes, height } = layout(snapshot)
  const { run } = snapshot
  const running = run.status === 'running'
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const maxLink = Math.max(1, ...counts.links.map((l) => l.value))
  const outs = new Map<FlowNode, number>()
  const ins = new Map<FlowNode, number>()

  const ribbons = counts.links.flatMap((l) => {
    const a = byId.get(l.from)
    const b = byId.get(l.to)
    if (!a || !b) return []
    const oi = outs.get(a.id) ?? 0
    const ii = ins.get(b.id) ?? 0
    outs.set(a.id, oi + 1)
    ins.set(b.id, ii + 1)
    const x1 = x(COLUMN[a.id]) + NODE_W
    const x2 = x(COLUMN[b.id])
    const y1 = a.y + a.h * (0.3 + 0.2 * oi)
    const y2 = b.y + b.h * (0.3 + 0.15 * ii)
    return [{ key: `${l.from}-${l.to}`, d: `M${x1} ${y1} C ${x1 + 60} ${y1}, ${x2 - 60} ${y2}, ${x2} ${y2}`, w: 2 + (22 * l.value) / maxLink, color: COLOR[b.id] }]
  })

  // Before a count exists the columns still read as one flow: a thin dashed guide, never sized like data.
  const linked = new Set(ribbons.map((r) => r.key))
  const guides = nodes.flatMap((a) => nodes.filter((b) => COLUMN[b.id] === COLUMN[a.id] + 1 && !linked.has(`${a.id}-${b.id}`)).map((b) => {
    const x1 = x(COLUMN[a.id]) + NODE_W
    const x2 = x(COLUMN[b.id])
    const y1 = a.y + a.h / 2
    const y2 = b.y + b.h / 2
    return { key: `${a.id}-${b.id}`, d: `M${x1} ${y1} C ${x1 + 22} ${y1}, ${x2 - 22} ${y2}, ${x2} ${y2}` }
  }))

  const label = `From ${(['photos', 'videos', 'statements', 'notes'] as const).map((g) => `${counts.sources[g]} ${g}`).join(', ')} to ${counts.facts} facts, ${counts.components} components, ${counts.answered} answered and ${counts.open} open checklist items, ${counts.flagged} flagged, ${counts.blockers} blocking`

  return (
    <div className={cn('grid content-start gap-3.5', className)}>
    <Tile role="region" aria-label="Evidence flow" className="flex flex-col gap-2">
      {/* `.tile h3`: 600 12 px muted, title left, live count right. */}
      <header className="flex flex-wrap items-baseline justify-between gap-2 text-xs font-semibold text-muted">
        <h3>From evidence to answers{running && ' · live'}</h3>
        {run.totalSources > 0 && (
          <span className="tabular">
            <Tick value={run.processedSources} /> of {run.totalSources} sources read
          </span>
        )}
      </header>

      <svg viewBox={`0 0 860 ${height}`} className="w-full" role="img" aria-label={label} data-testid="evidence-flow">
        {guides.map((g) => (
          <path key={g.key} d={g.d} fill="none" stroke="var(--color-stone)" strokeWidth={1.5} strokeDasharray="2 6" strokeLinecap="round" />
        ))}
        {ribbons.map((r) => (
          <g key={r.key} data-link={r.key}>
            <motion.path d={r.d} fill="none" stroke={r.color} strokeOpacity={0.28} strokeLinecap="round" initial={false} animate={{ strokeWidth: r.w }} />
            {running && !reduced && (
              <motion.path
                d={r.d}
                fill="none"
                stroke="var(--color-ink)"
                strokeOpacity={0.55}
                strokeWidth={1.6}
                strokeDasharray="3 17"
                animate={{ strokeDashoffset: [0, -20] }}
                transition={flowParticles}
              />
            )}
          </g>
        ))}
        {nodes.map((n) => {
          const dark = n.id === 'facts'
          const nx = x(COLUMN[n.id])
          return (
            <g key={n.id} data-node={n.id}>
              <rect x={nx} y={n.y} width={NODE_W} height={n.h} rx={14} fill={dark ? 'var(--color-ink)' : 'var(--color-surface)'} stroke={COLOR[n.id]} strokeWidth={2} />
              <text x={nx + 14} y={n.y + 36} className="font-display" fontSize={26} style={{ fontVariantNumeric: 'tabular-nums' }} fill={dark ? 'var(--color-sun)' : 'var(--color-ink)'}>
                <Tick value={n.value} />
              </text>
              <text x={nx + 14} y={n.y + 56} fontSize={13} fontWeight={600} fill={dark ? '#fff' : 'var(--color-ink)'}>
                {n.label}
              </text>
              {n.sub && (
                <text x={nx + 14} y={n.y + 76} fontSize={11.5} fontWeight={500} fill={dark ? 'var(--color-sage)' : 'var(--color-muted)'} style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {n.sub}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      <div className="grid grid-cols-5 gap-2 text-xs text-muted">
        {CAPTIONS.map(([title, body]) => (
          <div key={title}>
            <b className="block text-[13px] text-ink">{title}</b>
            {body}
          </div>
        ))}
      </div>

    </Tile>

      {/* J3 `.agrow`: one tile per step, mint when done, sun while working, faded while waiting. */}
      <Tile>
        <h3 className="mb-2.5 text-xs font-semibold text-muted">What the team is doing</h3>
        <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7" aria-label="What the team is doing">
          {STEPS.map(({ stage, who, label, detail }) => {
            const state = stepState(run, stage)
            const Icon = STEP_ICON[state]
            const counting = state === 'current' && stage === 'extracting' && run.totalSources > 0
            return (
              <li key={label} data-state={state} title={detail} className={cn('flex min-h-[76px] flex-col gap-1 rounded-2xl px-3 py-2.5 text-[11.5px]', STEP_TILE[state])}>
                <span className="font-mono text-[10px] font-semibold tracking-[.08em] uppercase opacity-80">{who}</span>
                <b className={cn('font-display text-[13px] leading-tight font-bold tracking-normal', state !== 'upcoming' && 'text-ink')}>{label}</b>
                <span className="leading-snug">{detail}</span>
                {counting && (
                  <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-black/15">
                    <i className="block h-full bg-ink" style={{ width: `${(100 * run.processedSources) / run.totalSources}%` }} />
                  </span>
                )}
                <span className="tabular mt-auto flex items-center gap-1 font-semibold">
                  <Icon aria-hidden className={cn('size-3.5 shrink-0', state === 'current' && !reduced && 'motion-safe:animate-spin')} strokeWidth={2.75} />
                  {STEP_WORD[state]}
                </span>
              </li>
            )
          })}
        </ol>
        <ActivityLog siteId={snapshot.site.id} />
      </Tile>
    </div>
  )
}

/** The audit trail behind the step tiles: every stored event with when it happened. Closed until asked for. */
function ActivityLog({ siteId }: { siteId: string }) {
  const [open, setOpen] = useState(false)
  const activity = useActivity(siteId, open)
  const now = activity.dataUpdatedAt || 0 // re-read on every poll, so "3 min ago" stays true while open
  const lines = activityLines(activity.data ?? [])
  return (
    <details className="mt-3 text-[12.5px]" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold text-muted hover:text-ink">Activity log</summary>
      {activity.isPending ? <p className="mt-2 text-muted">Loading…</p>
        : activity.isError ? <p role="alert" className="mt-2 text-coral-text">The log could not be loaded.</p>
        : !lines.length ? <p className="mt-2 text-muted">Nothing has happened on this site yet.</p>
        : (
          <ol aria-label="Activity log" className="mt-2 grid max-h-56 gap-1 overflow-y-auto pr-1">
            {lines.map((l) => (
              <li key={l.key} className="flex items-baseline gap-2 rounded-lg bg-sand px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate font-semibold text-ink">{l.text}{l.count > 1 && <span className="text-muted"> × {l.count}</span>}</span>
                <time dateTime={l.at} title={new Date(l.at).toLocaleTimeString()} className="tabular shrink-0 text-muted">{ago(l.at, now)}</time>
              </li>
            ))}
          </ol>
        )}
    </details>
  )
}
