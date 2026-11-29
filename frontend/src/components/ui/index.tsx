// Daylight Energy primitives (ui-ux/design-system/reonsight.html). Features compose these; no ad-hoc buttons or chips.
// Sizes, radii and weights are the board CSS values; the comment on each names the board class it copies.
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import { Link } from 'react-router'
import { ChevronDown, CircleCheck, CircleDashed, CircleHelp, GitCompare, UserRoundSearch, type LucideIcon } from 'lucide-react'
import type { AnswerStatus, EvidenceRef } from '@/api/types'
import { cn, confidenceLabel, formatTime } from '@/lib/utils'

type ButtonVariant = 'sun' | 'secondary' | 'ghost' | 'link' | 'ink'

// Disabled is the board's `.btn.off`: dashed outline, no fill, 45 % opacity. `current` keeps it visible on the ink panel.
const OFF = 'disabled:border-dashed disabled:border-current disabled:bg-transparent disabled:text-inherit disabled:opacity-45'

const BUTTON: Record<ButtonVariant, string> = {
  sun: cn('border-sun bg-sun text-ink enabled:hover:brightness-95', OFF),
  ink: cn('border-ink bg-ink text-white enabled:hover:border-deep enabled:hover:bg-deep', OFF),
  // `.btn.ghost`: white with the 2 px ink outline. `secondary` is the same button (older name).
  secondary: cn('border-ink bg-surface text-ink enabled:hover:bg-sand', OFF),
  ghost: cn('border-ink bg-surface text-ink enabled:hover:bg-sand', OFF),
  // `.btn.link`: muted, underlined, no box.
  link: 'border-0 bg-transparent px-1 font-semibold text-muted underline underline-offset-4 enabled:hover:text-ink disabled:opacity-45',
}

/** `.btn`: 14 px radius, 11×16 padding, Inter 700 14, 2 px border. One `sun` primary per view. Targets are ≥ 44 px. */
export function Button({
  variant = 'secondary',
  className,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type={type}
      data-variant={variant}
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-control border-2 px-4 py-2 text-sm leading-tight font-bold transition disabled:cursor-not-allowed',
        BUTTON[variant],
        className,
      )}
      {...props}
    />
  )
}

/** Square 44 px icon button. `tone="ink"` sits on the assistant panel. Lucide icon at 20 px, stroke 2. */
export function IconButton({
  label,
  icon: Icon,
  tone = 'light',
  className,
  type = 'button',
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { label: string; icon: LucideIcon; tone?: 'light' | 'ink' | 'sun' }) {
  return (
    <button
      type={type}
      aria-label={label}
      className={cn(
        'grid size-11 shrink-0 place-items-center rounded-control transition disabled:cursor-not-allowed disabled:opacity-45',
        tone === 'light' && 'text-muted enabled:hover:bg-sand enabled:hover:text-ink',
        tone === 'ink' && 'text-sage enabled:hover:bg-ink-2 enabled:hover:text-white',
        tone === 'sun' && 'bg-sun text-ink enabled:hover:brightness-95',
        className,
      )}
      {...props}
    >
      <Icon aria-hidden className="size-5" strokeWidth={2} />
    </button>
  )
}

/** `.pill`: white, line border, 13 px 600, 7×14 padding, 8 px dot. E.g. "1 blocker", "Live visit". */
export function Pill({ dot, className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { dot?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-[7px] text-[13px] leading-[1.4] font-semibold',
        className,
      )}
      {...props}
    >
      {dot && <i aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: dot }} />}
      {children}
    </span>
  )
}

export type ChipStatus = AnswerStatus | 'pending'

const STATUS: Record<ChipStatus, { icon: LucideIcon; label: string; tone: string }> = {
  filled: { icon: CircleCheck, label: 'Filled', tone: 'bg-mint text-leaf' },
  missing: { icon: CircleDashed, label: 'Missing', tone: 'bg-sun-soft text-sun-text' },
  conflict: { icon: GitCompare, label: 'Conflict', tone: 'bg-coral-soft text-coral-text' },
  needs_human: { icon: UserRoundSearch, label: 'Needs review', tone: 'bg-sun-soft text-sun-text' },
  pending: { icon: CircleHelp, label: 'Pending', tone: 'bg-sand text-muted' },
}

