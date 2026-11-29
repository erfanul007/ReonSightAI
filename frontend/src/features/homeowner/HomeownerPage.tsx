import { useMemo, useState } from 'react'
import { shortName } from '@/lib/domain'
import { motion, useReducedMotion } from 'motion/react'
import { useParams } from 'react-router'
import type { Clarification } from '@/api/types'
import { useInvitation, useSubmitInvitation } from '@/api/hooks'
import { Check } from 'lucide-react'
import { Button, Tag } from '@/components/ui'
import { DEV_FALLBACK_INVITATION } from './devFallback'
import {
  buildTasks,
  capitalise,
  countWord,
  firstNameOf,
  homeownerHouse,
  initialsOf,
  isNotImplemented,
  linkProblem,
  taskNoun,
  timeLabel,
  type SentAnswer,
  type SentRecord,
  type Task,
} from './model'
import { ActionBar, BIG, Column, Header, HomeSkeleton, HouseStage, LinkProblem, PrivacyNote, TaskRow, Track, WhoCard } from './parts'
import { TaskView } from './TaskView'

// Mock mode keeps its store in this browser profile; a private window cannot reach it (D17 applies to http mode).
const IS_MOCK = import.meta.env.VITE_API_MODE !== 'http'

type View = { kind: 'home' } | { kind: 'task'; id: string }

/** Every request seen so far, latest version first-seen order: the invitation lists only open ones, but "Sent" must stay visible. */
function mergeKnown(known: Clarification[], incoming: Clarification[]) {
  const byId = new Map(incoming.map((r) => [r.id, r]))
  const knownIds = new Set(known.map((r) => r.id))
  return [...known.map((r) => byId.get(r.id) ?? r), ...incoming.filter((r) => !knownIds.has(r.id))]
}

