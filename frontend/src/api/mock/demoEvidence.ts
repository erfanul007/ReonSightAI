import transcript from '../../../public/dataset/transcript-2.json'
import type { Evidence, EvidenceRef, TranscriptSegment } from '../types'
import { PHOTO_LABELS } from './photoLabels'
import { photoUrl } from './photos'

export const visitDate = '2026-11-28T15:00:00Z'
export const homeownerPhotoId = 'photo-36'

export function datasetPhoto(id: string, overrides: Partial<Evidence> = {}): Evidence {
  const [label, area, ...qualityIssues] = PHOTO_LABELS[id]
  return {
    id, kind: 'photo', label, area, qualityIssues,
    processing: 'processed', contributor: 'professional', addedAt: visitDate,
    url: photoUrl(id), thumbUrl: photoUrl(id), ...overrides,
  }
}

const keyframes = [
  { evidenceId: 'photo-05', tSeconds: 12 },
  { evidenceId: 'photo-25', tSeconds: 42 },
].map((frame) => ({ ...frame, url: photoUrl(frame.evidenceId) }))

const transcriptSegments: TranscriptSegment[] = transcript.segments.map((segment, index) => ({
  ...segment,
  index,
  role: segment.speaker === 'Speaker 1' ? 'consultant'
    : ['Speaker 2', 'Speaker 3'].includes(segment.speaker) ? 'homeowner' : 'unknown',
}))

export const evidence: Evidence[] = [
  'photo-05', 'photo-14', 'photo-15', 'photo-17', 'photo-18', 'photo-20', 'photo-24', 'photo-25',
  'photo-28', 'photo-30', 'photo-42', 'photo-45', 'photo-46', 'photo-48',
].map((id) => {
  const frame = keyframes.find((candidate) => candidate.evidenceId === id)
  return datasetPhoto(id, frame ? { derivedFrom: { videoId: 'video-01', tSeconds: frame.tSeconds } } : {})
})
evidence.push(
  {
    id: 'video-01', kind: 'video', label: 'Walkthrough: basement', area: 'heating',
    processing: 'processed', contributor: 'professional', addedAt: visitDate, durationSeconds: 58, keyframes,
  },
  {
    id: 'transcript-1', kind: 'transcript', label: transcript.meetingName, area: null,
    processing: 'processed', contributor: 'professional', addedAt: visitDate, segments: transcriptSegments,
  },
)

export const seen = (evidenceId: string, note?: string): EvidenceRef => ({ evidenceId, sourceKind: 'seen', note })
export const said = (segmentIndex: number): EvidenceRef => ({
  evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex, quote: transcriptSegments[segmentIndex].text,
})
export const moment = (tSeconds: number): EvidenceRef => ({ evidenceId: 'video-01', sourceKind: 'seen', tSeconds })
