import { FileText, Play, StickyNote } from 'lucide-react'
import type { Evidence } from '@/api/types'
import { cn, formatTime } from '@/lib/utils'

/** One thumbnail for any evidence kind; used by tray, checklist slots, inspector and review cards. */
export function EvidenceThumb({
  evidence,
  size = 'md',
  onClick,
  className,
}: {
  evidence: Evidence
  size?: 'sm' | 'md' | 'lg'
  onClick?: () => void
  className?: string
}) {
  const dims = { sm: 'size-12', md: 'size-20', lg: 'h-32 w-48' }[size]
  const img = evidence.thumbUrl ?? evidence.keyframes?.[0]?.url
  return (
    <button
      type="button"
      onClick={onClick}
      title={evidence.label}
      className={cn(
        'relative shrink-0 overflow-hidden rounded-lg border border-border bg-surface text-muted-foreground',
        dims,
        className,
      )}
    >
      {img ? (
        <img src={img} alt={evidence.label} className="size-full object-cover" loading="lazy" />
      ) : evidence.kind === 'transcript' ? (
        <FileText className="m-auto size-6" aria-hidden />
      ) : (
        <StickyNote className="m-auto size-6" aria-hidden />
      )}
      {evidence.kind === 'video' && (
        <span className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded bg-black/70 px-1 text-[10px] text-white tabular">
          <Play className="size-2.5" aria-hidden />
          {formatTime(evidence.durationSeconds ?? 0)}
        </span>
      )}
      <span className="sr-only">{evidence.id}</span>
    </button>
  )
}
