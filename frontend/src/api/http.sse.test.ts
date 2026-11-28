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
