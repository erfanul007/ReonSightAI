import { useEffect, useRef, useState, type RefObject } from 'react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { ArrowRight, Check, CircleAlert, RefreshCw, RotateCcw } from 'lucide-react'
import type { SiteSnapshot } from '@/api/types'
import { Button, Cite } from '@/components/ui'
import { citeLabel } from '@/lib/domain'
import { cn } from '@/lib/utils'
import { ClarificationControls, FindingActions, type Outcome, type Run } from './Controls'
import { friendlyError, humanQuestion, subjectLine, isRevisionConflict, refsOf, rowLabel, stageItems, stakesLabel, type StageItem } from './model'
import { useQuestionSession } from './session'
import { StageEvidence } from './StageEvidence'

type Problem = { id: string } & ({ kind: 'error'; message: string; retry: () => void } | { kind: 'conflict' })

const EASE = [0.16, 1, 0.3, 1] as const

/**
 * What needs you (J3 phase 3, Q3 evidence first): one question takes the stage at a time, the cited
 * evidence beside it, and "I don't know" always there. Blockers come first, then professional questions.
 */
export function QuestionStage({ siteId, snapshot, onAllDone }: { siteId: string; snapshot: SiteSnapshot; onAllDone?: () => void }) {
  const items = stageItems(snapshot)
  const [session, update] = useQuestionSession(siteId)
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [announce, setAnnounce] = useState('')
  const reduce = useReducedMotionConfig()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const stageRef = useRef<HTMLElement>(null)
  const restoreFocus = useRef(false)

  const askable = items.filter((i) => !session.skipped.includes(i.id) && !i.waitingOnHomeowner)
  const current = items.find((i) => i.id === session.currentId) ?? askable[0] ?? null
  const decidedGone = session.decided.filter((id) => !items.some((i) => i.id === id)).length
  const total = decidedGone + items.length
  const position = current ? decidedGone + items.indexOf(current) + 1 : total

  const allDone = items.length === 0
  useEffect(() => {
    if (allDone) onAllDone?.()
  }, [allDone, onAllDone])

  // Focus restoration only: if the pressed button left with its question, focus the next title.
  const currentKey = current?.id ?? 'end'
  useEffect(() => {
    if (!restoreFocus.current) return
    restoreFocus.current = false
    headingRef.current?.focus({ preventScroll: true })
  }, [currentKey])

  useEffect(() => {
    if (!saved) return
    const t = setTimeout(() => setSaved(null), 2400)
    return () => clearTimeout(t)
  }, [saved])

  const advance = (fromId: string, outcome: Outcome) => {
    restoreFocus.current = stageRef.current?.contains(document.activeElement) ?? false
    update((s) => ({
      currentId: null,
      skipped: outcome === 'skipped' ? [...s.skipped.filter((id) => id !== fromId), fromId] : s.skipped.filter((id) => id !== fromId),
      decided: outcome === 'skipped' ? s.decided : [...s.decided.filter((id) => id !== fromId), fromId],
    }))
  }

  const run: Run = (key, fn, outcome = 'decided') => {
    if (!current || busy) return
    const item = current
    setBusy(key)
    setProblem(null)
    fn()
      .then(() => {
        const word = outcome === 'skipped' ? 'Left open' : outcome === 'waiting' ? 'Asked the homeowner' : 'Saved'
        setSaved(word)
        setAnnounce(`${word}: ${rowLabel(snapshot, item)}.`)
        advance(item.id, outcome)
      })
      .catch((e: unknown) => {
        if (isRevisionConflict(e)) {
          setProblem({ id: item.id, kind: 'conflict' })
          setAnnounce('The visit changed. Showing the latest.')
        } else {
          const message = friendlyError(e)
          setProblem({ id: item.id, kind: 'error', message, retry: () => run(key, fn, outcome) })
          setAnnounce(`Not saved. ${message}`)
        }
      })
      .finally(() => setBusy(null))
  }

  const skip = () => {
    if (!current) return
    setProblem(null)
    setAnnounce(`Left open: ${rowLabel(snapshot, current)}.`)
    advance(current.id, 'skipped')
  }

  return (
    <section
      ref={stageRef}
      aria-label="What needs you"
      className="@container relative flex h-full w-full min-w-0 min-h-0 flex-col overflow-hidden rounded-tile bg-ink text-white"
    >
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={currentKey}
          initial={reduce ? false : { opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduce ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: -28 }}
          transition={{ duration: reduce ? 0 : 0.34, ease: EASE }}
          className="flex min-h-0 flex-1 flex-col"
        >
          {current ? (
            <Question
              key={current.id}
              item={current}
              snapshot={snapshot}
              siteId={siteId}
              position={position}
              total={total}
              done={decidedGone}
              busy={busy}
              run={run}
              skip={skip}
              saved={saved}
              problem={problem?.id === current.id ? problem : null}
              dismissProblem={() => setProblem(null)}
              headingRef={headingRef}
            />
          ) : (
            <EndState
              headingRef={headingRef}
              done={allDone}
              skipped={items.filter((i) => session.skipped.includes(i.id)).length}
              waiting={items.filter((i) => i.waitingOnHomeowner).length}
              stillBlocking={snapshot.findings.some((f) => f.blocksReadiness && f.state === 'accepted')}
              onRevisit={() => update(() => ({ skipped: [], currentId: null }))}
              onContinue={onAllDone}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  )
}

function Question({
  item,
  snapshot,
  siteId,
  position,
  done,
  total,
  busy,
  run,
  skip,
  saved,
  problem,
  dismissProblem,
  headingRef,
}: {
  item: StageItem
  snapshot: SiteSnapshot
  siteId: string
  position: number
  done: number
  total: number
  busy: string | null
  run: Run
  skip: () => void
  saved: string | null
  problem: Problem | null
  dismissProblem: () => void
  headingRef: RefObject<HTMLHeadingElement | null>
}) {
  const question = humanQuestion(snapshot, item)
  const f = item.finding
  const refs = refsOf(item)
  // Observations only: quotes already stand in the evidence column.
  const notes = refs.filter((r) => r.note).slice(0, 2)
  const hasEvidence = refs.length > 0
  const long = question.length > 64

  return (
    <div
      className={cn(
        'grid min-h-0 flex-1 gap-6 p-6 @[720px]:p-7 [@media(max-height:780px)]:@[720px]:p-6',
        hasEvidence && '@[720px]:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)] @[720px]:gap-7',
      )}
    >
      {/* Without evidence the question and its control sit together in the middle, not at opposite ends. */}
      <div className={cn('flex min-h-0 flex-col gap-5', !hasEvidence && 'mx-auto w-full max-w-160 justify-center gap-8')}>
        {/* The text scrolls if it must; the decision below never leaves the screen. */}
        <div className={cn('scroll-ink -mr-3 grid min-h-0 content-start', hasEvidence ? 'flex-1' : 'flex-initial', 'gap-5 overflow-y-auto pr-3 pb-4 [mask-image:linear-gradient(to_bottom,black_calc(100%-20px),transparent)] [@media(max-height:780px)]:gap-4')}>
        <header className="grid gap-3.5">
          <div className="flex min-h-6 items-center justify-between gap-3">
            <p className="tabular text-[12.5px] font-bold text-sun">
              Question {position} of {total} · {stakesLabel(snapshot, item)}
            </p>
            <AnimatePresence>
              {saved && (
                <motion.span
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-mint px-2.5 py-0.5 text-[11.5px] font-bold text-leaf"
                >
                  <Check className="size-3.5" strokeWidth={2.8} aria-hidden />
                  {saved}
                </motion.span>
              )}
            </AnimatePresence>
          </div>
          <Progress position={position} total={total} done={done} />
          <h2
            ref={headingRef}
            tabIndex={-1}
            className={cn(
              'font-display font-extrabold leading-[1.02] tracking-[-0.03em] text-balance outline-none',
              long ? 'text-[28px] @[720px]:text-[32px] [@media(max-height:780px)]:text-[28px]' : 'text-[34px] @[720px]:text-[40px] [@media(max-height:780px)]:text-[34px]',
            )}
          >
            <KeepHyphens text={question} />
          </h2>
          {f && <p className="text-[12.5px] font-semibold text-sage">{subjectLine(snapshot, item)}</p>}
        </header>

        {f && (
          <div className="grid gap-1.5">
            <h3 className="text-[12px] font-semibold text-sage">Why I’m asking</h3>
            <p className="text-[15px] leading-relaxed text-white/85 [@media(max-height:780px)]:text-[14px] [@media(max-height:780px)]:leading-normal">
              {f.whyItMatters}{' '}
              {notes.map((r) => (
                <span key={`${r.evidenceId}-${r.tSeconds ?? ''}`}>
                  {r.note}&nbsp;<Cite>{citeLabel(snapshot, r)}</Cite>{' '}
                </span>
              ))}
            </p>
          </div>
        )}
        {f?.nextStep && (
          <div className="grid gap-1.5 [@media(max-height:780px)]:hidden">
            <h3 className="text-[12px] font-semibold text-sage">What I’d do next</h3>
            <p className="text-[15px] leading-relaxed text-white/85">{f.nextStep}</p>
          </div>
        )}
        {!f && item.clarification?.example && <p className="text-[15px] leading-relaxed text-white/85">{item.clarification.example}</p>}

        </div>

        <div className="grid shrink-0 gap-3">
          {problem && <ProblemBanner problem={problem} onClose={dismissProblem} />}
          {item.clarification ? (
            <ClarificationControls clarification={item.clarification} siteId={siteId} busy={busy} run={run} keys />
          ) : (
            <FindingActions snapshot={snapshot} item={item} siteId={siteId} busy={busy} run={run} keys onSkip={skip} />
          )}
        </div>
      </div>
      {hasEvidence && <StageEvidence key={item.id} snapshot={snapshot} item={item} />}
    </div>
  )
}

/** Hyphenated words never break at the hyphen in a display title ("per-" then "phase" reads badly). */
function KeepHyphens({ text }: { text: string }) {
  return text.split(/(\S*-\S*)/).map((part, i) =>
    part.includes('-') ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  )
}

function Progress({ position, total, done }: { position: number; total: number; done: number }) {
  if (total < 2) return null
  return (
    <div className="flex gap-1" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-1 flex-1 rounded-full transition-colors duration-300',
            i < done ? 'bg-sun' : i + 1 === position ? 'bg-white' : 'bg-ink-2',
          )}
        />
      ))}
    </div>
  )
}

