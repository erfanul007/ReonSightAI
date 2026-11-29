import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { keys } from '@/api/hooks'
import type { RunEvent } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { useAssistantThread } from './useAssistantThread'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('restores from the snapshot, ignores replayed events, marks new ones live, and asks the copilot', async () => {
  const siteId = seedSnapshot.site.id
  let emit!: (e: RunEvent) => void
  vi.spyOn(api, 'subscribe').mockImplementation((_s, _c, onEvent) => {
    emit = onEvent
    return () => {}
  })
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(seedSnapshot)
  vi.spyOn(api, 'listFollowups').mockResolvedValue([])
  vi.spyOn(api, 'askCopilot').mockResolvedValue({ answer: 'A 1997 oil boiler.', citations: [], unknowns: [], actions: [] })
  const client = new QueryClient()
  client.setQueryData(keys.snapshot(siteId), seedSnapshot)
  const { result } = renderHook(() => useAssistantThread(siteId), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  const ids = () => result.current.messages.map((m) => m.id)
  expect(ids()).toEqual(['summary:run-1', 'blockers:run-1'])
  expect(result.current.messages.every((m) => !m.live)).toBe(true)

  const replay: RunEvent = { cursor: 1, siteId, runId: 'run-1', revision: 1, kind: 'analysis.completed', payload: {}, at: '' }
  act(() => emit(replay))
  expect(ids()).toHaveLength(2)

  await act(() => result.current.send("What's the boiler?"))
  await waitFor(() => expect(result.current.messages).toHaveLength(4))
  expect(result.current.messages.slice(2).map((m) => [m.from, m.text, m.live, m.card?.kind]))
    .toEqual([['user', "What's the boiler?", true, undefined], ['assistant', 'A 1997 oil boiler.', true, 'copilot']])
})

it('keeps the summary card on the revision it arrived with, so later edits never re-ask the copilot', async () => {
  const siteId = seedSnapshot.site.id
  vi.spyOn(api, 'subscribe').mockImplementation(() => () => {})
  const getSnapshot = vi.spyOn(api, 'getSnapshot').mockResolvedValue(seedSnapshot)
  vi.spyOn(api, 'listFollowups').mockResolvedValue([])
  const client = new QueryClient()
  client.setQueryData(keys.snapshot(siteId), seedSnapshot)
  const { result } = renderHook(() => useAssistantThread(siteId), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  const summaryRevision = () => result.current.messages.find((m) => m.card?.kind === 'summary')?.card
  expect(summaryRevision()).toEqual({ kind: 'summary', revision: seedSnapshot.revision })
  const edited = { ...seedSnapshot, revision: seedSnapshot.revision + 1 }
  getSnapshot.mockResolvedValue(edited)
  await act(() => client.invalidateQueries({ queryKey: keys.snapshot(siteId) }))
  await waitFor(() => expect(result.current.snapshot?.revision).toBe(edited.revision))
  expect(summaryRevision()).toEqual({ kind: 'summary', revision: seedSnapshot.revision })
})
