// Pure view model for the question stage (Q3). No React here, so the wording rules are testable.
import type { Clarification, EvidenceRef, Finding, SiteSnapshot } from '@/api/types'
import { citeLabel, evidenceById, firstImageRef, needsYou, segmentOf } from '@/lib/domain'

/** One thing on the stage: a blocker finding (maybe with its own typed question) or a professional question. */
export type StageItem = {
  id: string
  finding: Finding | null
  /** The typed question to answer here: a standalone question, or the open professional question of the finding. */
  clarification: Clarification | null
  /** A blocker that already waits on the homeowner: kept in the list, never the default question. */
  waitingOnHomeowner: boolean
}

export function stageItems(s: SiteSnapshot): StageItem[] {
  return needsYou(s).map((need) => {
    if (need.kind === 'question') {
      return { id: need.id, finding: null, clarification: need.clarification, waitingOnHomeowner: false }
    }
    const linked = (respondent: Clarification['respondent']) =>
      s.clarifications.find((c) => c.state === 'open' && c.respondent === respondent && c.findingId === need.id) ?? null
    return {
      id: need.id,
      finding: need.finding,
      clarification: linked('professional'),
      waitingOnHomeowner: linked('homeowner') !== null,
    }
  })
}

export const entityLabel = (s: SiteSnapshot, f: Finding | null): string | undefined =>
  f ? s.entities.find((e) => f.entityIds.includes(e.id))?.label : undefined

const lowerFirst = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t)
const subject = (s: SiteSnapshot, f: Finding) => lowerFirst(entityLabel(s, f) ?? 'site')

/** The question in installer language, derived from the finding; the finding title stays beside it. */
export function humanQuestion(s: SiteSnapshot, item: StageItem): string {
  if (item.clarification) return item.clarification.question
  const f = item.finding!
  const possible = /^possible\s+(.+)$/i.exec(f.title)
  switch (f.kind) {
    case 'risk':
      // "this" is the photo beside the question: evidence first.
      return possible ? `Could this be ${lowerFirst(possible[1])}?` : `How do we handle the ${subject(s, f)}?`
    case 'conflict':
      return `Which is right about the ${subject(s, f)}?`
    case 'quality':
      return `Is the evidence for the ${subject(s, f)} good enough?`
    default:
      return `Can you close this gap on the ${subject(s, f)}?`
  }
}

/** The line under the question: what it is about, and the finding title unless the question already says it. */
export function subjectLine(s: SiteSnapshot, item: StageItem): string {
  const f = item.finding
  if (!f) return ''
  const certainty = f.certainty === 'suspected' ? 'suspected' : 'established'
  const restated = !item.clarification && /^possible\s/i.test(f.title)
  return [entityLabel(s, f), restated ? `${certainty} ${f.kind}` : f.title].filter(Boolean).join(' · ')
}

/** The eyebrow reason after "Question 1 of 3 · ". */
export function stakesLabel(s: SiteSnapshot, item: StageItem): string {
  const f = item.finding
  if (!f) return 'for you'
  if (f.kind === 'conflict' && hasSeenAndSaid(s, f.evidence)) return 'photo vs. what was said'
  if (f.kind === 'conflict') return 'sources disagree'
  return f.blocksReadiness ? 'blocks planning' : 'worth a look'
}

/** Short row label for "Up next": "Lower corrugated roof: possible asbestos-containing fibre cement". */
export function rowLabel(s: SiteSnapshot, item: StageItem): string {
  if (!item.finding) return item.clarification?.question ?? item.id
  const entity = entityLabel(s, item.finding)
  const title = item.finding.title
  if (!entity || title.toLowerCase().startsWith(entity.toLowerCase())) return title
  return `${entity}: ${lowerFirst(title)}`
}

export function refsOf(item: StageItem): EvidenceRef[] {
  return item.finding?.evidence ?? []
}

/** The homeowner's (or anyone's) spoken statement a conflict hinges on: prefer the homeowner. */
export function statementRef(s: SiteSnapshot, refs: EvidenceRef[]): EvidenceRef | undefined {
  const said = refs.filter((r) => r.sourceKind === 'said' && segmentOf(s, r))
  return said.find((r) => segmentOf(s, r)?.role === 'homeowner') ?? said[0]
}

function hasSeenAndSaid(s: SiteSnapshot, refs: EvidenceRef[]) {
  return firstImageRef(s, refs) !== undefined && statementRef(s, refs) !== undefined
}

export const isSplit = (s: SiteSnapshot, item: StageItem) =>
  item.finding?.kind === 'conflict' && hasSeenAndSaid(s, item.finding.evidence)

/** Distinct citation chips for the evidence strip, one per label. */
export function citeChips(s: SiteSnapshot, refs: EvidenceRef[]): { ref: EvidenceRef; label: string }[] {
  const seen = new Set<string>()
  return refs.flatMap((ref) => {
    const label = citeLabel(s, ref)
    if (seen.has(label)) return []
    seen.add(label)
    return [{ ref, label }]
  })
}

/** Primary action for a blocker: what a careful installer would do next. */
export function primaryAction(f: Finding): { label: string; note: string } {
  if (f.kind === 'risk') return { label: 'Book an inspection', note: `Inspection booked. ${f.nextStep}` }
  return { label: 'Confirm and plan the check', note: `Check planned. ${f.nextStep}` }
}

/**
 * The homeowner request created by "Ask the homeowner". Never asks for unsafe evidence
 * (AGENT_WORKFLOWS §6): no climbing, no opening covers, no touching suspect material.
 */
export function homeownerRequest(s: SiteSnapshot, f: Finding): Omit<Clarification, 'id' | 'state'> {
  const what = subject(s, f)
  const zone = s.entities.find((e) => f.entityIds.includes(e.id))?.zone ?? null
  return {
    findingId: f.id,
    question: `Could you send a photo of the ${what}?`,
    example: 'Only what you can see safely from where you stand. Please don’t climb, open covers or touch anything.',
    control: { type: 'upload', accept: 'photo' },
    respondent: 'homeowner',
    zone,
  }
}

/** "Said · homeowner · 10:53" header for a statement. */
export function statementMeta(s: SiteSnapshot, ref: EvidenceRef): { role: string; time: string } {
  const seg = segmentOf(s, ref)
  const role = seg?.role === 'homeowner' ? 'homeowner' : seg?.role === 'consultant' ? 'you' : (seg?.speaker ?? 'speaker')
  return { role, time: citeLabel(s, ref) }
}

export const evidenceLabel = (s: SiteSnapshot, ref: EvidenceRef) => evidenceById(s, ref.evidenceId)?.label

/** A 409 from the API: the snapshot moved under us; the hooks refetch, the stage keeps going. */
export const isRevisionConflict = (e: unknown) => e instanceof Error && /\b409\b|snapshot changed|revision/i.test(e.message)

/** "400 A dismissal note is required." → "A dismissal note is required." */
export const friendlyError = (e: unknown) =>
  (e instanceof Error ? e.message : 'Something went wrong.').replace(/^\d{3}\s*/, '')