function ProblemBanner({ problem, onClose }: { problem: Problem; onClose: () => void }) {
  if (problem.kind === 'conflict') {
    return (
      <div role="alert" className="flex items-start gap-3 rounded-card bg-sky-soft px-4 py-3 text-ink">
        <RefreshCw className="mt-0.5 size-4 shrink-0 text-sky" strokeWidth={2.4} aria-hidden />
        <p className="flex-1 text-[13.5px] leading-snug">
          <b>The visit changed, here is the latest.</b> Check it and decide again.
        </p>
        <button type="button" onClick={onClose} className="-my-1 min-h-11 px-1 text-[13px] font-bold text-sky underline-offset-4 hover:underline">
          OK
        </button>
      </div>
    )
  }
  return (
    <div role="alert" className="flex items-start gap-3 rounded-card bg-coral-soft px-4 py-3 text-ink">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-coral-text" strokeWidth={2.4} aria-hidden />
      <p className="flex-1 text-[13.5px] leading-snug">
        <b className="text-coral-text">Not saved.</b> {problem.message} Nothing changed on the visit.
      </p>
      <Button size="sm" variant="ink" onClick={problem.retry} className="-my-0.5 min-h-11">
        <RotateCcw className="size-3.5" strokeWidth={2.6} aria-hidden />
        Retry
      </Button>
    </div>
  )
}