/** `.st`: checklist status, icon + text, never colour alone (UI_UX §2). 700 11.5 px, 3×10 padding. */
export function StatusChip({ status, className }: { status: ChipStatus; className?: string }) {
  const { icon: Icon, label, tone } = STATUS[status]
  return (
    <span
      data-status={status}
      className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[11.5px] leading-[1.4] font-bold whitespace-nowrap', tone, className)}
    >
      <Icon aria-hidden className="size-3" strokeWidth={2.75} />
      {label}
    </span>
  )
}

const SOURCE_VERB: Record<EvidenceRef['sourceKind'], string> = {
  seen: 'Seen',
  said: 'Said',
  inferred: 'Inferred',
  external: 'External',
  confirmed: 'Confirmed',
}

/** Business-language label for a citation: "Seen in photo-23", "Said at 10:53". */
export function citeLabel(ref: EvidenceRef): string {
  const verb = SOURCE_VERB[ref.sourceKind]
  if (ref.segmentIndex !== undefined || ref.sourceKind === 'said')
    return ref.tSeconds !== undefined ? `${verb} at ${formatTime(ref.tSeconds)}` : `${verb} in ${ref.evidenceId}`
  if (ref.tSeconds !== undefined) return `${verb} in ${ref.evidenceId} at ${formatTime(ref.tSeconds)}`
  return `${verb} in ${ref.evidenceId}`
}

/** `cite`: JetBrains Mono 600 11 px, ink on solid sun, 7 px radius; clickable when `onOpen` is given. External is violet. */
export function Cite({ evidence, onOpen, children }: { evidence: EvidenceRef; onOpen?: (ref: EvidenceRef) => void; children?: ReactNode }) {
  const tone = evidence.sourceKind === 'external' ? 'bg-external-soft text-external' : 'bg-sun text-ink'
  const cls = cn('inline-flex items-center rounded-[7px] px-1.5 py-px align-baseline font-mono text-[11px] leading-[1.45] font-semibold not-italic', tone)
  const label = children ?? citeLabel(evidence)
  return onOpen ? (
    <button type="button" className={cn(cls, 'hover:brightness-95')} onClick={() => onOpen(evidence)}>
      {label}
    </button>
  ) : (
    <span className={cls}>{label}</span>
  )
}

const CONFIDENCE_TONE = { High: 'bg-mint text-leaf', Medium: 'bg-sun-soft text-sun-text', Low: 'bg-coral-soft text-coral-text' }

/** `.conf` (D16): label on rows, number on demand (`showNumber` in trails and export). 700 11 px tinted chip. */
export function ConfidenceLabel({ value, showNumber = false }: { value: number; showNumber?: boolean }) {
  const label = confidenceLabel(value)
  return (
    <span className={cn('inline-block rounded-full px-2 py-0.5 text-[11px] leading-[1.4] font-bold whitespace-nowrap', CONFIDENCE_TONE[label])}>
      {label} confidence{showNumber && <span className="tabular"> · {Math.round(value * 100)}%</span>}
    </span>
  )
}

/** `.tile`: surface, 22 px radius, 18×20 padding, border for elevation. `current` adds the ink sticker shadow. */
export function Tile({ current, className, ...props }: HTMLAttributes<HTMLDivElement> & { current?: boolean }) {
  return (
    <div
      className={cn('rounded-tile border border-line bg-surface px-5 py-[18px]', current && 'border-ink shadow-sticker', className)}
      {...props}
    />
  )
}

const EYEBROW_TONE = { muted: 'text-muted', coral: 'text-coral', sun: 'text-sun', sage: 'text-sage' }

/** Small label above a block: `.brief > b` (700 11 px, uppercase, .04em) or, with `caps={false}`, the tile `h3` (600 12 px). */
export function Eyebrow({
  as: Tag = 'span',
  tone = 'muted',
  caps = true,
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { as?: 'span' | 'p' | 'h2' | 'h3' | 'h4' | 'div'; tone?: keyof typeof EYEBROW_TONE; caps?: boolean }) {
  return (
    <Tag
      className={cn(
        'block',
        caps ? 'text-[11px] font-bold tracking-[.04em] uppercase' : 'text-xs font-semibold',
        EYEBROW_TONE[tone],
        className,
      )}
      {...props}
    />
  )
}

/** Small rounded chip for kinds and suggestions ("Photos · Clips"). `tone="ink"` sits on the assistant panel. */
export function Tag({ tone = 'light', className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: 'light' | 'ink' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-1 text-xs leading-[1.3] font-semibold whitespace-nowrap',
        tone === 'ink' ? 'bg-white/10 text-on-ink' : 'border border-line bg-surface text-ink',
        className,
      )}
      {...props}
    />
  )
}

