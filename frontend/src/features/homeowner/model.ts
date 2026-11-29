import type { Clarification, Zone } from '@/api/types'
import type { HouseMarker, HouseModel, PlacedZone } from '@/features/house'

/** What the homeowner did or Clara decided, as this page knows it. */
export type TaskStatus = 'open' | 'sent' | 'confirmed'

/** What the homeowner sent from this page; kept locally because the invitation only lists open requests. */
export type SentAnswer =
  | { kind: 'photo'; url: string | null; name: string }
  | { kind: 'value'; text: string }
  | { kind: 'unknown' }

export type SentRecord = { answer: SentAnswer; at: Date; simulated: boolean }

export type Task = {
  request: Clarification
  n: number // the number on the house marker and in the list
  status: TaskStatus
  sent?: SentRecord
}

export const FRONT_DOOR = 'Front door'

/** A request with no zone (or one we must not guess) gets its marker by the front door. */
export function placedZone(zone: Zone | null | undefined): PlacedZone | null {
  return zone && zone !== 'unplaced' ? zone : null
}

export function statusOf(request: Clarification, sent: SentRecord | undefined): TaskStatus {
  // 'answered' from the API means Clara has taken the answer in; a local send is only "Sent".
  if (request.state === 'answered') return 'confirmed'
  if (sent || request.state === 'unknown') return 'sent'
  return 'open'
}

/** Only the homeowner's own requests, in a stable order (first seen first). */
export function buildTasks(requests: Clarification[], order: string[], sent: Record<string, SentRecord>): Task[] {
  const own = requests.filter((r) => r.respondent === 'homeowner')
  const rank = (id: string) => {
    const i = order.indexOf(id)
    return i === -1 ? Number.MAX_SAFE_INTEGER : i
  }
  return [...own]
    .sort((a, b) => rank(a.id) - rank(b.id))
    .map((request, i) => ({ request, n: i + 1, status: statusOf(request, sent[request.id]), sent: sent[request.id] }))
}

export function markerLabel(request: Clarification): string {
  if (!placedZone(request.zone)) return FRONT_DOOR
  const c = request.control
  if (c.type === 'upload') return c.accept === 'video' ? 'Video here' : 'Photo here'
  return 'Question here'
}

/**
 * The homeowner's house: a generic one-storey home with a pitched tiled roof, and one marker per task.
 * No entity, label or value from the installer's side ever enters this model.
 */
export function homeownerHouse(tasks: Task[]): HouseModel {
  const markers: HouseMarker[] = []
  const overflow: HouseModel['overflow'] = {}
  const perZone: Partial<Record<PlacedZone, number>> = {}
  for (const task of tasks) {
    const zone = placedZone(task.request.zone) ?? 'living'
    const count = (perZone[zone] ?? 0) + 1
    perZone[zone] = count
    if (count > 3) {
      overflow[zone] = (overflow[zone] ?? 0) + 1
      continue
    }
    markers.push({
      id: task.request.id,
      n: task.n,
      label: markerLabel(task.request),
      zone,
      tone: task.status === 'open' ? 'sky' : 'leaf',
      proposed: false,
    })
  }
  return {
    roofs: [{ id: 'home-roof', label: '', shape: 'pitched', covering: 'tiles', tone: 'stone' }],
    storeys: 1,
    basement: false,
    markers,
    overflow,
    unplaced: [],
    empty: false,
  }
}

const WHERE: Record<PlacedZone, string> = {
  roof: 'On the roof',
  attic: 'In the attic',
  living: 'Inside your home',
  basement: 'In the basement',
  utility_room: 'In the utility room',
  outside: 'Outside your home',
  grid_connection: 'Where the electricity comes in',
}

export function whereLabel(request: Clarification): string {
  const zone = placedZone(request.zone)
  return zone ? WHERE[zone] : 'Anywhere is fine'
}

/** The noun the primary action uses: "Start with the photo". */
export function taskNoun(request: Clarification): string {
  const c = request.control
  if (c.type === 'upload') return c.accept === 'video' ? 'video' : 'photo'
  if (c.type === 'number') return 'number'
  return 'question'
}

export function kindLabel(request: Clarification): string {
  const c = request.control
  if (c.type === 'upload') return c.accept === 'video' ? 'A short video' : 'One photo'
  if (c.type === 'number') return `A number in ${c.unit}`
  if (c.type === 'choice') return 'Pick one answer'
  return 'A short answer'
}

/** "Tom Berger" → "Tom"; a generic sender stays generic. */
export function firstNameOf(askedBy: string): string {
  const name = askedBy.trim()
  if (!name || /^your\b/i.test(name)) return 'your installer'
  return name.split(/\s+/)[0]
}

export function initialsOf(askedBy: string): string {
  if (/^your\b/i.test(askedBy.trim())) return ''
  return askedBy
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const numberWords = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
export const countWord = (n: number) => numberWords[n] ?? String(n)

export function sentSummary(request: Clarification, answer: SentAnswer): string {
  if (answer.kind === 'unknown') return 'You said you don’t know'
  if (answer.kind === 'photo') return 'Your photo'
  if (request.control.type === 'number') return `${answer.text} ${request.control.unit}`
  return answer.text
}

export function timeLabel(date: Date): string {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

/** Error from the invitation endpoint → which friendly page to show. */
export function linkProblem(error: unknown): 'expired' | 'invalid' | 'offline' {
  const message = error instanceof Error ? error.message : String(error)
  if (/expired|410/i.test(message)) return 'expired'
  if (/404|not found|invalid|401|403/i.test(message)) return 'invalid'
  return 'offline'
}

export function isNotImplemented(error: unknown): boolean {
  return error instanceof Error && /not implemented/i.test(error.message)
}