function EndState({
  headingRef,
  done,
  skipped,
  waiting,
  stillBlocking,
  onRevisit,
  onContinue,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>
  done: boolean
  skipped: number
  waiting: number
  stillBlocking: boolean
  onRevisit: () => void
  onContinue?: () => void
}) {
  const open = [skipped && `${skipped} left open`, waiting && `${waiting} waiting on the homeowner`].filter(Boolean).join(' · ')
  return (
    <div className="grid flex-1 place-items-center p-10 text-center">
      <div className="grid max-w-120 justify-items-center gap-4">
        <span className={cn('grid size-12 place-items-center rounded-full', done ? 'bg-leaf text-white' : 'bg-ink-2 text-sun')}>
          {done ? <Check className="size-6" strokeWidth={2.8} aria-hidden /> : <ArrowRight className="size-6" strokeWidth={2.6} aria-hidden />}
        </span>
        <h2 ref={headingRef} tabIndex={-1} className="font-display text-[36px] font-extrabold leading-[1.04] tracking-[-0.03em] outline-none">
          {done ? 'Nothing else needs you.' : 'That’s all I can ask right now.'}
        </h2>
        <p className="text-[15px] leading-relaxed text-white/80">
          {done
            ? stillBlocking
              ? 'Every blocker has a decision. Booked checks still block planning until they are done; the report keeps them on top.'
              : 'Every blocker has a decision and every question an answer. The report has the rest.'
            : `${open}. ${skipped + waiting === 1 ? 'It still blocks' : 'They still block'} planning until someone decides.`}
        </p>
        {!done && (
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {skipped > 0 && (
              <Button variant="onInk" size="lg" onClick={onRevisit}>
                <RotateCcw className="size-4" strokeWidth={2.4} aria-hidden />
                Back to the open ones
              </Button>
            )}
            {onContinue && (
              <Button variant="sun" size="lg" onClick={onContinue}>
                Continue to the report
                <ArrowRight className="size-4" strokeWidth={2.6} aria-hidden />
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
