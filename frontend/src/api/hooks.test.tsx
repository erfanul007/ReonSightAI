import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { seedSnapshot } from '@/test/seedSnapshot'
import { api } from '.'
import { keys, useReviewAnswer } from './hooks'
import type { SiteSnapshot } from './types'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('keeps the newer snapshot when concurrent mutation responses arrive out of order', async () => {
  const siteId = seedSnapshot.site.id
  const key = keys.snapshot(siteId)
  const client = new QueryClient()
  client.setQueryData(key, seedSnapshot)
  const older = { ...seedSnapshot, revision: seedSnapshot.revision + 1 }
  const newer = { ...seedSnapshot, revision: seedSnapshot.revision + 2 }
  let publishOlder!: (snapshot: SiteSnapshot) => void
  const delayed = new Promise<SiteSnapshot>((resolve) => { publishOlder = resolve })
  vi.spyOn(api, 'reviewAnswer').mockReturnValueOnce(delayed).mockResolvedValueOnce(newer)
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const { result } = renderHook(() => useReviewAnswer(siteId), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })

  await act(async () => {
    const first = result.current.mutateAsync({ itemId: 'first', cmd: { action: 'accept' } })
    await result.current.mutateAsync({ itemId: 'second', cmd: { action: 'accept' } })
    expect(client.getQueryData<SiteSnapshot>(key)?.revision).toBe(newer.revision)
    publishOlder(older)
    await first
  })
  expect(client.getQueryData<SiteSnapshot>(key)?.revision).toBe(newer.revision)
  expect(invalidate.mock.calls.filter(([filter]) => filter?.queryKey?.join() === key.join())).toHaveLength(2)
})
