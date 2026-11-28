import { FileText, Play, StickyNote } from 'lucide-react'
import { SourceKindLabel } from '@/components/SourceKindLabel'
import type { Evidence, EvidenceRef } from '@/api/types'
import { useWorkspaceState } from '@/lib/selection'
import { cn, formatTime } from '@/lib/utils'

/** Clickable citation chip/row that opens the cited evidence at its exact locator. */
export function EvidenceRefButton({
  evidenceRef,
  evidenceList,
  compact = false,
}: {
  evidenceRef: EvidenceRef
  evidenceList: Evidence[]
  compact?: boolean
}) {
  const { select } = useWorkspaceState()
  const ev = evidenceList.find((item) => item.id === evidenceRef.evidenceId)

  const openCitation = () => {
    select({
      kind: 'evidence',
      id: evidenceRef.evidenceId,
      t: evidenceRef.tSeconds,
      seg: evidenceRef.segmentIndex,
    })
  }

  const thumbUrl =
    ev?.thumbUrl ??
    ev?.url ??
    (evidenceRef.tSeconds != null && ev?.keyframes?.length
      ? ev.keyframes.reduce((best, kf) =>
          Math.abs(kf.tSeconds - evidenceRef.tSeconds!) < Math.abs(best.tSeconds - evidenceRef.tSeconds!) ? kf : best,
        ).url
      : ev?.keyframes?.[0]?.url)

  const citedSeg =
    evidenceRef.segmentIndex != null && ev?.segments ? ev.segments[evidenceRef.segmentIndex] : undefined

  const locatorText =
    evidenceRef.tSeconds != null
      ? `Seen in video at ${formatTime(evidenceRef.tSeconds)}`
      : citedSeg
        ? `Transcript at ${formatTime(citedSeg.timeSeconds)}`
        : evidenceRef.segmentIndex != null
          ? `Transcript segment #${evidenceRef.segmentIndex + 1}`
          : null

  return (
    <button
      type="button"
      onClick={openCitation}
      className={cn(
        'group flex w-full items-start gap-2.5 rounded-[var(--radius-input)] border border-border bg-background/60 p-2 text-left transition-colors duration-150 hover:border-primary/40 hover:bg-background',
        compact && 'p-1.5',
      )}
    >
      <div className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface text-muted-foreground">
        {thumbUrl ? (
          <img src={thumbUrl} alt={ev?.label ?? evidenceRef.evidenceId} className="size-full object-cover" />
        ) : ev?.kind === 'transcript' ? (
          <FileText className="size-4" aria-hidden />
        ) : (
          <StickyNote className="size-4" aria-hidden />
        )}
        {ev?.kind === 'video' && (
          <span className="absolute right-0.5 bottom-0.5 rounded bg-black/75 p-0.5 text-white">
            <Play className="size-2.5" aria-hidden />
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="truncate text-xs font-medium text-foreground group-hover:text-primary">
            {ev?.label ?? evidenceRef.evidenceId}
          </span>
          <SourceKindLabel kind={evidenceRef.sourceKind} />
        </div>

        {locatorText && <p className="mt-0.5 text-[11px] font-medium text-primary tabular">{locatorText}</p>}

        {ev?.contributor === 'homeowner' && (
          <p className="mt-0.5 text-[11px] font-medium text-warning">Source: homeowner statement</p>
        )}

        {(evidenceRef.quote ?? citedSeg?.text) && (
          <p className="mt-1 line-clamp-2 border-l-2 border-border pl-2 text-xs text-muted-foreground italic">
            “{evidenceRef.quote ?? citedSeg?.text}”
          </p>
        )}

        {evidenceRef.note && <p className="mt-0.5 text-xs text-muted-foreground">{evidenceRef.note}</p>}
      </div>
    </button>
  )
}
