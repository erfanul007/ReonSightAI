// H3: the homeowner's own requests as markers on their house. Only request data, never findings or entity details.
import type { Clarification } from '@/api/types'
import type { HouseMarker } from '@/features/house'

export type TaskStatus = 'todo' | 'sent'

// shortcut: no field tells a professional accepted a homeowner answer, so "Confirmed" is never shown; add it
// when the clarification carries a confirmation (e.g. a reviewed_by on the response).
export const taskStatus = (task: Clarification, sentHere: Set<string>): TaskStatus =>
  task.state !== 'open' || sentHere.has(task.id) ? 'sent' : 'todo'

// A dismissed request maps to 'answered' with no answer: the homeowner never sent it, so it is not theirs to show.
export const homeownerTasks = (requests: Clarification[]) =>
  requests.filter((r) => r.respondent === 'homeowner' && !(r.state === 'answered' && r.answer == null))

export function taskKind(task: Clarification): string {
  const c = task.control
  if (c.type === 'upload') return c.accept === 'video' ? 'Video' : c.accept === 'both' ? 'Photo or video' : 'Photo'
  if (c.type === 'number') return `Number in ${c.unit}`
  return 'Question'
}

/** No zone (no linked part, or the parts disagree) → the "front door" marker on the front wall. */
export const taskMarkers = (tasks: Clarification[], sentHere: Set<string>): HouseMarker[] =>
  tasks.map((task, i) => {
    const sent = taskStatus(task, sentHere) === 'sent'
    return {
      id: task.id,
      n: i + 1,
      label: `${task.zone ? taskKind(task) : 'Front door'} · ${sent ? 'Sent' : 'To do'}`,
      zone: task.zone ?? 'living',
      // Board H3 colours, not their internal meaning: sun dot = to do, white dot = sent (leaf stays for "confirmed").
      tone: sent ? 'proposed' : 'conflict',
      proposed: false,
    }
  })
