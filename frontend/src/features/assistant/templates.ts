// The assistant speaks first through templates built from the snapshot plus the events seen this session
// (spec decision 3). Pure: the thread is derived state, so a reload rebuilds it without replaying anything.
import type { RunEvent, RunStage, SiteSnapshot } from '@/api/types'
import {
  citeLabel,
  firstImageRef,
  isDegraded,
  needsYou,
  openHomeownerRequests,
  shortName,
  clock,
  hasResult,
} from '@/lib/domain'

/** Text with inline citation chips. */
export type Rich = Array<string | { cite: string; evidenceId?: string }>

export type Card =
  | { kind: 'need'; needId: string } // opens the question stage on this need
  | { kind: 'retry' } // X1: start the analysis again
  | { kind: 'sms' } // F1: draft a text to the homeowner
  | { kind: 'start' } // evidence is in, nothing analysed yet
  | { kind: 'report' } // open the report

export type Message = {
  id: string
  from: 'assistant' | 'me'
  eyebrow?: string
  tone?: 'coral' | 'sun' | 'leaf' | 'sky'
  text: Rich
  card?: Card
}

export const AGENT_FOR_STAGE: Record<RunStage, string> = {
  planning: 'Planner',
  extracting: 'Investigator',
  linking: 'Investigator',
  analysing: 'Analyst',
  verifying: 'Skeptic',
  publishing: 'Analyst',
}

