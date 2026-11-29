import type { Clarification, EvidenceRef, Finding, SiteSnapshot } from '@/api/types'

export type QueueEntry = { kind: 'finding'; finding: Finding } | { kind: 'clarification'; clarification: Clarification }

export const entryId = (e: QueueEntry) => (e.kind === 'finding' ? e.finding.id : e.clarification.id)
export const entryTitle = (e: QueueEntry) => (e.kind === 'finding' ? e.finding.title : e.clarification.question)

/** What needs the professional, in order: open blockers, open professional questions, other open findings for her. */
export function questionQueue(s: SiteSnapshot): QueueEntry[] {
  const open = s.findings.filter((f) => f.state === 'open')
  return [
    ...open.filter((f) => f.blocksReadiness).map((finding) => ({ kind: 'finding' as const, finding })),
    ...s.clarifications
      .filter((c) => c.respondent === 'professional' && c.state === 'open')
      .map((clarification) => ({ kind: 'clarification' as const, clarification })),
    ...open
      .filter((f) => !f.blocksReadiness && f.actor !== 'homeowner')
      .map((finding) => ({ kind: 'finding' as const, finding })),
  ]
}

/** The evidence cited by an entry; a clarification borrows its finding's. */
export function entryEvidence(s: SiteSnapshot, e: QueueEntry): EvidenceRef[] {
  if (e.kind === 'finding') return e.finding.evidence
  return s.findings.find((f) => f.id === e.clarification.findingId)?.evidence ?? []
}
