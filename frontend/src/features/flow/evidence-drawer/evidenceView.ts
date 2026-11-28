import type { Evidence, Keyframe, TranscriptSegment } from '@/api/types'
import { formatTime } from '@/lib/utils'

/** The extracted still closest to a cited second (or the first one when nothing is cited). */
export function nearestStill(evidence: Evidence, citedSeconds?: number): Keyframe | undefined {
  const frames = evidence.keyframes ?? []
  if (frames.length === 0) return undefined
  if (citedSeconds == null) return frames[0]
  return frames.reduce((best, frame) =>
    Math.abs(frame.tSeconds - citedSeconds) < Math.abs(best.tSeconds - citedSeconds) ? frame : best,
  )
}

/** A still is never passed off as the cited moment: show both times when they differ. */
export function stillCaption(stillSeconds: number, citedSeconds?: number): string {
  if (citedSeconds == null || Math.floor(citedSeconds) === Math.floor(stillSeconds)) {
    return `Still at ${formatTime(stillSeconds)}`
  }
  return `Still at ${formatTime(stillSeconds)} · cited at ${formatTime(citedSeconds)}`
}

/** Speaker and time; the role only when it is known, and then marked as inferred. */
export function speakerLine(segment: TranscriptSegment): string {
  const role = segment.role === 'unknown' ? '' : `${segment.role}, inferred`
  return [segment.speaker, role, formatTime(segment.timeSeconds)].filter(Boolean).join(' · ')
}

/** The segment a citation points at: `segmentIndex` is the segment's own `index`, with array position as fallback. */
export function findSegment(evidence: Evidence, segmentIndex?: number): { segment: TranscriptSegment; position: number } | undefined {
  const segments = evidence.segments
  if (!segments || segmentIndex == null) return undefined
  let position = segments.findIndex((segment) => segment.index === segmentIndex)
  if (position < 0 && segments[segmentIndex]) position = segmentIndex
  return position < 0 ? undefined : { segment: segments[position], position }
}
