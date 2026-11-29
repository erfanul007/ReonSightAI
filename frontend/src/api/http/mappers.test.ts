import { describe, expect, it } from 'vitest'
import { mapRun } from './mappers'
import type * as Wire from './schema'

const run = (status: Wire.Run['status'], input_revision = 4): Wire.Run => ({
  id: 'r1', site_id: 's1', input_revision, mode: 'initial', status, model: null, model_calls: 0, error: null,
  created_at: '2026-11-29T00:00:00Z', started_at: null, finished_at: null,
})

describe('mapRun', () => {
  it('marks a finished run stale once evidence arrived after it', () => {
    expect(mapRun(run('completed', 4), 5).status).toBe('stale')
    expect(mapRun(run('partial', 4), 5).status).toBe('stale')
  })
  it('keeps a current run as it is', () => {
    expect(mapRun(run('completed', 5), 5).status).toBe('completed')
    expect(mapRun(run('failed', 4), 5).status).toBe('failed')
    expect(mapRun(run('queued', 4), 5).status).toBe('running')
    expect(mapRun(null, 5).status).toBe('idle')
  })
})
