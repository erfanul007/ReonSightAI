/** The promise ledger (backend `GET /sites/{id}/promises`, spec 2026-11-29-promise-ledger), in UI shape. */

export type PromiseStatus = 'kept' | 'missing' | 'waiting' | 'noted'
export type ReadingKind = 'meter_number' | 'register_1_8_0' | 'register_2_8_0'
export type ReadingCheck = 'matches' | 'differs' | 'not_in_checklist' | 'info'

export type SpokenPromise = {
  id: string // transcript-01-s130
  sourceId: string // neutral transcript ID
  segment: number
  tSeconds: number
  quote: string // the consultant's exact words
  medium: 'photo' | 'video'
  subject: string // "Service connection box, closed"
  rule: string | null
  itemIds: string[]
  itemTitle: string | null // the checklist photo item it fills
  status: PromiseStatus
  keptEvidence: { evidenceId: string; sourceId: string }[]
  shots: number
  homeownerSafe: boolean
  requestQuestion: string | null
  findingId: string | null
  clarificationId: string | null
  requestState: 'open' | 'answered' | 'dismissed' | null // the homeowner request for this photo
  homeownerEvidence: { evidenceId: string; sourceId: string }[] // what the homeowner sent back
}

export type SpokenReading = {
  id: string
  sourceId: string
  kind: ReadingKind
  value: string // "1ESY1161842907" or "61874"
  unit: string | null
  meter: string | null
  segment: number
  tSeconds: number
  quote: string
  check: ReadingCheck
  itemIds: string[]
  checklistValue: string | null
}

export type PromiseLedger = {
  consultantSpeaker: string | null
  analysed: boolean
  counts: Record<'promised' | PromiseStatus, number>
  promises: SpokenPromise[]
  readings: SpokenReading[]
}

export function countsOf(promises: SpokenPromise[]): PromiseLedger['counts'] {
  const counts = { promised: promises.length, kept: 0, missing: 0, waiting: 0, noted: 0 }
  for (const p of promises) counts[p.status] += 1
  return counts
}
