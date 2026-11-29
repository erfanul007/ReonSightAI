// Decision 3 (spec 2026-11-29-ui-redesign): the assistant speaks first through code templates built from an event
// plus the snapshot. Every number and label comes from the snapshot; a template returns null until the snapshot
// confirms what the event says, so a replayed event (SSE resumes from cursor 0) lands on the same message id as
// the snapshot rebuild and never adds a second one.
import type { Clarification, Evidence, Followup, RunEvent, SiteSnapshot } from '@/api/types'
import type { AssistantMessage } from './messages'

/** X1 copy (errors board), reused by T12. */
export const X1_COPY = {
  failedLabel: 'Analysis failed',
  failedFallback: 'The analysis stopped before it finished.',
  evidenceSaved: 'Your evidence is saved.',
  lastResultKept: "You're still seeing the last result.",
  noResultYet: 'There is no earlier result to show yet.',
  retry: 'Try again',
  partialLabel: 'Done, with gaps.',
  unreadable: (n: number) => `I couldn't read ${plural(n, 'source')}.`,
  noEvidence: "I can't find evidence for that in this visit.",
  copilotFailed: "I couldn't answer that right now. Nothing changed. Try again in a moment.",
  uploadFailed: "The upload didn't go through. Nothing was added. Try again.",
  // T12: one honest line per data surface (what happened, what is safe, one way forward).
  siteLoadFailed: "I can't load this site right now.",
  siteLoadNext: 'Nothing changed. Check that the API is running, then try again.',
  startFailed: "The analysis didn't start. Nothing changed. Try again.",
  newEvidence: 'New evidence not analysed yet',
  lastResultAt: (time: string) => `Last result ${time}`,
  saveFailed: (reason: string) => `Couldn't save. Nothing changed. ${reason}`,
  actionFailed: "That didn't go through. Nothing changed. Try again.",
  smsLoadFailed: "I can't load this text right now. Nothing was sent.",
  smsSendFailed: (reason: string) => `Not sent. Nothing went out. ${reason}`,
  approveFailed: (reason: string) => `Not approved. Nothing changed. ${reason}`,
  exportFailed: 'Export failed. Nothing changed; try again.',
  voiceDenied: "I can't use the microphone. Allow it in the browser settings, or type instead.",
  voiceUnsupported: "This browser can't record voice notes. Type instead.",
  voiceFailed: "The microphone didn't start. Nothing was recorded. Try again, or type instead.",
  hearing: 'Listening to what you said…',
  reading: 'Reading the site…',
  adding: 'Adding your files…',
  voiceNotHeard: "I didn't catch that. Nothing was sent. Try again, or type instead.",
} as const

export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

const KIND_WORD: Record<Evidence['kind'], [string, string]> = {
  photo: ['photo', 'photos'],
  video: ['clip', 'clips'],
  transcript: ['transcript', 'transcripts'],
  note: ['note', 'notes'],
  voice_note: ['voice note', 'voice notes'],
  human: ['answer', 'answers'],
}

/** "3 photos, 1 clip and 1 transcript" from the evidence itself. */
export function evidenceCounts(items: Evidence[]): string {
  const counts = new Map<Evidence['kind'], number>()
  for (const e of items) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1)
  const parts = [...counts].map(([kind, n]) => plural(n, ...KIND_WORD[kind]))
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? '')
}

const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0])

const openBlockers = (s: SiteSnapshot) => s.findings.filter((f) => f.blocksReadiness && f.state === 'open')
const openProfessionalQuestions = (s: SiteSnapshot) =>
  s.clarifications.filter((c) => c.respondent === 'professional' && c.state === 'open')
const runAt = (s: SiteSnapshot) => s.run.finishedAt ?? s.run.startedAt ?? s.site.lastUpdated

// ---------- one builder per message; event and snapshot paths share them, so ids and copy match

function started(s: SiteSnapshot, at: string): AssistantMessage {
  const total = s.run.totalSources
  return {
    id: `started:${s.run.id}`,
    from: 'assistant',
    at,
    trigger: 'analysis.started',
    text: `On it. I'm looking at ${total > 0 ? plural(total, 'source') : 'the evidence'}. I'll ask you only what needs a person.`,
  }
}

type Milestone = 'half' | 'all'

