import type { SiteSnapshot } from '@/api/types'

export type SitePhase = 'start' | 'working' | 'needs-you' | 'report'
export type SiteOverlay = 'failed' | 'stale' | null

/**
 * Spec phase rule (2026-11-29-ui-redesign, Assumptions). An `idle` run with evidence is still `start`: nothing has
 * been analysed, so there is no report to show yet (matches the pill's "n sources ready to analyse").
 */
export function sitePhase(s: SiteSnapshot): SitePhase {
  if (!s.evidence.length || s.run.status === 'idle') return 'start'
  if (s.run.status === 'running') return 'working'
  const blockers = s.findings.some((f) => f.blocksReadiness && f.state === 'open')
  const questions = s.clarifications.some((c) => c.respondent === 'professional' && c.state === 'open')
  return blockers || questions ? 'needs-you' : 'report'
}

/** X1: a failed or stale run greys the current phase's canvas; it never changes the phase. */
export const overlay = (s: SiteSnapshot): SiteOverlay =>
  s.run.status === 'failed' || s.run.status === 'stale' ? s.run.status : null

/** The assistant offers "Start" when there is evidence nothing has analysed yet. */
export const canStart = (s: SiteSnapshot) => s.evidence.length > 0 && (s.run.status === 'idle' || s.run.status === 'stale')
