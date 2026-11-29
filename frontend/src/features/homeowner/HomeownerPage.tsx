// H3 (ui-ux/canvas/homeowner.html#H3): invite-scoped, phone first. Their house with only their task markers, one task
// per screen (Q3 photo and number frames, ui-ux/canvas/questions.html#Q3), "Sent" never shown as "Confirmed".
// No findings, labels or values: only the homeowner's own requests. Expired link: errors.html#X1 frame 4.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router'
import { Camera, Check, ChevronLeft, Lock } from 'lucide-react'
import { useHouse, useInvitation, useSubmitInvitation } from '@/api/hooks'
import type { Clarification } from '@/api/types'
import { Button, IconButton, LogoMark, TextArea } from '@/components/ui'
import { buildHouseModel, IsoHouse } from '@/features/house'
import { cn } from '@/lib/utils'
import { homeownerTasks, taskKind, taskMarkers, taskStatus, type TaskStatus } from './tasks'

/** sessionStorage flag set by the installer's demo role switch (holds the site to return to). */
export const DEMO_PERSONA_KEY = 'reonsight:demo-persona'

type Answer = string | File[] | 'unknown'

// A 4xx on the invite means the link is expired, revoked or wrong; anything else is a connection problem.
const isLinkError = (e: unknown) =>
  (typeof e === 'object' && e !== null && 'status' in e && typeof e.status === 'number' && e.status >= 400 && e.status < 500) ||
  (e instanceof Error && /^4\d\d\b/.test(e.message))

const isGeneric = (askedBy: string) => /installer/i.test(askedBy)
const whoShort = (askedBy: string) => (isGeneric(askedBy) ? 'your installer' : askedBy)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// Board `.big-o`: 56 px, 18 px radius, 2.5 px ink outline, Inter 700 16. `.pri` is ink, `.sun` is sun.
const BIG = 'min-h-14 w-full rounded-card border-[2.5px] px-[18px] py-[15px] text-base'
// Board `.h`: Bricolage 800 30/1.04, -0.03em.
const H = 'font-display text-[30px] leading-[1.04] font-extrabold tracking-[-0.03em]'
const LEAD = 'text-[14.5px] leading-normal text-muted'

/** Board `.ph-hd` + `.body`: logo, site, who; the body fills the phone and pins `bottom` to the bottom.
 *  From `lg` the page uses the desktop width: with a `house` it sits left and everything else right, like the
 *  installer's canvas; without one the content is a centred column. */
