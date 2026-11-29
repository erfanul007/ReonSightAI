import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowRight, RotateCcw, MessageSquareText, FileText, Play, Sparkles, X } from 'lucide-react'
import type { SiteSnapshot } from '@/api/types'
import { Button, Cite } from '@/components/ui'
import { cn } from '@/lib/utils'
import { citeLabel, firstImageRef, needsYou, refImage } from '@/lib/domain'
import type { Card, Message, Rich } from './templates'
import { Composer } from './Composer'

export type CardHandlers = {
  onNeed?: (needId: string) => void
  onRetry?: () => void
  onSms?: () => void
  onStart?: () => void
  onReport?: () => void
  onCite?: (evidenceId: string) => void
  busy?: boolean
}

export function RichText({ text, onCite }: { text: Rich; onCite?: (id: string) => void }) {
  return (
    <>
      {text.map((part, i) =>
        typeof part === 'string' ? (
          <span key={i}>{part}</span>
        ) : (
          <Cite key={i} onClick={part.evidenceId && onCite ? () => onCite(part.evidenceId!) : undefined}>
            {part.cite}
          </Cite>
        ),
      )}
    </>
  )
}

const TONE_TEXT = { coral: 'text-coral', sun: 'text-sun', leaf: 'text-leaf-glow', sky: 'text-sky-glow' } as const

function MessageCard({ card, snapshot, h }: { card: Card; snapshot: SiteSnapshot; h: CardHandlers }) {
  if (card.kind === 'need') {
    const need = needsYou(snapshot).find((n) => n.id === card.needId)
    if (!need) return null
    const refs = need.kind === 'finding' ? need.finding.evidence : []
    const ref = firstImageRef(snapshot, refs)
    const img = ref && refImage(snapshot, ref)
    const quote = refs.find((r) => r.quote)
    return (
      <div className="mt-3 rounded-card bg-bg p-3.5 text-ink">
        {need.kind === 'finding' && (
          <div className="flex gap-3">
            {img && <img src={img} alt="" className="size-14 shrink-0 rounded-[10px] object-cover" />}
            <p className="text-[13px] leading-snug text-muted">
              {need.finding.whyItMatters}{' '}
              {ref && <Cite>{citeLabel(snapshot, ref)}</Cite>}{' '}
              {quote && <Cite>{citeLabel(snapshot, quote)}</Cite>}
            </p>
          </div>
        )}
        <Button variant="sun" size="sm" className="mt-3 w-full" onClick={() => h.onNeed?.(card.needId)}>
          Decide now <ArrowRight className="size-4" aria-hidden />
        </Button>
      </div>
    )
  }
  const action: Record<Exclude<Card['kind'], 'need'>, { label: string; icon: ReactNode; on?: () => void }> = {
    retry: { label: 'Try again', icon: <RotateCcw className="size-4" aria-hidden />, on: h.onRetry },
    sms: { label: 'Draft the text', icon: <MessageSquareText className="size-4" aria-hidden />, on: h.onSms },
    start: { label: 'Start the analysis', icon: <Play className="size-4" aria-hidden />, on: h.onStart },
    report: { label: 'Open the report', icon: <FileText className="size-4" aria-hidden />, on: h.onReport },
  }
  const a = action[card.kind]
  if (!a.on) return null
  return (
    <Button variant={card.kind === 'sms' ? 'onInk' : 'sun'} size="sm" className="mt-3" onClick={a.on} disabled={h.busy}>
      {a.icon}
      {a.label}
    </Button>
  )
}

export function MessageView({ m, snapshot, h }: { m: Message; snapshot: SiteSnapshot; h: CardHandlers }) {
  if (m.from === 'me')
    return (
      <div className="max-w-[85%] self-end rounded-[16px_16px_4px_16px] bg-ink-2 px-3.5 py-2.5 text-[14px] text-white">
        <RichText text={m.text} />
      </div>
    )
  return (
    <div className={cn('max-w-full text-[14px] leading-relaxed text-chat-text', m.card?.kind === 'need' && 'rounded-card bg-surface/[0.04] p-0')}>
      {m.eyebrow && (
        <p className={cn('mb-1 text-[11.5px] font-bold tracking-[0.01em]', m.tone ? TONE_TEXT[m.tone] : 'text-sage')}>{m.eyebrow}</p>
      )}
      <p className={cn(m.card?.kind === 'need' && 'font-display text-[18px] leading-tight font-extrabold text-white')}>
        <RichText text={m.text} onCite={h.onCite} />
      </p>
      {m.card && <MessageCard card={m.card} snapshot={snapshot} h={h} />}
    </div>
  )
}

/** The ink assistant panel: thread, live typing state and the composer. */
export function ChatPanel({
  snapshot,
  messages,
  handlers,
  status,
  thinking,
  onAsk,
  onFiles,
  className,
  extra,
  onClose,
}: {
  snapshot: SiteSnapshot
  messages: Message[]
  handlers: CardHandlers
  status: string
  thinking?: boolean
  onAsk?: (q: string) => void
  onFiles?: (files: File[]) => void
  className?: string
  extra?: ReactNode
  onClose?: () => void
}) {
  const reduce = useReducedMotion()
  const end = useRef<HTMLDivElement>(null)
  const ids = messages.map((m) => m.id).join('|')
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: reduce ? 'auto' : 'smooth' })
  }, [ids, extra, thinking, reduce])

  return (
    <aside
      aria-label="Assistant"
      className={cn('flex min-h-0 flex-col rounded-chat bg-ink p-4 text-white shadow-[0_24px_60px_-30px_rgb(16_36_28/60%)]', className)}
    >
      <header className="flex items-center justify-between px-1 pb-3">
        <span className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-[9px] bg-sun text-ink">
            <Sparkles className="size-4" strokeWidth={2.4} aria-hidden />
          </span>
          <span className="font-display text-[15px] font-extrabold">Assistant</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="text-[11.5px] font-semibold text-sage" aria-live="polite">{status}</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close the assistant"
              className="grid size-8 place-items-center rounded-full text-sage transition-colors hover:bg-ink-2 hover:text-white"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </span>
      </header>
      <div className="scroll-ink -mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-2" role="log" aria-live="polite">
        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div
              key={m.id}
              layout="position"
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className={cn('flex flex-col', m.from === 'me' && 'items-end')}
            >
              <MessageView m={m} snapshot={snapshot} h={handlers} />
            </motion.div>
          ))}
        </AnimatePresence>
        {extra}
        {thinking && <Thinking />}
        <div ref={end} />
      </div>
      {onAsk && <Composer onAsk={onAsk} onFiles={onFiles} placeholder={`Ask about ${snapshot.site.name.split('·').pop()?.trim()}…`} dark />}
    </aside>
  )
}

export function Thinking({ label = 'Looking at the evidence' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-[13px] text-sage" role="status">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-1.5 animate-pulse rounded-full bg-sun" style={{ animationDelay: `${i * 160}ms` }} />
        ))}
      </span>
      {label}…
    </div>
  )
}
