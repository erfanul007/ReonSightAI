import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/** Bento tile: elevation is a border; the "sticker" shadow marks only the current item. */
export function Tile({ className, current, ink, ...props }: HTMLAttributes<HTMLDivElement> & { current?: boolean; ink?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-tile border p-5',
        ink ? 'border-ink bg-ink text-white' : 'border-line bg-surface',
        current && 'border-2 border-ink shadow-sticker',
        className,
      )}
      {...props}
    />
  )
}

export function Eyebrow({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-[12px] font-semibold text-muted', className)} {...props} />
}

export function Logo({ className, size = 36 }: { className?: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className={cn('relative inline-grid shrink-0 place-items-center rounded-[11px] bg-ink', className)}
    >
      <span className="absolute size-[46%] rounded-full bg-sun shadow-[0_0_14px_2px_rgb(255_176_32/55%)]" />
      <span className="absolute size-[46%] rounded-full border-2 border-ink/0 ring-2 ring-sun/25 ring-offset-2 ring-offset-ink" />
    </span>
  )
}
