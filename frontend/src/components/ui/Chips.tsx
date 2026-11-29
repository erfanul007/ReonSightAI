import type { ReactNode } from 'react'
import { CircleCheck, CircleDashed, CircleHelp, GitCompare, UserRoundSearch, type LucideIcon } from 'lucide-react'
import type { AnswerStatus } from '@/api/types'
import { cn, confidenceLabel } from '@/lib/utils'

export type ChipStatus = AnswerStatus | 'pending'

const STATUS: Record<ChipStatus, { cls: string; Icon: LucideIcon; label: string }> = {
  filled: { cls: 'bg-mint text-leaf', Icon: CircleCheck, label: 'Filled' },
  missing: { cls: 'bg-sun-soft text-sun-text', Icon: CircleDashed, label: 'Missing' },
  conflict: { cls: 'bg-coral-soft text-coral-text', Icon: GitCompare, label: 'Conflict' },
  needs_human: { cls: 'bg-sun-soft text-sun-text', Icon: UserRoundSearch, label: 'Needs review' },
  pending: { cls: 'bg-sand text-muted', Icon: CircleHelp, label: 'Pending' },
}

/** Status is always icon + text, never colour alone (UI_UX §2). */
export function StatusChip({ status, className }: { status: ChipStatus; className?: string }) {
  const { cls, Icon, label } = STATUS[status]
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-bold', cls, className)}>
      <Icon aria-hidden className="size-3.5" strokeWidth={2.4} />
      {label}
    </span>
  )
}

export type Tone = 'leaf' | 'sun' | 'coral' | 'sky' | 'external' | 'stone' | 'ink'

const TONES: Record<Tone, string> = {
  leaf: 'bg-mint text-leaf',
  sun: 'bg-sun-soft text-sun-text',
  coral: 'bg-coral-soft text-coral-text',
  sky: 'bg-sky-soft text-sky',
  external: 'bg-external-soft text-external',
  stone: 'bg-sand text-muted',
  ink: 'bg-ink text-white',
}

export function Tag({ tone = 'stone', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-bold', TONES[tone], className)}>
      {children}
    </span>
  )
}

const DOT: Record<Tone, string> = {
  leaf: 'bg-leaf', sun: 'bg-sun', coral: 'bg-coral', sky: 'bg-sky', external: 'bg-external', stone: 'bg-stone', ink: 'bg-ink',
}

/** The top pill: mirrors the state so a collapsed chat never hides a failure (UI_UX §4). */
export function Pill({ tone = 'stone', live, children, className }: { tone?: Tone; live?: boolean; children: ReactNode; className?: string }) {
  return (
    <span
      role="status"
      className={cn(
        'inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-ink',
        className,
      )}
    >
      <span className="relative inline-flex size-2">
        {live && <span className={cn('absolute inset-0 animate-ping rounded-full opacity-60 [animation-iteration-count:3]', DOT[tone])} />}
        <span className={cn('relative size-2 rounded-full', DOT[tone])} />
      </span>
      {children}
    </span>
  )
}

const CONF = { High: 'bg-mint text-leaf', Medium: 'bg-sun-soft text-sun-text', Low: 'bg-coral-soft text-coral-text' }

/** D16: the label on rows, the number on demand (title). */
export function ConfidenceLabel({ value, className }: { value: number; className?: string }) {
  const label = confidenceLabel(value)
  return (
    <span title={`Confidence ${value.toFixed(2)}`} className={cn('rounded-full px-2 py-0.5 text-[11px] font-bold', CONF[label], className)}>
      {label}
    </span>
  )
}

/** A citation chip: "photo 23", "10:53". Sun fill, ink mono text; web references are violet. */
export function Cite({ children, external, onClick, title }: { children: ReactNode; external?: boolean; onClick?: () => void; title?: string }) {
  const cls = cn(
    'inline-flex items-center rounded-[7px] px-1.5 py-px align-baseline font-mono text-[11px] font-semibold not-italic leading-[1.5]',
    external ? 'bg-external-soft text-external' : 'bg-sun text-ink',
    onClick && 'cursor-pointer transition-transform hover:-translate-y-px hover:shadow-sticker-sm',
  )
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} title={title}>{children}</button>
  ) : (
    <cite className={cls} title={title}>{children}</cite>
  )
}