export const STAGE_DOING: Record<RunStage, string> = {
  planning: 'picking what to check',
  extracting: 'reading the evidence',
  linking: 'placing things on the house',
  analysing: 'filling the checklist',
  verifying: 'second opinion on every answer',
  publishing: 'writing the answers',
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function evidenceSummary(s: SiteSnapshot): string {
  const photos = s.evidence.filter((e) => e.kind === 'photo' && !e.derivedFrom).length
  const clips = s.evidence.filter((e) => e.kind === 'video').length
  const talk = s.evidence.filter((e) => e.kind === 'transcript').length
  const notes = s.evidence.filter((e) => e.kind === 'note' || e.kind === 'human').length
  const parts = [
    photos && count(photos, 'photo'),
    clips && count(clips, 'clip'),
    talk && count(talk, 'transcript'),
    notes && count(notes, 'note'),
  ].filter(Boolean)
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** Messages for the current snapshot. `seen` are events received live this session (in order). */
export function buildThread(s: SiteSnapshot, seen: RunEvent[] = []): Message[] {
  const name = shortName(s.site.name)
  const out: Message[] = []
  const say = (m: Omit<Message, 'from'>) => out.push({ from: 'assistant', ...m })

  if (s.evidence.length === 0) {
    say({ id: 'hello', text: [`Drop everything from ${name} here, in any order: photos, clips, the transcript, notes. I'll sort it, fill the checklist and only ask what needs you.`] })
    return out
  }

  out.push({ id: 'handover', from: 'me', text: [`Here's the ${name} visit.`] })

  if (s.run.status === 'idle') {
    say({ id: 'received', text: [`Got ${evidenceSummary(s)}. Start when everything is in; I'll take it from there.`] })
    return out
  }

  const stage = s.run.stage
  say({
    id: 'on-it',
    text: [`On it. ${evidenceSummary(s)} for a ${scopeSentence(s)} plan. Watch the house fill in as I find things.`],
  })

  // Live: one line per meaningful event this session (never routine ones).
  for (const e of seen) {
    if (e.kind === 'finding.proposed' && e.payload.findingId) {
      const f = s.findings.find((x) => x.id === e.payload.findingId)
      if (!f || !f.blocksReadiness) continue
      const ref = firstImageRef(s, f.evidence) ?? f.evidence[0]
      say({
        id: `fp-${e.cursor}`,
        eyebrow: `${f.kind === 'conflict' ? 'Conflict' : f.kind === 'risk' ? 'Risk' : 'Gap'} · found by the ${AGENT_FOR_STAGE[e.payload.stage ?? 'analysing']}`,
        tone: f.kind === 'conflict' ? 'sun' : 'coral',
        text: ref ? [f.title, ' ', { cite: citeLabel(s, ref), evidenceId: ref.evidenceId }] : [f.title],
      })
    }
    if (e.kind === 'answer.published' && e.payload.stage === 'publishing' && s.evidence.some((x) => x.contributor === 'homeowner')) {
      const fromHome = s.evidence.filter((x) => x.contributor === 'homeowner')
      const last = fromHome[fromHome.length - 1]
      if (last && seen.indexOf(e) === seen.length - 1)
        say({ id: `home-${e.cursor}`, tone: 'sky', eyebrow: 'From the homeowner', text: ['The homeowner sent ', { cite: citeLabel(s, { evidenceId: last.id, sourceKind: 'seen' }), evidenceId: last.id }, '. It is on the house now.'] })
    }
  }

  if (s.run.status === 'running') {
    // Before the first stage event arrives there is nothing to add; the old result's "done" must not show.
    if (stage)
      say({
        id: 'working',
        eyebrow: `${AGENT_FOR_STAGE[stage]} · ${progressText(s)}`,
        text: [`${capital(STAGE_DOING[stage])}.`],
      })
    return out
  }

  if (isDegraded(s)) {
    const when = clock(s.run.finishedAt)
    say({
      id: 'failed',
      tone: 'coral',
      eyebrow: s.run.status === 'stale' ? 'New evidence' : 'Analysis stopped',
      text:
        s.run.status === 'stale'
          ? ['New evidence came in after the last run. You are seeing the result', when ? ` from ${when}` : '', '. Run it again to include it.']
          : [
              `${humanError(s.run.error)}Your evidence is saved and nothing was lost. `,
              ...(hasResult(s) ? ['You are seeing the last result', when ? ` from ${when}` : '', '.'] : ['Try again when you are ready.']),
            ],
      card: { kind: 'retry' },
    })
  }

  const { answered, applicable } = s.readiness
  const needs = needsYou(s)
  const doneLine =
    answered === 0
      ? "Done, but I couldn't answer any checklist item from this evidence. Clear photos of the roof, meter and heating, or the transcript, help most."
      : `Done. ${answered} of ${applicable} items are answered, each with its source.`
  if (needs.length > 0) {
    say({
      id: 'done',
      text: [`${doneLine} ${needs.length === 1 ? 'One thing needs you' : `${needs.length} things need you`}; I'll ask one at a time.`],
    })
    const first = needs[0]
    say({
      id: `need-${first.id}`,
      tone: first.kind === 'finding' && first.finding.kind === 'conflict' ? 'sun' : 'coral',
      eyebrow: first.kind === 'finding' ? 'Blocks planning' : 'Question for you',
      text: [first.kind === 'finding' ? first.finding.title : first.clarification.question],
      card: { kind: 'need', needId: first.id },
    })
  } else if (s.run.status !== 'failed') {
    say({
      id: 'done',
      text: [
        s.readiness.ready
          ? `${doneLine} Nothing blocks planning.`
          : `${doneLine} The report says what is still open and who acts on it.`,
      ],
      card: { kind: 'report' },
    })
  }

  const homeowner = openHomeownerRequests(s)
  if (homeowner.length > 0) {
    say({
      id: 'sms',
      tone: 'sky',
      eyebrow: 'The homeowner can help',
      text: [
        homeowner.length === 1
          ? `The homeowner can send one thing from home: ${lowerFirst(trimDot(homeowner[0].question))}. Shall I text them?`
          : `The homeowner can send ${homeowner.length} things from home. Shall I text them?`,
      ],
      card: { kind: 'sms' },
    })
  }

  return out
}

export function progressText(s: SiteSnapshot): string {
  const { processedSources, totalSources } = s.run
  if (!totalSources) return 'starting'
  return `${Math.min(processedSources, totalSources)} of ${totalSources}`
}

function scopeSentence(s: SiteSnapshot) {
  const map = { pv: 'solar', battery: 'battery', heat_pump: 'heat pump' } as const
  const parts = s.site.scope.map((x) => map[x])
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)
const trimDot = (t: string) => t.replace(/[.\s]+$/, '')

/** The one-line state the top pill mirrors (UI_UX §4). */
export function pillState(s: SiteSnapshot): { tone: 'leaf' | 'sun' | 'coral' | 'sky' | 'stone'; text: string; live: boolean } {
  if (s.evidence.length === 0) return { tone: 'stone', text: 'Waiting for evidence', live: false }
  if (s.run.status === 'running') {
    const st = s.run.stage
    const reading = !st || st === 'planning' || st === 'extracting' || st === 'linking'
    return { tone: 'sun', text: reading ? `Looking at the evidence · ${progressText(s)}` : capital(STAGE_DOING[st]), live: true }
  }
  if (s.run.status === 'failed') return { tone: 'coral', text: hasResult(s) ? 'Analysis stopped · last result shown' : 'Analysis stopped', live: false }
  if (s.run.status === 'stale') return { tone: 'sun', text: 'New evidence since the last run', live: false }
  if (s.run.status === 'idle') return { tone: 'stone', text: 'Ready to start', live: false }
  const needs = needsYou(s).length
  if (needs > 0) return { tone: 'coral', text: needs === 1 ? '1 thing needs you' : `${needs} things need you`, live: false }
  if (s.readiness.blockers.length > 0)
    return { tone: 'coral', text: s.readiness.blockers.length === 1 ? '1 blocker' : `${s.readiness.blockers.length} blockers`, live: false }
  return s.readiness.ready ? { tone: 'leaf', text: 'Ready to plan', live: false } : { tone: 'sun', text: 'Report ready', live: false }
}

/** A raw exception ("ValueError: …") means nothing to an installer; only a sentence written for people is shown. */
function humanError(error: string | null | undefined): string {
  if (!error || /^[\w.]*(Error|Exception)\b|Traceback|\.ya?ml|\.py\b/.test(error)) return 'The analysis stopped partway. '
  return `${trimDot(error)}. `
}