/** Milestones only: half and all of `run.totalSources`; routine per-item progress says nothing. */
function reached(s: SiteSnapshot): Milestone[] {
  const { processedSources: done, totalSources: total } = s.run
  return [
    ...(total >= 2 && done >= Math.ceil(total / 2) ? ['half' as const] : []),
    ...(total > 0 && done >= total ? ['all' as const] : []),
  ]
}

function milestone(s: SiteSnapshot, m: Milestone, at: string): AssistantMessage {
  const total = s.run.totalSources
  return {
    id: `progress:${s.run.id}:${m}`,
    from: 'assistant',
    at,
    trigger: 'evidence.processed',
    text: m === 'all'
      ? `${total === 1 ? 'The source is' : `All ${total} sources are`} read. Now checking the answers.`
      : `Halfway: ${Math.ceil(total / 2)} of ${total} sources read.`,
  }
}

// One blocker message and one question message per run, naming the first and the count: a run can raise dozens,
// and the question stage lists the rest ("up next"). Later events of the same run share the id, so they add nothing.
function blocker(s: SiteSnapshot, findingId: string, at: string): AssistantMessage | null {
  const f = s.findings.find((x) => x.id === findingId)
  if (!f || !f.blocksReadiness || f.state !== 'open') return null
  const n = openBlockers(s).length
  return { id: `blockers:${s.run.id}`, from: 'assistant', at, trigger: 'finding.proposed',
    text: n > 1 ? `${n} things block planning. First: ${f.title}.` : `Blocks planning: ${f.title}.`,
    card: { kind: 'blocker', findingId: f.id } }
}

function question(s: SiteSnapshot, c: Clarification, at: string): AssistantMessage {
  const n = openProfessionalQuestions(s).length
  return { id: `questions:${s.run.id}`, from: 'assistant', at, trigger: 'clarification.required',
    text: n > 1 ? `I have ${n} questions for you. First: ${c.question}` : `I need your answer: ${c.question}`,
    card: { kind: 'question', clarificationId: c.id } }
}

function summary(s: SiteSnapshot, at: string): AssistantMessage {
  const { readiness: r } = s
  const unreadable = s.evidence.filter((e) => e.processing === 'failed').length
  const gaps = s.run.status === 'partial' ? [X1_COPY.partialLabel, ...(unreadable ? [X1_COPY.unreadable(unreadable)] : [])] : []
  const openQuestions = s.clarifications.filter((c) => c.state === 'open').length
  const open = [
    ...(r.blockers.length ? [plural(r.blockers.length, 'blocker')] : []),
    ...(openQuestions ? [plural(openQuestions, 'open question')] : []),
    ...(r.missingRequired.length ? [`${plural(r.missingRequired.length, 'required answer')} missing`] : []),
  ]
  const verdict = r.ready ? 'Ready.' : open.length ? `Not yet. ${list(open)}.` : 'Not yet.'
  return {
    id: `summary:${s.run.id}`,
    from: 'assistant',
    at,
    trigger: 'analysis.completed',
    text: [...gaps, verdict, `${r.answered} of ${r.applicable} answered.`].join(' '),
    card: { kind: 'summary', revision: s.revision },
  }
}

function failed(s: SiteSnapshot, at: string, message?: string): AssistantMessage {
  const hasResult = Object.values(s.answers).some((a) => a.value !== null)
  const what = message?.trim() || s.run.error?.trim() || X1_COPY.failedFallback
  return {
    id: `failed:${s.run.id}`,
    from: 'assistant',
    at,
    trigger: 'analysis.failed',
    text: `${X1_COPY.failedLabel}. ${what} ${X1_COPY.evidenceSaved} ${hasResult ? X1_COPY.lastResultKept : X1_COPY.noResultYet}`,
    card: { kind: 'retry' },
  }
}

/** Homeowner input = evidence with `contributor: 'homeowner'` cited by a published answer. */
function homeownerInput(s: SiteSnapshot, e: Evidence, at: string): AssistantMessage {
  const backs = Object.values(s.answers).filter((a) => a.evidence.some((r) => r.evidenceId === e.id)).length
  return {
    id: `homeowner:${e.id}`,
    from: 'assistant',
    at,
    trigger: 'answer.published',
    text: `The homeowner sent a ${KIND_WORD[e.kind][0]}${/\.\w{3,4}$/.test(e.label) ? '' : `: ${e.label}`}. It now backs ${plural(backs, 'answer')}.`,
    card: { kind: 'uploads', evidenceIds: [e.id] },
  }
}