export function HomeownerPage() {
  const { token = '' } = useParams()
  const query = useInvitation(token)
  const submit = useSubmitInvitation(token)
  const reduce = useReducedMotion()

  const usingDevFallback = query.isError && isNotImplemented(query.error)
  const data = usingDevFallback ? DEV_FALLBACK_INVITATION : query.data

  const [sent, setSent] = useState<Record<string, SentRecord>>({})
  const [known, setKnown] = useState<Clarification[]>(() => data?.requests ?? [])
  const [seenData, setSeenData] = useState(data)
  if (data !== seenData) {
    setSeenData(data)
    setKnown(mergeKnown(known, data?.requests ?? []))
  }
  const [view, setView] = useState<View>({ kind: 'home' })
  const [justSent, setJustSent] = useState<string | null>(null)

  // A request that left the open list without being sent from here is no longer needed: drop it.
  const tasks = useMemo(() => {
    const live = new Set((data?.requests ?? []).map((r) => r.id))
    const visible = known.filter((r) => live.has(r.id) || sent[r.id])
    return buildTasks(visible, visible.map((r) => r.id), sent)
  }, [data, known, sent])
  const house = useMemo(() => homeownerHouse(tasks), [tasks])

  if (!token || (query.isError && !usingDevFallback)) {
    return <LinkProblem kind={token ? linkProblem(query.error) : 'invalid'} onRetry={() => void query.refetch()} />
  }
  if (!data) return <HomeSkeleton />

  const firstName = firstNameOf(data.askedBy)
  const name = capitalise(firstName)
  const open = tasks.filter((t) => t.status === 'open')
  const doneCount = tasks.length - open.length
  const nextOpen = (after?: string) => open.find((t) => t.request.id !== after) ?? null

  const go = (next: View) => {
    setView(next)
    if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  }
  const openTask = (id: string) => {
    setJustSent(null)
    go({ kind: 'task', id })
  }

  const submitTask = async (task: Task, answer: string | File[] | 'unknown', sentAnswer: SentAnswer) => {
    let simulated = false
    try {
      await submit.mutateAsync({ clarificationId: task.request.id, answer })
    } catch (err) {
      // Only the labelled dev fallback may pretend a send worked; any other failure stays an error with Retry.
      if (!(usingDevFallback && isNotImplemented(err))) throw err
      simulated = true
    }
    setSent((prev) => ({ ...prev, [task.request.id]: { answer: sentAnswer, at: new Date(), simulated } }))
    setJustSent(task.request.id)
  }

  const current = view.kind === 'task' ? tasks.find((t) => t.request.id === view.id) : undefined
  const generic = name === 'Your installer'
  const sub = generic ? 'Your installer asks' : `${name}, your installer, asks`

  if (current) {
    return (
      <Column>
        <Header siteName={shortName(data.siteName)} sub={sub} done={doneCount} total={tasks.length} />
        <TaskView
          key={current.request.id}
          task={current}
          total={tasks.length}
          firstName={firstName}
          next={nextOpen(current.request.id)}
          onBack={() => go({ kind: 'home' })}
          onNext={() => {
            const next = nextOpen(current.request.id)
            if (next) openTask(next.request.id)
          }}
          onSubmit={(answer, sentAnswer) => submitTask(current, answer, sentAnswer)}
        />
      </Column>
    )
  }

  const first = open[0]
  const allConfirmed = tasks.length > 0 && tasks.every((t) => t.status === 'confirmed')
  const lastSent = Object.values(sent).reduce<Date | null>((a, r) => (!a || r.at > a ? r.at : a), null)
  const minutes = Math.max(1, Math.ceil(open.reduce((m, t) => m + (t.request.control.type === 'upload' ? 1 : 0.5), 0)))

  const title =
    tasks.length === 0
      ? 'Nothing needed right now'
      : open.length === 0
        ? allConfirmed
          ? `${name} confirmed everything`
          : tasks.length === 1
            ? `Sent to ${name}`
            : `All sent to ${name}`
        : doneCount > 0
          ? `${open.length === 1 ? 'One more thing' : `${open.length} more things`} for your plan`
          : `Hi, ${open.length === 1 ? 'one quick thing' : `${open.length} quick things`} for your plan`

  const lead =
    tasks.length === 0
      ? `${name} has everything needed for now. If anything comes up, you’ll get a text with this link.`
      : open.length === 0
        ? tasks.length === 1
          ? `${name} checks your answer, usually the same day. It now sits on your home’s plan.`
          : `${name} checks your answers, usually the same day. They now sit on your home’s plan.`
        : doneCount > 0
          ? `Thank you, that’s with ${name}. ${open.length === 1 ? 'This last one takes' : `These ${open.length} take`} about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
          : `${capitalise(countWord(open.length))} ${open.length === 1 ? 'thing helps' : 'things help'} ${firstName} plan your home’s energy system. About ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`

  const rise = (i: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay: 0.06 * i, ease: [0.16, 1, 0.3, 1] as const } }

  return (
    <Column>
      <Header siteName={shortName(data.siteName)} sub={`Invited by ${name}`} done={doneCount} total={tasks.length} />
      <main className="flex flex-col gap-4 px-5 pt-3 pb-4">
        {usingDevFallback && (
          <p role="note" className="rounded-btn bg-sun-soft px-3.5 py-2.5 text-[13px] text-sun-text">
            <b className="font-bold">Local preview fallback.</b> The invitation service isn’t available, so sample requests are shown.
          </p>
        )}
        <motion.div {...rise(0)}>
          {tasks.length === 0 && (
            <Tag tone="leaf" className="mb-3">
              <Check aria-hidden className="size-3.5" strokeWidth={3} />
              All clear
            </Tag>
          )}
          <h1 className="font-display text-[31px] leading-[1.04] font-extrabold text-balance">{title}</h1>
          <p className="mt-2 text-[15.5px] leading-snug text-muted">{lead}</p>
        </motion.div>

        <motion.div {...rise(1)}>
          <WhoCard askedBy={data.askedBy} initials={initialsOf(data.askedBy)} line={generic ? 'Asks for your home' : 'Your installer'} />
        </motion.div>

        <motion.div {...rise(2)}>
          <HouseStage model={house} onSelect={openTask} highlightIds={first ? [first.request.id] : []} />
        </motion.div>

        {tasks.length > 0 && (
          <motion.section {...rise(3)} aria-labelledby="ho-tasks">
            <h2 id="ho-tasks" className="mb-2 text-[12.5px] font-semibold text-muted">
              {open.length > 0 ? `Tap a marker or a task · ${doneCount} of ${tasks.length} done` : `Your ${tasks.length === 1 ? 'answer' : 'answers'}`}
            </h2>
            <ul className="grid gap-2.5">
              {tasks.map((task) => (
                <TaskRow
                  key={task.request.id}
                  task={task}
                  next={task === first}
                  ripple={task.request.id === justSent}
                  firstName={name}
                  onOpen={() => openTask(task.request.id)}
                />
              ))}
            </ul>
          </motion.section>
        )}

        {tasks.length > 0 && open.length === 0 && (
          <motion.div {...rise(4)}>
            <Track
              steps={[
                { label: `You sent ${tasks.length === 1 ? 'your answer' : `${countWord(tasks.length)} answers`}`, detail: lastSent ? `Today ${timeLabel(lastSent)}` : undefined, state: 'done' },
                { label: `${name} ${allConfirmed ? 'confirmed' : 'checks'} ${tasks.length === 1 ? 'it' : 'them'}`, detail: allConfirmed ? undefined : 'Usually the same day', state: allConfirmed ? 'done' : 'now' },
                { label: 'Your plan gets ready', detail: `${name} will be in touch`, state: allConfirmed ? 'now' : 'later' },
              ]}
            />
          </motion.div>
        )}

        <motion.div {...rise(5)} className="pt-1">
          <PrivacyNote firstName={name} />
          {open.length === 0 && tasks.length > 0 && (
            <p className="mt-2 text-[12.5px] leading-snug text-muted">You can close this page. The link keeps working if {name} needs anything else.</p>
          )}
          {IS_MOCK && <p className="mt-3 text-center text-[11px] text-muted/80">Demo replay · use a normal window of this browser</p>}
        </motion.div>
      </main>

      {first && (
        <ActionBar>
          <Button variant="sun" size="lg" className={BIG} onClick={() => openTask(first.request.id)}>
            {doneCount === 0 ? 'Start' : 'Continue'} with the {taskNoun(first.request)}
          </Button>
        </ActionBar>
      )}
    </Column>
  )
}
