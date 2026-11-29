import { expect, it } from 'vitest'
import type { RunEvent } from '@/api/types'
import { activityLines, ago } from './activity'

const ev = (cursor: number, kind: RunEvent['kind'], payload: RunEvent['payload'] = {}): RunEvent =>
  ({ cursor, siteId: 's', runId: 'r', revision: 1, kind, payload, at: `2026-11-29T10:0${cursor}:00Z` })

it('lists what happened newest first and folds a burst into one row', () => {
  const lines = activityLines([
    ev(1, 'analysis.started'), ev(2, 'evidence.processed', { evidenceId: 'photo-01' }),
    ev(3, 'stage.started', { stage: 'analysing' }), ev(4, 'answer.published'), ev(5, 'answer.published'),
  ])
  expect(lines.map((l) => [l.text, l.count])).toEqual([
    ['Rig published an answer', 2], ['Tick · Filling the checklist', 1], ['Lens read photo-01', 1], ['Analysis started', 1],
  ])
  expect(lines[0].at).toBe('2026-11-29T10:05:00Z') // a folded row carries its latest time
})

it('says how long ago in plain words', () => {
  const now = Date.parse('2026-11-29T10:10:00Z')
  expect(ago('2026-11-29T10:09:40Z', now)).toBe('now')
  expect(ago('2026-11-29T10:07:00Z', now)).toBe('3 min ago')
  expect(ago('2026-11-29T08:10:00Z', now)).toBe('2 h ago')
})
