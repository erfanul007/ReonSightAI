import { describe, expect, it } from 'vitest'
import type { RunEvent, SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { buildThread, pillState } from './templates'

const snap = (patch: Partial<SiteSnapshot> = {}): SiteSnapshot => ({ ...structuredClone(seedSnapshot), ...patch })
const ev = (cursor: number, kind: RunEvent['kind'], payload: RunEvent['payload'] = {}): RunEvent => ({
  cursor, kind, payload, siteId: 's', runId: 'r', revision: 1, at: '2026-11-29T10:00:00Z',
})

describe('assistant templates', () => {
  it('an empty site gets one greeting and no handover bubble', () => {
    const t = buildThread(snap({ evidence: [] }))
    expect(t).toHaveLength(1)
    expect(t[0].from).toBe('assistant')
  })

  it('a running analysis names the agent and the real progress', () => {
    const s = snap()
    s.run = { ...s.run, status: 'running', stage: 'extracting', processedSources: 3, totalSources: 9 }
    const working = buildThread(s).find((m) => m.id === 'working')
    expect(working?.eyebrow).toBe('Investigator · 3 of 9')
  })

  it('a blocker found live becomes one message; routine events add nothing', () => {
    const s = snap()
    const blocker = s.findings.find((f) => f.blocksReadiness)!
    s.run = { ...s.run, status: 'running', stage: 'analysing' }
    const quiet = buildThread(s, [ev(1, 'evidence.processed'), ev(2, 'analysis.started')])
    const loud = buildThread(s, [ev(3, 'finding.proposed', { findingId: blocker.id, stage: 'analysing' })])
    expect(loud.length).toBe(quiet.length + 1)
    expect(loud.some((m) => m.text.includes(blocker.title))).toBe(true)
  })

  it('after the run, the first open need carries a question card', () => {
    const s = snap()
    const need = buildThread(s).find((m) => m.card?.kind === 'need')
    expect(need).toBeDefined()
  })

  it('a failed run explains itself with a retry, and the pill says so', () => {
    const s = snap()
    s.run = { ...s.run, status: 'failed', error: 'The model did not answer in time.' }
    const failed = buildThread(s).find((m) => m.id === 'failed')
    expect(failed?.card?.kind).toBe('retry')
    expect(failed?.text.join('')).toContain('nothing was lost')
    expect(pillState(s).tone).toBe('coral')
  })

  it('open homeowner requests offer the SMS draft', () => {
    const s = snap()
    s.clarifications = [{ id: 'c1', findingId: null, question: 'Photo of the meter.', control: { type: 'upload', accept: 'photo' }, respondent: 'homeowner', state: 'open' }]
    expect(buildThread(s).some((m) => m.card?.kind === 'sms')).toBe(true)
  })
})
