import { afterEach, expect, it, vi } from 'vitest'
import fixture from './http/__fixtures__/events.json'
import type { RunEvent } from './http/schema'
import { subscribeToEvents } from './http/sse'

class MockEventSource extends EventTarget {
  static connections: MockEventSource[] = []
  readonly url: string
  readonly options: EventSourceInit
  onerror?: () => void
  close = vi.fn()

  constructor(url: string, options: EventSourceInit) {
    super()
    this.url = url
    this.options = options
    MockEventSource.connections.push(this)
  }

  send(row: RunEvent) {
    this.dispatchEvent(new MessageEvent(row.kind, { data: JSON.stringify(row), lastEventId: String(row.cursor) }))
  }
}

afterEach(() => {
  MockEventSource.connections.length = 0
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('maps all named RunEvent kinds and resumes from the last delivered cursor with backoff', () => {
  vi.stubGlobal('EventSource', MockEventSource)
  vi.useFakeTimers()
  const rows = fixture as RunEvent[]
  const site = rows[0].site_id
  const receive = vi.fn()
  const stop = subscribeToEvents((_, id) => id)(site, 30, receive)
  const [first] = MockEventSource.connections
  expect(first.url).toBe('/api/v1/sites/' + site + '/events?after=30')
  expect(first.options).toEqual({ withCredentials: true })
  first.dispatchEvent(new MessageEvent('analysis.started', { data: '{' }))
  rows.forEach((row) => first.send(row))
  first.send(rows[0])
  expect(receive.mock.calls.map(([event]) => event.kind)).toEqual(rows.map((row) => row.kind))
  expect(receive.mock.calls[1][0]).toMatchObject({
    siteId: site, runId: rows[1].run_id, at: rows[1].created_at, revision: 4, payload: { evidenceId: 'photo-07' },
  })
  expect(receive.mock.calls[3][0]).toMatchObject({ runId: '', payload: { findingId: rows[3].payload.finding_id } })
  expect(receive.mock.calls[4][0].payload).toMatchObject({ itemIds: ['radio', 'image'], stage: 'publishing' })
  expect(receive.mock.calls[7][0].payload).toMatchObject({ message: 'Analysis failed.' })

  first.onerror?.()
  expect(first.close).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(499)
  expect(MockEventSource.connections).toHaveLength(1)
  vi.advanceTimersByTime(1)
  const second = MockEventSource.connections[1]
  expect(second.url).toBe('/api/v1/sites/' + site + '/events?after=38')
  second.onerror?.()
  vi.advanceTimersByTime(999)
  expect(MockEventSource.connections).toHaveLength(2)
  stop()
  vi.runOnlyPendingTimers()
  expect(MockEventSource.connections).toHaveLength(2)
})

it('maps the backend clarification_id and singular item_id', async () => {
  const { mapRunEvent } = await import('./http/sse')
  const row = { ...(fixture as RunEvent[])[0], payload: { clarification_id: 'c-1', item_id: 'item-9' } } as RunEvent
  expect(mapRunEvent(row, (id) => id).payload).toMatchObject({ clarificationId: 'c-1', itemIds: ['item-9'] })
})

it('reads live run progress from the event stream (the backend run has no stage or counts)', async () => {
  const { trackProgress, withProgress } = await import('./http')
  const { seedSnapshot } = await import('@/test/seedSnapshot')
  const siteId = 'site-progress'
  const s = { ...seedSnapshot, site: { ...seedSnapshot.site, id: siteId },
    run: { ...seedSnapshot.run, id: 'run-9', status: 'running' as const, stage: null, processedSources: 0, totalSources: 0 } }
  const ev = (kind: RunEvent['kind'], evidenceId?: string) =>
    ({ cursor: 1, siteId, runId: 'run-9', revision: 1, kind, payload: { evidenceId }, at: '' }) as import('./types').RunEvent
  trackProgress(ev('analysis.started'))
  trackProgress(ev('evidence.processed', 'photo-01'))
  trackProgress(ev('evidence.processed', 'photo-01'))
  trackProgress(ev('evidence.processed', 'photo-02'))
  const run = withProgress(s).run
  expect(run).toMatchObject({ stage: 'extracting', processedSources: 2 })
  expect(run.totalSources).toBe(s.evidence.filter((e) => !e.derivedFrom).length)
  expect(withProgress({ ...s, run: { ...s.run, status: 'completed' } }).run.processedSources).toBe(0)
  // D45: an announced stage wins over one guessed from a later event's kind
  trackProgress({ ...ev('stage.started'), payload: { stage: 'verifying' } })
  trackProgress(ev('finding.proposed'))
  expect(withProgress(s).run.stage).toBe('verifying')
})
