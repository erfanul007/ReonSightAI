import { motion } from 'motion/react'
import { GitCompare, MessageSquareQuote, Camera, Play } from 'lucide-react'
import type { Evidence, EvidenceRef, Finding } from '@/api/types'
import { SourceKindLabel } from '@/components/SourceKindLabel'
import { useWorkspaceState } from '@/lib/selection'
import { formatTime } from '@/lib/utils'

type Props = {
  finding: Finding
  evidenceById: Map<string, Evidence>
  reasonLine: string
}

function getVisual(ref: EvidenceRef, evidence: Evidence) {
  if (evidence.kind === 'photo') return { url: evidence.url ?? evidence.thumbUrl }
  if (evidence.kind !== 'video') return null

  const cited = ref.tSeconds
  const frames = evidence.keyframes ?? []
  let still = frames[0]
  if (cited != null) {
    for (const frame of frames) {
      if (Math.abs(frame.tSeconds - cited) < Math.abs(still.tSeconds - cited)) still = frame
    }
  }
  const caption = still
    ? still.tSeconds === cited
      ? `Seen in video at ${formatTime(still.tSeconds)}`
      : `Still at ${formatTime(still.tSeconds)}${cited == null ? '' : ` · cited ${formatTime(cited)}`}`
    : cited == null ? 'Video preview' : `Video preview · cited ${formatTime(cited)}`
  return { url: still?.url ?? evidence.thumbUrl, caption }
}

export function ConflictSpotlight({ finding, evidenceById, reasonLine }: Props) {
  const { select } = useWorkspaceState()

  const visualRef = finding.evidence.find((r) => {
    const ev = evidenceById.get(r.evidenceId)
    return ev?.kind === 'photo' || ev?.kind === 'video'
  })
  const quoteRef = finding.evidence.find((r) => {
    const ev = evidenceById.get(r.evidenceId)
    return ev?.kind === 'transcript' || r.quote
  })

  // Fallback if a conflict does not have a clean visual + quote pair
  const leftRef = visualRef ?? finding.evidence[0]
  const rightRef = quoteRef && quoteRef !== leftRef ? quoteRef : finding.evidence[1]

  const leftEv = leftRef ? evidenceById.get(leftRef.evidenceId) : undefined
  const rightEv = rightRef ? evidenceById.get(rightRef.evidenceId) : undefined
  const visual = leftRef && leftEv ? getVisual(leftRef, leftEv) : null

  const segment =
    rightRef && rightEv?.segments && rightRef.segmentIndex != null
      ? rightEv.segments[rightRef.segmentIndex]
      : undefined
  const quoteText = rightRef?.quote ?? segment?.text ?? rightEv?.text

  return (
    <div className="relative mt-3 overflow-hidden rounded-xl border border-danger/30 bg-background p-3">
      {/* One amber/red pulse on open, no continuous flashing (UI_UX §5.4) */}
      <motion.div
        initial={{ opacity: 0.75 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.9 }}
        className="pointer-events-none absolute inset-0 rounded-xl ring-2 ring-danger/60"
        aria-hidden
      />

      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-danger">
        <GitCompare className="size-3.5" aria-hidden />
        <span>Conflict spotlight</span>
      </div>

      <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] md:items-stretch">
        {/* Left side: Photo or video keyframe */}
        <div className="flex flex-col justify-between rounded-lg border border-border bg-surface p-2.5">
          {leftRef && leftEv ? (
            <>
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  {leftEv.kind === 'video' ? (
                    <Play className="size-3.5 text-muted-foreground" aria-hidden />
                  ) : (
                    <Camera className="size-3.5 text-muted-foreground" aria-hidden />
                  )}
                  {leftEv.label}
                </span>
                <SourceKindLabel kind={leftRef.sourceKind} />
              </div>

              {visual?.url ? (
                <button
                  type="button"
                  onClick={() => select({ kind: 'evidence', id: leftEv.id, t: leftRef.tSeconds })}
                  className="group relative overflow-hidden rounded-md border border-border bg-background text-left"
                >
                  <img
                    src={visual.url}
                    alt={leftEv.label}
                    className="h-36 w-full object-cover transition-transform group-hover:scale-[1.01]"
                  />
                  {visual.caption && (
                    <span className="tabular absolute bottom-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-white">
                      {visual.caption}
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => select({ kind: 'evidence', id: leftEv.id, t: leftRef.tSeconds })}
                  className="rounded-md border border-border bg-background p-3 text-left text-xs text-muted-foreground hover:text-foreground"
                >
                  {leftRef.note ?? leftEv.text ?? leftEv.label}
                </button>
              )}

              {leftRef.note && (
                <p className="mt-2 text-xs text-muted-foreground">{leftRef.note}</p>
              )}
            </>
          ) : (
            <p className="text-xs italic text-muted-foreground">No visual source linked</p>
          )}
        </div>

        {/* Center: one-line reason between */}
        <div className="flex items-center justify-center px-1 py-1 md:max-w-[190px] md:flex-col md:text-center">
          <div className="rounded-full border border-danger/30 bg-danger/10 p-1.5 text-danger">
            <GitCompare className="size-4" aria-hidden />
          </div>
          <p className="ml-2 text-xs font-medium text-foreground md:mt-2 md:ml-0">{reasonLine}</p>
        </div>

        {/* Right side: Exact attributed quote */}
        <div className="flex flex-col justify-between rounded-lg border border-border bg-surface p-2.5">
          {rightRef && rightEv ? (
            <>
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <MessageSquareQuote className="size-3.5 text-muted-foreground" aria-hidden />
                  {segment
                    ? `${segment.speaker} (${segment.role}, inferred)`
                    : rightEv.label}
                </span>
                <SourceKindLabel kind={rightRef.sourceKind} />
              </div>

              <button
                type="button"
                onClick={() =>
                  select({
                    kind: 'evidence',
                    id: rightEv.id,
                    seg: rightRef.segmentIndex,
                  })
                }
                className="flex-1 rounded-md border border-border/80 bg-background p-3 text-left hover:border-primary/40"
              >
                <blockquote className="text-xs leading-relaxed text-foreground">
                  “{quoteText ?? 'Transcript segment'}”
                </blockquote>
              </button>

              <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground tabular">
                <span>
                  {segment ? `Time ${formatTime(segment.timeSeconds)}` : rightEv.kind}
                </span>
                <span className="font-medium text-primary">Open transcript →</span>
              </div>
            </>
          ) : (
            <p className="text-xs italic text-muted-foreground">No conflicting quote linked</p>
          )}
        </div>
      </div>
    </div>
  )
}
