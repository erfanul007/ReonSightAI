import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import { Enter, messageIn } from '@/lib/motion'
import { cn } from '@/lib/utils'
import type { MessageCard, ThreadMessage } from './messages'
import { X1_COPY } from './templates'

/**
 * The assistant panel (J3): ink, 26 px radius. Cards go through `renderCard` so Q3, F1 and C3 plug in their own
 * components; a null/undefined return falls back to the defaults for retry, summary and uploads.
 */
export function ThreadPanel({
  messages,
  renderCard,
  onRetry,
  onOpenReport,
  footer,
  status,
  working,
  className,
}: {
  messages: ThreadMessage[]
  renderCard?: (card: MessageCard, message: ThreadMessage) => ReactNode
  onRetry?: () => void
  onOpenReport?: () => void
  footer?: ReactNode // the Composer
  status?: ReactNode // short phase text right of the title, e.g. "sorting files"
  working?: string | null // what the assistant is doing right now; shown as the last line with a running clock
  className?: string
}) {
  const end = useRef<HTMLLIElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' }) // braces: Chromium returns a Promise, which React would call as cleanup
  }, [messages.length, working])

  function defaultCard(card: MessageCard) {
    if (card.kind === 'retry')
      return onRetry && <Button variant="sun" className="justify-self-start" onClick={onRetry}>{X1_COPY.retry}</Button>
    if (card.kind === 'summary')
      return onOpenReport && <Button variant="sun" className="justify-self-start" onClick={onOpenReport}>Open the report</Button>
    if (card.kind === 'uploads')
      return (
        <ul className="flex flex-wrap gap-1.5" aria-label="Added evidence">
          {card.evidenceIds.map((id) => (
            <li key={id} className="rounded-[7px] bg-ink-2 px-1.5 py-px font-mono text-[11px] font-semibold text-sage">{id}</li>
          ))}
        </ul>
      )
    return null
  }

  return (
    <section
      aria-label="Assistant"
      className={cn('flex min-h-0 flex-col gap-3 rounded-panel bg-ink p-5 text-sm text-on-ink', className)}
    >
      {/* `.as .hd`: 30 px sun badge, Bricolage 700 18, status text in sage on the right. */}
      <header className="flex min-h-[30px] items-center gap-2.5 font-display text-lg leading-none font-bold tracking-normal text-on-ink">
        <span aria-hidden data-bot-home className="grid size-[30px] shrink-0 place-items-center rounded-[10px] bg-sun text-[15px] text-ink">☀</span>
        Assistant
        {status && <small className="ml-auto font-sans text-xs font-medium text-sage">{status}</small>}
      </header>
      <ol role="log" aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pt-3 [mask-image:linear-gradient(to_bottom,transparent,black_14px)]">
        {messages.map((m) => (
          <Enter
            as="li"
            preset={messageIn}
            live={m.live}
            key={m.id}
            data-live={m.live || undefined}
            data-card={m.card?.kind}
            className={cn(
              'grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 leading-normal',
              m.from === 'user' ? 'max-w-[85%] self-end rounded-[16px_16px_4px_16px] bg-ink-2 px-[13px] py-[9px]' : 'self-stretch',
            )}
          >
            {m.card?.kind !== 'copilot' && <p>{m.text}</p> /* the brief carries the copilot's answer itself */}
            {m.card && (renderCard?.(m.card, m) ?? defaultCard(m.card))}
          </Enter>
        ))}
        {working && <Working key="working" text={working} />}
        <li ref={end} aria-hidden />
      </ol>
      {footer}
    </section>
  )
}

/** The waiting line (D47): three dots, what is happening, and how long it has been. Mounted only while waiting. */
function Working({ text }: { text: string }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const began = Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - began) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <li role="status" className="grid min-w-0 grid-cols-[minmax(0,1fr)] self-stretch leading-normal">
      <p className="flex items-center gap-2.5">
        <span aria-hidden className="thinking-dots"><i /><i /><i /></span>
        <span className="min-w-0 opacity-85">{text}</span>
        {seconds >= 3 && <span className="tabular ml-auto shrink-0 text-xs opacity-60">{seconds} s</span>}
      </p>
    </li>
  )
}