/** Mono key or tool chip (`.act small`): JetBrains Mono 600 10.5 px. */
export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <kbd className={cn('rounded-md border border-line bg-sand px-1.5 py-px font-mono text-[10.5px] font-semibold text-muted', className)} {...props} />
}

// `.field` / `.num`: 2 px ink outline, 14 px radius, Inter 600 15. Pass `border-line` for the quieter follow-up field.
const INPUT =
  'w-full rounded-control border-2 border-ink bg-surface px-3 text-[15px] font-semibold text-ink placeholder:font-medium placeholder:text-muted disabled:cursor-not-allowed disabled:border-dashed disabled:opacity-60'

/** Text input styled as the board field. Same props as `<input>`. */
export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(INPUT, 'min-h-11 py-2', className)} {...props} />
}

/** Multi-line board field. Same props as `<textarea>`. */
export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(INPUT, 'min-h-11 resize-y py-2.5 leading-normal', className)} {...props} />
}

/** Native select (keeps keyboard and screen-reader behaviour) drawn as the board field, with a Lucide chevron. */
export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={cn('relative inline-grid', className)}>
      <select className={cn(INPUT, 'min-h-11 cursor-pointer appearance-none py-2 pr-10')} {...props}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink" strokeWidth={2.5} />
    </span>
  )
}

/** Label + control + hint/error. Wraps the control in a `<label>`, so the control gets the label as its name. */
export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <label className={cn('grid gap-1.5', className)}>
      <span className="text-xs font-semibold text-muted">{label}</span>
      {children}
      {hint && !error && <span className="text-xs text-muted">{hint}</span>}
      {error && <span role="alert" className="text-xs font-semibold text-coral-text">{error}</span>}
    </label>
  )
}

/** ReonSight AI mark: a sun rising under a house roof (energy at home) with a spark (the AI that reads the visit).
 *  Same drawing as `public/favicon.svg` and `ui-ux/brand/`. Decorative: the wordmark or a link label names it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn('size-[38px] shrink-0', className)}>
      <rect width="40" height="40" rx="11" fill="var(--color-ink)" />
      <path d="M9 31.5h22" stroke="var(--color-sage)" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M11.5 31.5a8.5 8.5 0 0 1 17 0z" fill="var(--color-sun)" />
      <path d="M7.5 21.5 20 11l12.5 10.5" fill="none" stroke="var(--color-bg)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M31 4.5q.7 3.6 4.3 4.3-3.6.7-4.3 4.3-.7-3.6-4.3-4.3 3.6-.7 4.3-4.3z" fill="var(--color-sun)" />
    </svg>
  )
}

/** Mark + "ReonSight" wordmark + the "AI" tag. `tone="light"` on ink backgrounds. */
export function Logo({ className, markClassName, tone = 'dark' }: { className?: string; markClassName?: string; tone?: 'dark' | 'light' }) {
  return (
    <span className={cn('flex items-center gap-3', className)}>
      <LogoMark className={markClassName} />
      <span className={cn('font-display text-xl leading-none tracking-[-0.03em]', tone === 'light' ? 'text-bg' : 'text-ink')}>ReonSight</span>
      <span className="-ml-1 rounded-[6px] bg-sun px-1.5 py-0.5 text-[11px] leading-none font-extrabold tracking-[0.04em] text-ink">AI</span>
    </span>
  )
}

/** Desktop app bar (every board frame's `.nav`): logo mark + wordmark left, the signed-in user chip right. */
export function AppBar({
  user = { initials: 'CC', name: 'Clara Consultant' },
  userSlot,
  children,
  className,
}: {
  user?: { initials: string; name: string }
  userSlot?: ReactNode // replaces the plain user chip, e.g. with the profile menu
  children?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('flex h-11 items-center gap-3.5', className)}>
      <Link to="/" aria-label="ReonSight AI home" className="rounded-control">
        <Logo />
      </Link>
      {children}
      {userSlot ?? (
        <span className="ml-auto flex items-center gap-2.5 rounded-full border border-line bg-surface py-[5px] pr-3 pl-[5px] text-[13px] font-semibold">
          <span aria-hidden className="grid size-7 place-items-center rounded-full bg-sky-soft font-display text-[11px] text-sky">{user.initials}</span>
          {user.name}
        </span>
      )}
    </header>
  )
}
