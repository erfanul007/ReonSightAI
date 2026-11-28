import type { Finding, Severity, SiteSnapshot } from '@/api/types'

const SEVERITY_RANK: Record<Severity, number> = { high: 0, medium: 1, info: 2 }

/** Open findings in the order they are reviewed: blockers first, then severity, otherwise the copilot's order. */
export function orderOpenFindings(snapshot: SiteSnapshot): Finding[] {
  return snapshot.findings
    .map((finding, position) => ({ finding, position }))
    .filter(({ finding }) => finding.state === 'open')
    .sort(
      (a, b) =>
        Number(!a.finding.blocksReadiness) - Number(!b.finding.blocksReadiness) ||
        SEVERITY_RANK[a.finding.severity] - SEVERITY_RANK[b.finding.severity] ||
        a.position - b.position,
    )
    .map(({ finding }) => finding)
}

export const closedFindings = (snapshot: SiteSnapshot): Finding[] => snapshot.findings.filter((f) => f.state !== 'open')

/** "7 things to check. 3 block planning." */
export function reviewLead(open: Finding[]): string {
  if (open.length === 0) return 'Every finding has a decision.'
  const blockers = open.filter((f) => f.blocksReadiness).length
  const things = `${open.length} ${open.length === 1 ? 'thing' : 'things'} to check.`
  if (blockers === 0) return things
  return `${things} ${blockers} ${blockers === 1 ? 'blocks' : 'block'} planning.`
}
