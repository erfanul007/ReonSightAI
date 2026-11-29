import { Check, FileQuestion } from 'lucide-react'
import type { SiteSnapshot } from '@/api/types'
import { ConfidenceLabel, StatusChip, Tag } from '@/components/ui'
import { itemTitle } from '@/lib/domain'
import { cn } from '@/lib/utils'
import { findItem, segmentShort, valueText } from './answerText'
import { Sheet } from './Sheet'
import { buildTrail, type StepTone, type TrailStep } from './trail'

const BADGE: Record<StepTone, string> = {
  ink: 'bg-ink text-sun',
  coral: 'bg-coral text-white',
  sun: 'bg-sun text-ink',
  leaf: 'bg-leaf text-white',
  stone: 'bg-sand text-muted ring-1 ring-inset ring-line',
}

function Step({ step, n, last }: { step: TrailStep; n: number; last: boolean }) {
  return (
    <li className="relative grid grid-cols-[32px_1fr] gap-x-3.5 pb-5 last:pb-0" data-kind={step.kind}>
      {!last && <span aria-hidden className="absolute bottom-0 left-[15px] top-9 w-0.5 rounded-full bg-line" />}
      <span
        aria-hidden
        className={cn('relative grid size-8 place-items-center rounded-[10px] font-display text-[13px] font-extrabold tabular', BADGE[step.tone])}
      >
        {step.kind === 'decided' && step.tone === 'leaf' ? <Check className="size-4" strokeWidth={3} /> : n}
      </span>
      <div className="min-w-0 pt-1.5">
        <p className="text-[14px] font-semibold leading-tight text-ink">
          <span className="sr-only">Step {n}: </span>
          {step.title}
          {step.inferredRole && (
            <span className="ml-1.5 align-middle text-[11px] font-semibold text-muted" title="The speaker role is inferred from the transcript.">
              (role inferred)
            </span>
          )}
        </p>
        {step.detail && <p className="mt-1 text-[13px] leading-snug text-muted">{step.detail}</p>}
        {step.quote && (
          <blockquote className="mt-2 rounded-[14px] bg-sand px-3.5 py-2.5 text-[13.5px] italic leading-snug text-ink">
            “{step.quote}”
          </blockquote>
        )}
        {step.image && (
          <img
            src={step.image}
            alt={step.detail ?? step.title}
            loading="lazy"
            className="mt-2.5 h-[132px] w-full rounded-[14px] border border-line bg-sand object-cover"
          />
        )}
      </div>
    </li>
  )
}

/** The vertical trail for one answer: seen, said, the conflict, the Skeptic, who decided. */
export function WhyTrail({ snapshot, itemId, className }: { snapshot: SiteSnapshot; itemId: string; className?: string }) {
  const { answer, steps, noSources } = buildTrail(snapshot, itemId)
  return (
    <section aria-label="Why this answer" className={className}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-[12px] font-semibold text-muted">The trail, step by step</h3>
        {answer && answer.status !== 'missing' && (
          <span className="inline-flex items-center gap-2 text-[12px] font-semibold text-muted">
            <ConfidenceLabel value={answer.confidence} />
            <span className="tabular" aria-label={`Confidence ${answer.confidence.toFixed(2)}`}>{answer.confidence.toFixed(2)}</span>
          </span>
        )}
      </div>
      {noSources && (
        <div className="mb-5 flex gap-3 rounded-card border-2 border-dashed border-line px-4 py-3.5">
          <FileQuestion aria-hidden className="mt-0.5 size-5 shrink-0 text-stone" strokeWidth={2} />
          <div>
            <p className="text-[14px] font-semibold text-ink">No sources</p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted">
              Nothing from this visit supports an answer here, so there is no trail to show.
            </p>
          </div>
        </div>
      )}
      {steps.length > 0 && (
        <ol className="m-0 list-none p-0">
          {steps.map((step, i) => (
            <Step key={step.key} step={step} n={i + 1} last={i === steps.length - 1} />
          ))}
        </ol>
      )}
    </section>
  )
}

const REVIEW_TAG = {
  accepted: { tone: 'leaf', text: 'Accepted by you' },
  corrected: { tone: 'leaf', text: 'Corrected by you' },
  rejected: { tone: 'coral', text: 'Rejected by you' },
  reopened: { tone: 'sun', text: 'Reopened' },
} as const

/** The answer, its status and the trail: the body of every "Why?" surface. */
export function WhyBody({ snapshot, itemId }: { snapshot: SiteSnapshot; itemId: string }) {
  const answer = snapshot.answers[itemId]
  const value = valueText(snapshot, itemId, answer?.value)
  return (
    <div className="space-y-6">
      <div className="rounded-card bg-sand px-4 py-3.5">
        <p className="text-[12px] font-semibold text-muted">Answer</p>
        <p className={cn('mt-0.5 text-[16px] font-semibold leading-snug', value ? 'text-ink' : 'text-muted')}>
          {value ?? 'No answer yet'}
        </p>
        {answer?.reason && <p className="mt-1.5 text-[13px] leading-snug text-muted">{answer.reason}</p>}
      </div>
      <WhyTrail snapshot={snapshot} itemId={itemId} />
    </div>
  )
}

export function WhyChips({ snapshot, itemId }: { snapshot: SiteSnapshot; itemId: string }) {
  const answer = snapshot.answers[itemId]
  const review = answer && answer.review !== 'unreviewed' ? REVIEW_TAG[answer.review] : null
  return (
    <>
      <StatusChip status={!answer ? 'missing' : answer.applicability === 'pending' ? 'pending' : answer.status} />
      {review && <Tag tone={review.tone}>{review.text}</Tag>}
    </>
  )
}

/** A side sheet for one answer's "Why?": title, value, status, the trail. Escape closes; focus returns. */
export function WhyPanel({
  snapshot,
  itemId,
  open = true,
  onClose,
}: {
  snapshot: SiteSnapshot
  itemId: string | null
  open?: boolean
  onClose: () => void
}) {
  const where = itemId ? findItem(snapshot, itemId) : undefined
  return (
    <Sheet
      open={open && Boolean(itemId)}
      onClose={onClose}
      eyebrow={where ? `Why this answer · ${segmentShort(where.segment.name)}` : 'Why this answer'}
      title={itemId ? itemTitle(snapshot, itemId) : ''}
      aside={itemId && <WhyChips snapshot={snapshot} itemId={itemId} />}
    >
      {itemId && <WhyBody snapshot={snapshot} itemId={itemId} />}
    </Sheet>
  )
}
