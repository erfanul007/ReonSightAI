import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Check, ChevronRight, Clock, Lock, RefreshCw, Unlink, WifiOff } from 'lucide-react'
import { Button, Logo } from '@/components/ui'
import { IsoHouse, type HouseModel } from '@/features/house'
import { cn } from '@/lib/utils'
import { kindLabel, sentSummary, timeLabel, type Task } from './model'

/** The 440 px phone column on the daylight page; the sticky action sits at its bottom. */
export function Column({ children }: { children: ReactNode }) {
  return (
    <div className="daylight min-h-dvh text-ink">
      <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col sm:pt-6">{children}</div>
    </div>
  )
}

export function Header({ siteName, sub, done, total }: { siteName: string; sub: string; done?: number; total?: number }) {
  return (
    <header className="flex items-center gap-3 px-5 pt-4 pb-2">
      <Logo size={34} />
      <div className="min-w-0">
        <p className="truncate font-display text-[17px] leading-tight font-extrabold">{siteName}</p>
        <p className="truncate text-[12.5px] text-muted">{sub}</p>
      </div>
      {total != null && total > 1 && done != null && (
        <div className="ml-auto flex items-center gap-[5px]" role="img" aria-label={`${done} of ${total} sent`}>
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={cn('h-[5px] w-[22px] rounded-full transition-colors duration-500', i < done ? 'bg-leaf' : 'bg-line')}
            />
          ))}
        </div>
      )}
    </header>
  )
}

/** A finite ring that grows out of a marker or a check when something lands. Reduced motion: nothing. */
export function Ripple({ className, delay = 0 }: { className?: string; delay?: number }) {
  const reduce = useReducedMotion()
  if (reduce) return null
  return (
    <motion.span
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 rounded-full border-2 border-leaf', className)}
      initial={{ scale: 1, opacity: 0.7 }}
      animate={{ scale: 2.4, opacity: 0 }}
      transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], repeat: 2, repeatDelay: 0.15, delay }}
    />
  )
}

/** Fixed size so the layout holds whatever the house renderer draws inside it. */
export function HouseStage({
  model,
  onSelect,
  highlightIds,
}: {
  model: HouseModel
  onSelect: (id: string) => void
  highlightIds: string[]
}) {
  return (
    <div className="relative h-[232px] w-full overflow-hidden rounded-tile border border-line bg-[linear-gradient(180deg,var(--color-sky-soft)_0%,var(--color-sun-soft)_100%)]">
      <span aria-hidden className="absolute -top-10 -right-8 size-36 rounded-full bg-sun/25 blur-2xl" />
      <IsoHouse
        model={model}
        size="card"
        onSelect={onSelect}
        highlightIds={highlightIds}
        reveal
        className="absolute inset-0 size-full"
      />
    </div>
  )
}

const STATUS_TAG = {
  open: { text: 'To do', cls: 'bg-ink text-white' },
  sent: { text: 'Sent', cls: 'bg-sun-soft text-sun-text' },
  confirmed: { text: 'Confirmed', cls: 'bg-mint text-leaf' },
} as const

export function MarkerBadge({ task, ripple }: { task: Task; ripple?: boolean }) {
  const done = task.status !== 'open'
  return (
    <span
      className={cn(
        'relative grid size-9 shrink-0 place-items-center rounded-full font-display text-[15px] font-extrabold text-white tabular transition-colors duration-500',
        done ? 'bg-leaf' : 'bg-sky',
      )}
    >
      {ripple && <Ripple />}
      {done ? <Check aria-hidden className="size-[18px]" strokeWidth={3} /> : task.n}
    </span>
  )
}

export function TaskRow({ task, next, ripple, firstName, onOpen }: { task: Task; next: boolean; ripple: boolean; firstName: string; onOpen: () => void }) {
  const tag = STATUS_TAG[task.status]
  const meta =
    task.status === 'confirmed'
      ? `${firstName} confirmed it`
      : task.sent
        ? `${task.sent.answer.kind === 'unknown' ? 'You said you don’t know' : 'Sent'} · ${timeLabel(task.sent.at)}`
        : task.status === 'sent'
          ? 'Sent'
          : kindLabel(task.request)
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'group grid min-h-[76px] w-full grid-cols-[36px_1fr_auto] items-center gap-3.5 rounded-card border bg-surface px-3.5 py-3 text-left',
          'transition-[transform,box-shadow,border-color] duration-150 ease-out active:translate-y-px',
          next ? 'border-2 border-ink shadow-sticker' : 'border-line hover:border-stone',
        )}
      >
        <MarkerBadge task={task} ripple={ripple} />
        <span className="min-w-0">
          <span className="line-clamp-2 text-[15px] leading-snug font-semibold text-ink">{task.request.question}</span>
          <span className="mt-0.5 block text-[12.5px] text-muted">{meta}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className={cn('rounded-full px-2.5 py-0.5 text-[11.5px] font-bold whitespace-nowrap', tag.cls)}>{tag.text}</span>
          <ChevronRight aria-hidden className="size-4 text-stone transition-transform group-hover:translate-x-0.5" />
        </span>
      </button>
    </li>
  )
}

export type TrackStep = { label: string; detail?: string; state: 'done' | 'now' | 'later' }

