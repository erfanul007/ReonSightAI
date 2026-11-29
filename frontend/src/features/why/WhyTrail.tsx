// "Why this answer?": the trail for one checklist item, built only from what the snapshot holds (UI_UX §5 item 4).
// Look: E2's "The trail, step by step" tile and RF's component drill-down (agents.html#E2, report.html#RF).
import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import type { AnswerValue, EvidenceRef, Finding, ItemAnswer, SiteSnapshot } from '@/api/types'
import { Cite, citeLabel, ConfidenceLabel, Eyebrow, StatusChip, Tile } from '@/components/ui'
import { cn, formatTime, priorityLabel } from '@/lib/utils'

export type WhyTrailProps = {
  snapshot: SiteSnapshot
  itemId: string
  onOpenEvidence: (ref: EvidenceRef) => void
  className?: string
}

type Item = { id: string; title?: string; parts?: { id: string; text?: string; title?: string }[] }
type StepKind = 'seen' | 'said' | 'other' | 'conflict' | 'decided' | 'skeptic'

function formatValue(value: AnswerValue | null, item: Item | undefined): string {
  if (!value) return 'No value'
  const partText = (id: string | null) => {
    const p = item?.parts?.find((p) => p.id === id)
    return p?.text ?? p?.title ?? id ?? 'None'
  }
  if (value.type === 'radio') return partText(value.partId)
  if (value.type === 'checkbox') return value.partIds.map(partText).join(', ') || 'None'
  if (value.type === 'text') return value.text
  const n = Object.values(value.slots).flat().length
  return n ? `${n} photo${n === 1 ? '' : 's'}` : 'No photos'
}

const REVIEW: Record<Exclude<ItemAnswer['review'], 'unreviewed'>, string> = {
  accepted: 'Accepted by a professional',
  corrected: 'Corrected by a professional',
  rejected: 'Rejected by a professional',
  reopened: 'Reopened: new evidence contradicts the review',
}

const FINDING_STATE: Record<Finding['state'], string> = {
  open: 'Still open',
  accepted: 'Confirmed by a professional',
  dismissed: 'Dismissed',
  resolved: 'Resolved by later evidence',
}

/** Board `.stp`: a 30 px numbered tile on a line; coral for a gap or a disagreement, leaf once a person decided. */
function Step({ n, kind, tone = 'ink', title, children }: { n: ReactNode; kind: StepKind; tone?: 'ink' | 'bad' | 'me'; title: string; children?: ReactNode }) {
  return (
    <li data-step={kind} className="relative grid grid-cols-[30px_1fr] gap-3 pb-3.5 before:absolute before:top-[30px] before:bottom-0 before:left-[14px] before:w-0.5 before:bg-line last:pb-0 last:before:hidden">
      <span aria-hidden className={cn('grid size-[30px] place-items-center rounded-[10px] font-display text-[13px]',
        tone === 'bad' ? 'bg-coral text-white' : tone === 'me' ? 'bg-leaf text-white' : 'bg-ink text-sun')}>
        {n}
      </span>
      <div className="min-w-0 pt-1 text-sm">
        <b className="font-semibold">{title}</b>
        <div className="mt-0.5 flex flex-col gap-1.5 text-[12.5px] text-muted">{children}</div>
      </div>
    </li>
  )
}

