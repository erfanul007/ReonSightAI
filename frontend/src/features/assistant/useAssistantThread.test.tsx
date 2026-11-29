import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { keys } from '@/api/hooks'
import type { CopilotReply, RunEvent } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { X1_COPY } from './templates'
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
  vi.spyOn(api, 'askCopilot').mockResolvedValue({ answer: 'A 1997 oil boiler.', citations: [], unknowns: [], actions: [],
    suggestions: ['How old is it?'] })
  const client = new QueryClient()
  client.setQueryData(keys.snapshot(siteId), seedSnapshot)
  const { result } = renderHook(() => useAssistantThread(siteId), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  const ids = () => result.current.messages.map((m) => m.id)
  expect(ids()).toEqual(['summary:run-1', 'blockers:run-1'])
  expect(result.current.messages.every((m) => !m.live)).toBe(true)
  expect(result.current.suggestions[0]).toBe('What blocks planning?') // from the snapshot until the copilot answers

  const replay: RunEvent = { cursor: 1, siteId, runId: 'run-1', revision: 1, kind: 'analysis.completed', payload: {}, at: '' }
  act(() => emit(replay))
  expect(ids()).toHaveLength(2)

  await act(() => result.current.send("What's the boiler?"))
  await waitFor(() => expect(result.current.messages).toHaveLength(4))
  expect(result.current.messages.slice(2).map((m) => [m.from, m.text, m.live, m.card?.kind]))
    .toEqual([['user', "What's the boiler?", true, undefined], ['assistant', 'A 1997 oil boiler.', true, 'copilot']])
  expect(result.current.suggestions).toEqual(['How old is it?'])
})

it('asks what it heard; when nothing is heard it says so and asks nothing', async () => {
  const siteId = seedSnapshot.site.id
  vi.spyOn(api, 'subscribe').mockImplementation(() => () => {})
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(seedSnapshot)
  vi.spyOn(api, 'listFollowups').mockResolvedValue([])
  const heard = vi.spyOn(api, 'transcribeQuestion').mockResolvedValue('Why is the fuse a problem?')
  const ask = vi.spyOn(api, 'askCopilot').mockResolvedValue({ answer: 'It is 35 A.', citations: [], unknowns: [], actions: [], suggestions: [] })
  const client = new QueryClient()
  client.setQueryData(keys.snapshot(siteId), seedSnapshot)
  const { result } = renderHook(() => useAssistantThread(siteId), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  const tail = () => result.current.messages.slice(2).map((m) => [m.from, m.text])
  const audio = new File(['opus'], 'q.webm', { type: 'audio/webm' })

  await act(() => result.current.sendVoice(audio))
  await waitFor(() => expect(tail()).toEqual([['user', 'Why is the fuse a problem?'], ['assistant', 'It is 35 A.']]))
  expect(ask).toHaveBeenCalledWith(siteId, 'Why is the fuse a problem?', expect.any(Function))
  expect(result.current.suggestions[0]).toBe('What blocks planning?') // no follow-ups → back to the snapshot

  heard.mockRejectedValue(new Error('422'))
  await act(() => result.current.sendVoice(audio))
  await waitFor(() => expect(tail().at(-1)).toEqual(['assistant', X1_COPY.voiceNotHeard]))
  expect(ask).toHaveBeenCalledTimes(1)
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

it('says what it is doing while you wait: hearing, reading, then the topic it is thinking about', async () => {
  const siteId = seedSnapshot.site.id
  vi.spyOn(api, 'subscribe').mockImplementation(() => () => {})
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(seedSnapshot)
  vi.spyOn(api, 'listFollowups').mockResolvedValue([])
  let heard!: (text: string) => void
  vi.spyOn(api, 'transcribeQuestion').mockReturnValue(new Promise((resolve) => { heard = resolve }))
  let think!: (topic: string) => void
  let answer!: (reply: CopilotReply) => void
  vi.spyOn(api, 'askCopilot').mockImplementation((_site, _question, onThinking) => {
    think = onThinking!
    return new Promise((resolve) => { answer = resolve })
  })
  const client = new QueryClient()
  client.setQueryData(keys.snapshot(siteId), seedSnapshot)
  const { result } = renderHook(() => useAssistantThread(siteId), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  expect(result.current.working).toBeNull()

  act(() => void result.current.sendVoice(new File(['opus'], 'q.webm')))
  await waitFor(() => expect(result.current.working).toBe(X1_COPY.hearing))
  act(() => heard('Is the roof ready?'))
  await waitFor(() => expect(result.current.working).toBe(X1_COPY.reading))
  act(() => think('Checking the roof evidence'))
  expect(result.current.working).toBe('Checking the roof evidence…')
  await act(async () => answer({ answer: 'Not yet.', citations: [], unknowns: [], actions: [], suggestions: [] }))
  await waitFor(() => expect(result.current.working).toBeNull())
})