export function Track({ steps }: { steps: TrackStep[] }) {
  return (
    <ol className="rounded-card border border-line bg-surface p-4">
      {steps.map((step, i) => (
        <li key={step.label} className="relative grid grid-cols-[24px_1fr] gap-3 pb-4 last:pb-0">
          {i < steps.length - 1 && <span aria-hidden className="absolute top-6 bottom-0 left-[11px] w-0.5 bg-line" />}
          <span
            className={cn(
              'relative grid size-6 place-items-center rounded-full border-2',
              step.state === 'done' && 'border-leaf bg-leaf text-white',
              step.state === 'now' && 'border-sun bg-sun',
              step.state === 'later' && 'border-line bg-surface',
            )}
          >
            {step.state === 'done' && <Check aria-hidden className="size-3.5" strokeWidth={3.2} />}
            {step.state === 'now' && <span aria-hidden className="size-2 animate-breathe rounded-full bg-ink" />}
          </span>
          <span className={cn('pt-0.5 text-[14px] leading-snug', step.state === 'later' ? 'text-muted' : 'font-semibold text-ink')}>
            {step.label}
            {step.detail && <span className="block text-[12.5px] font-normal text-muted">{step.detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function WhoCard({ askedBy, initials, line }: { askedBy: string; initials: string; line: string }) {
  return (
    <div className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sky-soft font-display text-[16px] font-extrabold text-sky">
        {initials || <Logo size={22} />}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-semibold">{askedBy}</span>
        <span className="block text-[13px] leading-snug text-muted">{line}</span>
      </span>
    </div>
  )
}

export function PrivacyNote({ firstName }: { firstName: string }) {
  return (
    <p className="flex items-start gap-2 text-[12.5px] leading-snug text-muted">
      <Lock aria-hidden className="mt-px size-3.5 shrink-0" strokeWidth={2.4} />
      <span>
        Only {firstName} sees what you send. This link works only for your home, and needs no account.
      </span>
    </p>
  )
}

/** The sticky primary action: thumb reach on phones, a floating bar in the column on desktop. */
export function ActionBar({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 mt-auto bg-[linear-gradient(180deg,transparent,var(--color-bg)_28%)] px-5 pt-6 pb-[max(16px,env(safe-area-inset-bottom))]">
      {hint}
      <div className="grid gap-2">{children}</div>
    </div>
  )
}

export const BIG = 'min-h-14 w-full rounded-card text-[16px]'

export function SentValue({ task }: { task: Task }) {
  if (!task.sent) return null
  const { answer } = task.sent
  if (answer.kind === 'photo') {
    return (
      <figure className="relative overflow-hidden rounded-tile border border-line bg-sand">
        {answer.url ? (
          <img src={answer.url} alt="The photo you sent" className="aspect-[4/3] w-full object-cover" />
        ) : (
          <div className="aspect-[4/3] w-full" />
        )}
        <figcaption className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-surface/95 px-3 py-1 text-[12.5px] font-semibold text-ink">
          <Check aria-hidden className="size-3.5 text-leaf" strokeWidth={3} />
          Sent · {timeLabel(task.sent.at)}
        </figcaption>
      </figure>
    )
  }
  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="text-[12px] font-semibold text-muted">Your answer</p>
      <p className={cn('mt-1 font-display text-[24px] leading-tight font-extrabold tabular', answer.kind === 'unknown' && 'text-[18px] text-muted')}>
        {sentSummary(task.request, answer)}
      </p>
    </div>
  )
}

export function HomeSkeleton() {
  return (
    <Column>
      <div role="status" aria-label="Loading your invitation" className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 px-5 pt-4 pb-2">
          <Logo size={34} />
          <div className="grid gap-1.5">
            <span className="skeleton h-4 w-32" />
            <span className="skeleton h-3 w-24" />
          </div>
        </div>
        <div className="grid gap-4 px-5 pt-4">
          <span className="skeleton h-8 w-4/5" />
          <span className="skeleton h-8 w-3/5" />
          <span className="skeleton h-[68px] w-full" />
          <span className="skeleton h-[232px] w-full rounded-tile" />
          <span className="skeleton h-[76px] w-full" />
          <span className="skeleton h-[76px] w-full" />
        </div>
      </div>
    </Column>
  )
}

const PROBLEM = {
  expired: {
    Icon: Clock,
    title: 'This link has expired',
    body: 'For your privacy, links only work for a few days. Reply to the text message from your installer and they will send you a fresh one.',
  },
  invalid: {
    Icon: Unlink,
    title: 'This link doesn’t work',
    body: 'It may be incomplete or replaced by a newer one. Open the latest text message from your installer, or reply to it and ask for a new link.',
  },
  offline: {
    Icon: WifiOff,
    title: 'We couldn’t load your page',
    body: 'Your connection may have dropped. Nothing is lost: try again in a moment. If it keeps happening, reply to the text message from your installer.',
  },
} as const

export function LinkProblem({ kind, onRetry }: { kind: keyof typeof PROBLEM; onRetry?: () => void }) {
  const { Icon, title, body } = PROBLEM[kind]
  return (
    <Column>
      <Header siteName="ReonSight" sub="Invitation link" />
      <main className="flex flex-1 flex-col justify-center px-5 pb-[18vh]">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
          <span className="grid size-16 place-items-center rounded-[20px] border border-line bg-surface text-ink">
            <Icon aria-hidden className="size-7" strokeWidth={2} />
          </span>
          <h1 className="mt-6 font-display text-[30px] leading-[1.05] font-extrabold">{title}</h1>
          <p className="mt-3 text-[15.5px] leading-relaxed text-muted">{body}</p>
          {kind === 'offline' && onRetry && (
            <Button variant="sun" size="lg" className={cn(BIG, 'mt-7')} onClick={onRetry}>
              <RefreshCw aria-hidden className="size-5" />
              Try again
            </Button>
          )}
          <p className="mt-8 flex items-start gap-2 text-[12.5px] text-muted">
            <Lock aria-hidden className="mt-px size-3.5 shrink-0" strokeWidth={2.4} />
            Links from your installer belong to one home and never ask for a password.
          </p>
        </motion.div>
      </main>
    </Column>
  )
}