const homeownerEvidenceCited = (s: SiteSnapshot, itemIds?: string[]) => {
  const answers = itemIds ? itemIds.map((id) => s.answers[id]).filter(Boolean) : Object.values(s.answers)
  const cited = new Set(answers.flatMap((a) => a.evidence.map((r) => r.evidenceId)))
  return s.evidence.filter((e) => e.contributor === 'homeowner' && cited.has(e.id))
}

// ---------- public API

/** The assistant's message for one event, or null for routine events and until the snapshot confirms the event. */
export function messageForEvent(event: RunEvent, snapshot: SiteSnapshot | undefined): AssistantMessage | null {
  const s = snapshot
  if (!s) return null
  const sameRun = s.run.id === event.runId
  switch (event.kind) {
    case 'analysis.started':
      return sameRun && s.run.status === 'running' ? started(s, event.at) : null
    case 'evidence.processed': {
      const m = sameRun && s.run.status === 'running' ? reached(s).at(-1) : undefined
      return m ? milestone(s, m, event.at) : null
    }
    case 'finding.proposed':
      return event.payload.findingId ? blocker(s, event.payload.findingId, event.at) : null
    case 'clarification.required': {
      const { clarificationId, findingId } = event.payload
      const c = openProfessionalQuestions(s).find((x) =>
        clarificationId ? x.id === clarificationId : findingId !== undefined && x.findingId === findingId)
      return c ? question(s, c, event.at) : null
    }
    case 'analysis.completed':
      return sameRun && (s.run.status === 'completed' || s.run.status === 'partial') ? summary(s, event.at) : null
    case 'analysis.failed':
      return sameRun && s.run.status === 'failed' ? failed(s, event.at, event.payload.message) : null
    case 'answer.published': {
      const newest = homeownerEvidenceCited(s, event.payload.itemIds).sort((a, b) => b.addedAt.localeCompare(a.addedAt))[0]
      return newest ? homeownerInput(s, newest, event.at) : null
    }
    default:
      return null // finding.reviewed: the professional's own action, nothing to say
  }
}

/** Rebuilds the thread from the snapshot alone (reload); same ids as the event path, no replay flags. */
export function messagesFromSnapshot(s: SiteSnapshot): AssistantMessage[] {
  const at = runAt(s)
  const out: AssistantMessage[] = []
  if (s.run.status === 'running') {
    out.push(started(s, at), ...reached(s).map((m) => milestone(s, m, at)))
  }
  if (s.run.status === 'failed') out.push(failed(s, at))
  if (s.run.status === 'completed' || s.run.status === 'partial') out.push(summary(s, at))
  const [firstBlocker] = openBlockers(s)
  if (firstBlocker) out.push(blocker(s, firstBlocker.id, at)!)
  const [firstQuestion] = openProfessionalQuestions(s)
  if (firstQuestion) out.push(question(s, firstQuestion, at))
  for (const e of homeownerEvidenceCited(s)) out.push(homeownerInput(s, e, e.addedAt))
  return out
}

/** F1 SMS card: shown when `draftFollowup` resolves or `listFollowups` holds an unsent draft. */
export function smsMessage(followup: Followup): AssistantMessage {
  return {
    id: `sms:${followup.id}`,
    from: 'assistant',
    at: followup.createdAt,
    trigger: 'followup',
    text: 'I drafted a text to the homeowner. Check it before it goes out.',
    card: { kind: 'sms', followupId: followup.id },
  }
}

/** Up to three prompts from the site's current state (D46); the copilot's own follow-ups replace them after an answer. */
export function suggestionsFor(s: SiteSnapshot): string[] {
  if (!s.evidence.length) return []
  const asks = (who: Clarification['respondent']) => s.clarifications.some((c) => c.state === 'open' && c.respondent === who)
  return [
    s.readiness.blockers.length > 0 && 'What blocks planning?',
    asks('professional') && 'What do you still need from me?',
    s.readiness.missingRequired.length > 0 && 'Which required answers are missing?',
    asks('homeowner') && 'What should I ask the homeowner?',
    s.readiness.ready && 'Is anything still uncertain before handover?',
    'What did you find on this visit?',
  ].filter((text) => typeof text === 'string').slice(0, 3)
}