export function WhyTrail({ snapshot, itemId, onOpenEvidence, className }: WhyTrailProps) {
  const item = snapshot.checklist.blocks
    .flatMap((b) => b.segments.flatMap((s) => s.items))
    .find((i) => i.id === itemId) as Item | undefined
  const answer = snapshot.answers[itemId]
  const byId = new Map(snapshot.evidence.map((e) => [e.id, e]))
  const refs = answer?.evidence ?? []
  const seen = refs.filter((r) => r.sourceKind === 'seen')
  const said = refs.filter((r) => r.sourceKind === 'said')
  const other = refs.filter((r) => r.sourceKind !== 'seen' && r.sourceKind !== 'said')
  const competing = snapshot.entities
    .filter((e) => e.itemIds.includes(itemId))
    .flatMap((e) => e.assertions.filter((a) => a.competing?.length).map((a) => ({ entity: e, a })))
  const findings = snapshot.findings.filter((f) => f.itemIds.includes(itemId))
  const history = [...(answer?.history ?? [])].sort((a, b) => a.revision - b.revision)

  const cite = (ref: EvidenceRef, label?: string) => (
    <Cite key={`${ref.evidenceId}-${ref.tSeconds ?? ''}-${ref.segmentIndex ?? ''}`} evidence={ref} onOpen={onOpenEvidence}>
      {label}
    </Cite>
  )
  const segOf = (r: EvidenceRef) => (r.segmentIndex !== undefined ? byId.get(r.evidenceId)?.segments?.find((s) => s.index === r.segmentIndex) : undefined)
  const timeOf = (r: EvidenceRef) => segOf(r)?.timeSeconds ?? r.tSeconds
  const whoOf = (r: EvidenceRef) => {
    const seg = segOf(r)
    return seg ? (seg.role === 'unknown' ? seg.speaker : `${seg.role} (inferred)`) : undefined
  }

  const citeSaid = (r: EvidenceRef) => {
    const t = r.sourceKind === 'said' ? timeOf(r) : undefined
    return cite(r, t !== undefined ? `Said at ${formatTime(t)}` : undefined)
  }

  let n = 0
  const steps: ReactNode[] = []

  if (seen.length) {
    const one = seen.length === 1 ? seen[0] : undefined
    steps.push(
      <Step key="seen" n={++n} kind="seen"
        title={one ? `Seen · ${one.evidenceId}${one.tSeconds !== undefined ? ` at ${formatTime(one.tSeconds)}` : ''}` : `Seen in ${seen.length} sources`}>
        {seen.map((r) => {
          const ev = byId.get(r.evidenceId)
          const still = r.tSeconds !== undefined ? ev?.keyframes?.find((k) => k.tSeconds === r.tSeconds)?.url : undefined
          const thumb = still ?? ev?.thumbUrl ?? (ev?.kind === 'photo' ? ev.url : undefined)
          return (
            <div key={`${r.evidenceId}-${r.tSeconds ?? ''}`} className="flex flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-2">
                {!one && cite(r)}
                {(r.note ?? ev?.label) && <span>{r.note ?? ev?.label}</span>}
              </span>
              {thumb && (
                <button type="button" aria-label={`Open ${citeLabel(r)}`} onClick={() => onOpenEvidence(r)}
                  className="overflow-hidden rounded-xl hover:outline-2 hover:outline-sun">
                  <img src={thumb} alt={ev?.label ?? r.evidenceId} className="h-[110px] w-full object-cover" />
                </button>
              )}
            </div>
          )
        })}
      </Step>,
    )
  }

  if (said.length) {
    const one = said.length === 1 ? said[0] : undefined
    const t = one && timeOf(one)
    steps.push(
      <Step key="said" n={++n} kind="said"
        title={one ? ['Said', whoOf(one), t !== undefined ? formatTime(t) : undefined].filter(Boolean).join(' · ') : `Said ${said.length} times in the visit`}>
        {said.map((r) => {
          const quote = r.quote ?? segOf(r)?.text
          return (
            <div key={`${r.evidenceId}-${r.segmentIndex ?? r.tSeconds ?? ''}`} className="flex flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-2">
                {citeSaid(r)}
                {!one && whoOf(r) && <span>{whoOf(r)}</span>}
              </span>
              {quote && <blockquote className="rounded-xl bg-sand px-2.5 py-2 text-[13px] text-ink italic">“{quote}”</blockquote>}
            </div>
          )
        })}
      </Step>,
    )
  }

  if (other.length)
    steps.push(
      <Step key="other" n={++n} kind="other" title="Other sources">
        <span className="flex flex-wrap gap-2">{other.map((r) => cite(r))}</span>
      </Step>,
    )

  if (competing.length || answer?.status === 'conflict')
    steps.push(
      <Step key="conflict" n="!" kind="conflict" tone="bad" title="The sources disagree">
        {competing.map(({ entity, a }) => (
          <div key={`${entity.id}-${a.key}`} className="flex flex-col gap-1.5">
            <span>
              {entity.label} · {a.label}: <b className="font-semibold text-ink">{a.value}</b>
              {a.competing!.map((c) => (
                <span key={c.value}>
                  {' '}
                  vs <b className="font-semibold text-ink">{c.value}</b>
                </span>
              ))}
            </span>
            <span className="flex flex-wrap gap-1.5">
              {a.evidence.map(citeSaid)}
              {a.competing!.flatMap((c) => c.evidence.map(citeSaid))}
            </span>
          </div>
        ))}
        {!competing.length && answer?.reason && <span>{answer.reason}</span>}
      </Step>,
    )

  if (answer) {
    const lines: ReactNode[] = history.map((h) => (
      <span key={h.revision}>
        Revision <span className="tabular">{h.revision}</span> · {h.by === 'professional' ? 'a professional' : 'the assistant'} set{' '}
        <b className="font-semibold text-ink">{formatValue(h.value, item)}</b> · <time dateTime={h.at}>{new Date(h.at).toLocaleString()}</time>
      </span>
    ))
    const open = answer.status !== 'filled' && answer.review === 'unreviewed'
    const reviewed = answer.review !== 'unreviewed'
    const title = reviewed ? REVIEW[answer.review as keyof typeof REVIEW] : open ? 'Left open for a person' : 'Filled by the assistant, not reviewed yet'
    if (open && answer.nextStep) lines.push(<span key="next">Next: {answer.nextStep}</span>)
    steps.push(
      <Step key="decided" n={reviewed ? <Check className="size-4" strokeWidth={3} /> : ++n} kind="decided"
        tone={open ? 'bad' : reviewed ? 'me' : 'ink'} title={title}>
        {lines}
      </Step>,
    )
  }

  if (findings.length)
    steps.push(
      <Step key="skeptic" n={n + 1} kind="skeptic" title="Skeptic">
        {findings.map((f) => (
          <div key={f.id} className="flex flex-col gap-0.5">
            <span>
              Flagged: <b className="font-semibold text-ink">{f.title}</b> · {f.certainty} · {f.blocksReadiness ? 'blocks planning' : priorityLabel(f.severity)}
            </span>
            <span>
              {FINDING_STATE[f.state]}
              {f.resolution?.note ? `: ${f.resolution.note}` : ''}
              {f.state === 'open' && ` · Next: ${f.nextStep}`}
            </span>
          </div>
        ))}
      </Step>,
    )

  const sources = new Set(refs.map((r) => r.evidenceId)).size
  return (
    <Tile role="region" aria-label={`Why: ${item?.title ?? itemId}`} className={cn('grid gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)]', className)}>
      <header className="flex flex-col gap-2.5">
        <div>
          <h3 className="font-display text-2xl leading-none">Why: {item?.title ?? itemId}</h3>
          <small className="mt-1 block text-xs text-muted">
            {sources === 1 ? '1 source' : `${sources} sources`}
            {competing.length > 0 && ' · the sources disagree'}
          </small>
        </div>
        {answer ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={answer.applicability === 'pending' ? 'pending' : answer.status} />
              <ConfidenceLabel value={answer.confidence} showNumber />
            </div>
            <dl className="text-[13px]">
              <div className="flex justify-between gap-2.5 border-t border-line py-[7px] first:border-t-0">
                <dt>{item?.title ?? 'Answer'}</dt>
                <dd className={cn('text-right font-bold', !answer.value && 'text-muted')}>{formatValue(answer.value, item)}</dd>
              </div>
            </dl>
            {answer.reason && <p className="text-[13px] text-muted">{answer.reason}</p>}
          </>
        ) : (
          <p className="text-sm text-muted">Not answered yet.</p>
        )}
      </header>
      <div className="flex flex-col gap-2.5">
        <h4><Eyebrow caps={false}>The trail, step by step</Eyebrow></h4>
        {refs.length === 0 && <p className="rounded-xl bg-sand px-3 py-2 text-sm text-muted">No sources</p>}
        {steps.length > 0 && <ol className="flex flex-col">{steps}</ol>}
      </div>
    </Tile>
  )
}
