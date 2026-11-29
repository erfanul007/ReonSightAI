import { Pill } from '@/components/ui'
import type { SiteSnapshot } from '@/api/types'
import { plural, X1_COPY } from './templates'

export type PillTone = 'failed' | 'working' | 'needs' | 'stale' | 'start' | 'ready' | 'not-ready'
export type PillState = { tone: PillTone; label: string }

const DOT: Record<PillTone, string> = {
  failed: 'var(--color-coral)',
  working: 'var(--color-sun)',
  needs: 'var(--color-coral)',
  stale: 'var(--color-stone)',
  start: 'var(--color-stone)',
  ready: 'var(--color-leaf)',
  'not-ready': 'var(--color-sun)',
}

/** UI_UX §4: the pill mirrors the phase so a collapsed chat never hides a failure. Failure wins over everything. */
export function pillState(s: SiteSnapshot): PillState {
  const { run, readiness } = s
  if (run.status === 'failed') return { tone: 'failed', label: X1_COPY.failedLabel }
  if (run.status === 'running')
    return {
      tone: 'working',
      label: run.totalSources > 0
        ? `Looking at the evidence · ${run.processedSources} of ${run.totalSources}`
        : 'Looking at the evidence',
    }
  if (!s.evidence.length) return { tone: 'start', label: 'Waiting for evidence' }
  const blockers = s.findings.filter((f) => f.blocksReadiness && f.state === 'open').length
  const questions = s.clarifications.filter((c) => c.respondent === 'professional' && c.state === 'open').length
  // the same items the question stage walks through ("1 of N"): blockers, your questions, your other open findings
  const others = s.findings.filter((f) => !f.blocksReadiness && f.state === 'open' && f.actor !== 'homeowner').length
  const total = blockers + questions + others
  if (blockers + questions > 0)
    return {
      tone: 'needs',
      label: total === blockers ? plural(blockers, 'blocker') : `${plural(total, 'thing')} need${total === 1 ? 's' : ''} you`,
    }
  if (run.status === 'stale') return { tone: 'stale', label: 'New evidence not analysed yet' }
  if (run.status === 'idle') return { tone: 'start', label: `${plural(s.evidence.length, 'source')} ready to analyse` }
  if (readiness.ready) return { tone: 'ready', label: 'Ready' }
  return {
    tone: 'not-ready',
    label: readiness.missingRequired.length
      ? `Not yet · ${plural(readiness.missingRequired.length, 'required answer')} missing`
      : 'Not yet',
  }
}

export function TopPill({ snapshot, className }: { snapshot: SiteSnapshot; className?: string }) {
  const { tone, label } = pillState(snapshot)
  return (
    <Pill role="status" aria-live="polite" data-tone={tone} dot={DOT[tone]} className={className}>
      <span className="tabular">{label}</span>
    </Pill>
  )
}