function Phone({ title, sub, aside, heading, house, bottom, children }: { title: string; sub: string; aside?: ReactNode; heading?: ReactNode; house?: ReactNode; bottom?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg text-ink lg:max-w-6xl">
      <header className="flex flex-none items-center gap-2.5 px-5 pt-4 pb-3 lg:px-10 lg:pt-6">
        <LogoMark className="size-[30px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[17px] leading-none font-extrabold">{title}</p>
          <p className="mt-1 truncate text-xs text-muted">{sub}</p>
        </div>
        {aside}
      </header>
      <div className={cn('flex flex-1 flex-col gap-3.5 px-5 pt-1.5 pb-[22px] lg:px-10 lg:pt-6',
        house ? 'lg:grid lg:grid-cols-[1.3fr_1fr] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-12' : 'lg:mx-auto lg:w-full lg:max-w-xl')}>
        {heading && <div className="lg:col-start-2">{heading}</div>}
        {house && <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1">{house}</div>}
        <div className="flex flex-1 flex-col gap-3.5 lg:col-start-2">
          {children}
          {bottom && <div className="mt-auto grid gap-2 pt-2">{bottom}</div>}
        </div>
      </div>
    </main>
  )
}

export function HomeownerPage() {
  const { token = '' } = useParams()
  const invite = useInvitation(token)

  if (invite.isPending)
    return (
      <Phone title="ReonSight AI" sub="Loading your invitation">
        <div aria-busy="true" aria-label="Loading" className="grid gap-3.5">
          <div className="h-16 w-3/4 motion-safe:animate-pulse rounded-control bg-sand" />
          <div className="aspect-[480/380] motion-safe:animate-pulse rounded-tile bg-sand" />
          <div className="h-[70px] motion-safe:animate-pulse rounded-card bg-sand" />
        </div>
      </Phone>
    )

  if (invite.isError) {
    if (isLinkError(invite.error)) return <LinkProblem />
    return (
      <LinkProblem
        title="We couldn't open your invitation"
        text="Check your connection and try again."
        action={
          <Button variant="ink" className={BIG} onClick={() => void invite.refetch()}>
            Try again
          </Button>
        }
      />
    )
  }

  return <Invite token={token} {...invite.data} />
}

/** X1 expired link: centred, nothing internal, the one way forward pinned to the bottom. */
function LinkProblem({
  title = 'This link has expired',
  text = "For your privacy, invite links stop working after a while, and a link that was mistyped won't open. Your installer can send you a new one.",
  action,
}: {
  title?: string
  text?: string
  action?: ReactNode
}) {
  return (
    <main role={action ? 'alert' : undefined} className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 bg-bg px-[22px] pt-[68px] pb-8 text-center text-ink">
      <LogoMark className="mx-auto mb-6" />
      <h1 className={H}>{title}</h1>
      <p className="text-[15.5px] leading-normal text-muted">{text}</p>
      <div className="mt-auto grid gap-2">
        {action}
        <small className="text-xs text-muted">Nothing you sent before is lost.</small>
      </div>
    </main>
  )
}

function Invite({
  token,
  siteId,
  siteName,
  askedBy,
  requests,
}: {
  token: string
  siteId: string
  siteName: string
  askedBy: string
  requests: Clarification[]
}) {
  const house = useHouse(siteId)
  const tasks = useMemo(() => homeownerTasks(requests), [requests])
  const [sentHere, setSentHere] = useState(() => new Set<string>())
  const [openId, setOpenId] = useState<string>()
  const markers = taskMarkers(tasks, sentHere)
  // The house gives the shape only; its own component markers are not the homeowner's business.
  const model = { ...buildHouseModel(house.data ?? []), zones: [], unplaced: [] }
  const todo = tasks.filter((t) => taskStatus(t, sentHere) === 'todo')
  const active = tasks.find((t) => t.id === openId)
  const who = whoShort(askedBy)
  const sub = `Invited by ${who}`

  if (!tasks.length)
    return (
      <Phone title={siteName} sub={sub}>
        <h1 className={H}>Nothing needed right now</h1>
        <p className={LEAD}>{cap(who)} has no questions for you at the moment.</p>
      </Phone>
    )

  if (active)
    return (
      <TaskScreen
        key={active.id}
        token={token}
        siteName={siteName}
        task={active}
        n={tasks.indexOf(active) + 1}
        sent={tasks.map((t) => taskStatus(t, sentHere) === 'sent')}
        status={taskStatus(active, sentHere)}
        askedBy={askedBy}
        // Back to the house: the marker turning "Sent" is the confirmation (board H3 phase 4).
        onSent={(id) => {
          setSentHere((s) => new Set(s).add(id))
          setOpenId(undefined)
        }}
        onClose={() => setOpenId(undefined)}
      />
    )

  const houseCard = (
    <div className="rounded-tile bg-[linear-gradient(180deg,#DCEBFF,#FFF3DA)] px-3 pt-4 pb-2">
      <IsoHouse model={model} compact extraMarkers={markers} onMarkerClick={setOpenId} nameFor={(m) => m.label} />
      {/* Compact hides the drawing's own text, so the markers' names sit under it as the board's labels. */}
      <ul aria-hidden className="flex flex-wrap justify-center gap-1.5 pb-1">
        {markers.map((m) => (
          <li key={m.id} className={cn('inline-flex items-center gap-1.5 rounded-[10px] px-[9px] py-[5px] text-xs font-bold', m.tone === 'conflict' ? 'bg-ink text-white' : 'bg-sun-soft text-sun-text')}>
            <span className={cn('grid size-4 place-items-center rounded-full border-2 border-ink text-[9px] text-ink', m.tone === 'conflict' ? 'bg-sun' : 'bg-surface')}>{m.n}</span>
            {m.label}
          </li>
        ))}
      </ul>
    </div>
  )

  if (!todo.length)
    return (
      <Phone title={siteName} sub="Thank you" bottom={<Note who={who} siteName={siteName} />}
        heading={<h1 className={H}>All sent to {who}</h1>} house={houseCard}>
        <p className={LEAD}>{cap(who)} checks them next. Tap a marker to see what you sent.</p>
        <ol className="grid rounded-card border border-line bg-surface p-3.5 text-sm">
          <li className="relative grid grid-cols-[22px_1fr] gap-2.5 pb-3 before:absolute before:top-[22px] before:bottom-0 before:left-2.5 before:w-0.5 before:bg-line">
            <span aria-hidden className="grid size-[22px] place-items-center rounded-full bg-leaf text-white">
              <Check className="size-3" strokeWidth={4} />
            </span>
            You sent {tasks.length === 1 ? 'your answer' : `${tasks.length} answers`}
          </li>
          <li className="grid grid-cols-[22px_1fr] gap-2.5">
            <span aria-hidden className="size-[22px] rounded-full bg-sun motion-safe:animate-pulse" />
            {cap(who)} checks them
          </li>
        </ol>
      </Phone>
    )

  const first = todo[0]
  return (
    <Phone
      title={siteName}
      sub={sub}
      heading={<h1 className={H}>Your home, {todo.length} {todo.length === 1 ? 'thing' : 'things'} to add</h1>}
      house={houseCard}
      bottom={
        <>
          <Button variant="sun" className={BIG} onClick={() => setOpenId(first.id)}>
            Start with the {first.control.type === 'number' ? 'number' : taskKind(first).toLowerCase()}
          </Button>
          <Note who={who} siteName={siteName} />
        </>
      }
    >
      {/* Desktop has room for the questions themselves; on a phone the markers and the button carry it. */}
      <ol aria-label="What to add" className="hidden gap-2 lg:grid">
        {tasks.map((t, i) => {
          const sent = taskStatus(t, sentHere) === 'sent'
          return (
            <li key={t.id}>
              <button type="button" onClick={() => setOpenId(t.id)}
                className="flex w-full items-center gap-3 rounded-card border border-line bg-surface p-3 text-left transition hover:border-ink">
                <span aria-hidden className={cn('grid size-7 flex-none place-items-center rounded-full border-2 border-ink text-xs font-bold', sent ? 'bg-surface' : 'bg-sun')}>{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <b className="line-clamp-2 text-[15px] leading-snug">{t.question}</b>
                  <small className="text-[13px] text-muted">{taskKind(t)} · {sent ? 'Sent' : 'To do'}</small>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      <div className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
        <span aria-hidden className="grid size-11 flex-none place-items-center rounded-full bg-sky-soft font-display text-base font-extrabold text-sky">
          {initials(askedBy)}
        </span>
        <div className="min-w-0">
          <b className="block text-[15px]">{isGeneric(askedBy) ? 'Your installer' : askedBy}</b>
          <small className="text-[13px] text-muted">{isGeneric(askedBy) ? `for ${siteName}` : 'your installer'}</small>
        </div>
      </div>
      <p className={LEAD}>Tap a marker, or start with the first one. No account needed.</p>
    </Phone>
  )
}

function Note({ who, siteName }: { who: string; siteName: string }) {
  return (
    <p className="flex items-start gap-2 text-[12.5px] text-muted">
      <Lock aria-hidden className="mt-0.5 size-3.5 flex-none" />
      What you send goes to {who} for {siteName}.
    </p>
  )
}

const initials = (name: string) =>
  isGeneric(name) ? '?' : name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

const FRAMING: Record<'photo' | 'video' | 'both', string> = {
  photo: 'Step back so the whole spot fits in one photo. Hold the phone level, use daylight and avoid the flash.',
  video: 'Move slowly. Use daylight and say out loud what you are showing.',
  both: 'Step back so the whole spot fits in. Hold the phone level, use daylight and avoid the flash.',
}

function TaskScreen({
  token,
  siteName,
  task,
  n,
  sent,
  status,
  askedBy,
  onSent,
  onClose,
}: {
  token: string
  siteName: string
  task: Clarification
  n: number
  sent: boolean[]
  status: TaskStatus
  askedBy: string
  onSent: (id: string) => void
  onClose: () => void
}) {
  const submit = useSubmitInvitation(token)
  const who = whoShort(askedBy)
  const send = (answer: Answer) =>
    submit.mutate({ clarificationId: task.id, answer }, { onSuccess: () => onSent(task.id) })
  const idk = (
    <button
      type="button"
      disabled={submit.isPending}
      onClick={() => send('unknown')}
      className="min-h-11 p-2.5 text-[15px] text-muted underline underline-offset-[3px] disabled:opacity-50"
    >
      I don't know
    </button>
  )
  const retry = submit.isError && (
    <div role="alert" className="grid gap-2 rounded-card bg-coral-soft px-3.5 py-3 text-sm font-semibold text-coral-text">
      That didn't send. Check your connection and try again.
      <Button variant="secondary" onClick={() => submit.variables && send(submit.variables.answer)}>
        Try again
      </Button>
    </div>
  )

  return (
    <main
      role="region"
      aria-labelledby={`task-${task.id}`}
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg text-ink lg:max-w-2xl lg:pt-4"
    >
      <header className="flex flex-none items-center gap-2.5 py-3 pr-5 pl-1.5">
        <IconButton label="Back to your home" icon={ChevronLeft} className="size-11" onClick={onClose} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[17px] leading-none font-extrabold">{siteName}</p>
          <p className="mt-1 truncate text-xs text-muted">{isGeneric(askedBy) ? 'Your installer asks' : `${askedBy}, your installer, asks`}</p>
        </div>
        <span role="img" aria-label={`${n} of ${sent.length}`} className="flex flex-none gap-[5px]">
          {sent.map((s, i) => (
            <i key={i} className={cn('h-[5px] w-[22px] rounded-full', s || i === n - 1 ? 'bg-ink' : 'bg-line')} />
          ))}
        </span>
      </header>
      <div className="flex flex-1 flex-col gap-3.5 px-5 pt-1.5 pb-5">
        <h1 id={`task-${task.id}`} className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.03em] lg:text-[36px]">
          {task.question}
        </h1>
        {status === 'sent' ? (
          <>
            <p className="inline-flex items-center gap-2 self-start rounded-full bg-sun-soft px-2.5 py-1 text-xs font-bold text-sun-text">Sent</p>
            <p className={LEAD}>
              {task.state === 'unknown' ? "You told us you don't know. That's fine." : 'You sent this.'} {cap(who)} checks it next.
            </p>
            {task.control.type !== 'upload' && typeof task.answer === 'string' && (
              <p className="rounded-card border-[2.5px] border-ink bg-surface px-4 py-3 font-display text-2xl font-extrabold">{task.answer}</p>
            )}
            <div className="mt-auto grid">
              <Button className={BIG} onClick={onClose}>
                Back to your home
              </Button>
            </div>
          </>
        ) : (
          <Control task={task} who={who} pending={submit.isPending} onSend={send} after={<>{retry}{idk}</>} />
        )}
      </div>
    </main>
  )
}

/** The task body down to the bottom buttons; `after` (retry + "I don't know") closes the pinned bottom block. */
function Control({
  task,
  who,
  pending,
  onSend,
  after,
}: {
  task: Clarification
  who: string
  pending: boolean
  onSend: (a: Answer) => void
  after: ReactNode
}) {
  const [value, setValue] = useState('')
  const [file, setFile] = useState<File>()
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])
  const c = task.control
  const sendLabel = pending ? 'Sending…' : `Send to ${who}`
  const example = task.example && <p className={LEAD}>{task.example}</p>
  const bottom = (children: ReactNode) => <div className="mt-auto grid gap-2 pt-2">{children}{after}</div>

  if (c.type === 'choice')
    return (
      <>
        {example}
        <div className="grid gap-2" role="group" aria-label="Your answer">
          {c.options.map((o) => (
            <Button
              key={o}
              aria-pressed={value === o}
              className={cn(BIG, 'font-semibold', value === o && 'border-sun bg-sun enabled:hover:bg-sun')}
              onClick={() => setValue(o)}
            >
              {o}
            </Button>
          ))}
        </div>
        {bottom(
          <Button variant="ink" className={BIG} disabled={!value || pending} onClick={() => onSend(value)}>
            {sendLabel}
          </Button>,
        )}
      </>
    )

  if (c.type === 'upload') {
    const accept = c.accept === 'photo' ? 'image/*' : c.accept === 'video' ? 'video/*' : 'image/*,video/*'
    const noun = c.accept === 'video' ? 'video' : c.accept === 'both' ? 'photo or video' : 'photo'
    const picker = (label: string, primary: boolean) => (
      <label
        className={cn(
          'inline-flex cursor-pointer items-center justify-center gap-2 border-ink font-bold focus-within:ring-2 focus-within:ring-sky',
          BIG,
          primary ? 'bg-ink text-white' : 'bg-surface',
        )}
      >
        {label}
        <input type="file" accept={accept} capture="environment" className="sr-only" onChange={(e) => setFile(e.target.files?.[0])} />
      </label>
    )
    return (
      <>
        {/* Q3 `.shot`: the framing guide drawn as a dashed frame; the picked photo replaces it. */}
        <figure className="relative m-0 h-[300px] overflow-hidden rounded-[20px] bg-sand">
          {file && preview ? (
            file.type.startsWith('video/') ? (
              <video src={preview} controls className="size-full bg-ink object-contain" />
            ) : (
              <img src={preview} alt={`Your ${noun}`} className="size-full object-cover" />
            )
          ) : (
            <div className="absolute inset-[18px] grid place-items-center content-center gap-3 rounded-2xl border-[3px] border-dashed border-stone px-6 text-center text-sm">
              <Camera aria-hidden className="size-9 text-muted" strokeWidth={1.75} />
              <p>
                <span className="font-semibold">How to frame it: </span>
                {FRAMING[c.accept]}
              </p>
            </div>
          )}
          {file && (
            <figcaption className="absolute right-2.5 bottom-2.5 rounded-lg bg-ink/85 px-[9px] py-1 text-[11px] font-semibold text-white">
              Your {noun}
            </figcaption>
          )}
        </figure>
        {example}
        {bottom(
          file ? (
            <>
              <Button variant="ink" className={BIG} disabled={pending} onClick={() => onSend([file])}>
                {pending ? 'Sending…' : `Send ${noun}`}
              </Button>
              {picker(`Take another ${noun}`, false)}
            </>
          ) : (
            picker('Open camera', true)
          ),
        )}
      </>
    )
  }

  const submitText = (e: FormEvent) => {
    e.preventDefault()
    if (value.trim()) onSend(c.type === 'number' ? `${value.trim()} ${c.unit}` : value.trim())
  }
  return (
    <form className="flex flex-1 flex-col gap-3.5" onSubmit={submitText}>
      {example}
      {c.type === 'number' ? (
        // Q3 `.num`: the number big in Bricolage, the unit beside it.
        <label className="flex items-center overflow-hidden rounded-card border-[2.5px] border-ink bg-surface focus-within:ring-2 focus-within:ring-sky">
          <span className="sr-only">Your answer in {c.unit}</span>
          <input
            type="number"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="0"
            className="min-w-0 flex-1 bg-transparent px-4 py-3.5 font-display text-4xl leading-none font-extrabold tracking-[-0.02em] tabular placeholder:text-line focus:outline-none"
          />
          <span className="px-4 text-base font-bold text-muted">{c.unit}</span>
        </label>
      ) : (
        <label className="grid gap-1.5">
          <span className="text-xs font-semibold text-muted">Your answer</span>
          <TextArea rows={4} value={value} onChange={(e) => setValue(e.target.value)} className="rounded-card border-[2.5px] text-base" />
        </label>
      )}
      {bottom(
        <Button type="submit" variant="ink" className={BIG} disabled={!value.trim() || pending}>
          {sendLabel}
        </Button>,
      )}
    </form>
  )
}
