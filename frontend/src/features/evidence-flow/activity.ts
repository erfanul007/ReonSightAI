// The activity log: the site's stored events as plain lines, newest first, with a relative time.
import type { RunEvent, RunStage } from '@/api/types'

/** The seven jobs of a run, in order: who does it (the bot's name), what it is called, and what it means.
 *  One list for the step tiles and the activity log, so both always use the same words. */
export const STEPS: { stage: RunStage; who: string; label: string; detail: string }[] = [
  { stage: 'planning', who: 'Scout', label: 'Planning the check', detail: 'Decides what this visit has to prove' },
  { stage: 'extracting', who: 'Lens', label: 'Reading photos and clips', detail: 'Notes what is visible in each one' },
  { stage: 'extracting', who: 'Echo', label: 'Listening to the conversation', detail: 'Notes who said what, word for word' },
  { stage: 'linking', who: 'Link', label: 'Building the house picture', detail: 'Groups the facts into parts of the house' },
  { stage: 'analysing', who: 'Tick', label: 'Filling the checklist', detail: 'Answers each section and cites its source' },
  { stage: 'verifying', who: 'Doubt', label: 'Double-checking the answers', detail: 'Looks again at the original evidence' },
  { stage: 'publishing', who: 'Rig', label: 'Publishing', detail: 'Supported answers go in, the rest is flagged' },
]
const step = (stage: RunStage) => STEPS.find((s) => s.stage === stage)!
const heard = (id = '') => /^(transcript|note|voice)/.test(id)

function line(e: RunEvent): string {
  switch (e.kind) {
    case 'analysis.started': return 'Analysis started'
    case 'stage.started': return e.payload.stage ? `${step(e.payload.stage).who} · ${step(e.payload.stage).label}` : 'Next step started'
    case 'evidence.processed': return heard(e.payload.evidenceId) ? `Echo listened to ${e.payload.evidenceId}` : `Lens read ${e.payload.evidenceId ?? 'a source'}`
    case 'finding.proposed': return 'Tick raised a flag'
    case 'finding.reviewed': return 'Doubt checked a flag'
    case 'answer.published': return 'Rig published an answer'
    case 'clarification.required': return 'Tick raised a question'
    case 'analysis.completed': return 'Analysis finished'
    case 'analysis.failed': return e.payload.message ? `Analysis stopped: ${e.payload.message}` : 'Analysis stopped'
  }
}

/** "now", "3 min ago", "2 h ago". */
export function ago(at: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(at).getTime()) / 1000))
  if (s < 45) return 'now'
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`
  return `${Math.round(s / 3600)} h ago`
}

export type ActivityLine = { key: number; text: string; count: number; at: string }

/** Newest first. A burst of the same line (55 answers published in one go) is one row with its count. */
export function activityLines(events: RunEvent[]): ActivityLine[] {
  const out: ActivityLine[] = []
  for (const e of [...events].sort((a, b) => a.cursor - b.cursor)) {
    const text = line(e)
    const last = out[out.length - 1]
    if (last && last.text === text) { last.count += 1; last.at = e.at; last.key = e.cursor }
    else out.push({ key: e.cursor, text, count: 1, at: e.at })
  }
  return out.reverse()
}
