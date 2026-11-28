import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '.'
import type { FindingCommand, ReviewCommand, RunEvent, SiteSnapshot } from './types'

export const keys = {
  sites: ['sites'] as const,
  snapshot: (siteId: string) => ['snapshot', siteId] as const,
}

export const useSites = () => useQuery({ queryKey: keys.sites, queryFn: api.listSites })

export const useSnapshot = (siteId: string) =>
  useQuery({ queryKey: keys.snapshot(siteId), queryFn: () => api.getSnapshot(siteId) })

/** Events are notifications; the snapshot is the truth, so every event refetches it. */
export function useRunEvents(siteId: string, onEvent?: (e: RunEvent) => void) {
  const qc = useQueryClient()
  useEffect(
    () =>
      api.subscribe(siteId, 0, (e) => {
        onEvent?.(e)
        qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
      }),
    [siteId, qc, onEvent],
  )
}

function useSnapshotMutation<V>(siteId: string, fn: (v: V, revision: number) => Promise<SiteSnapshot>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: V) => fn(v, qc.getQueryData<SiteSnapshot>(keys.snapshot(siteId))?.revision ?? 0),
    onSuccess: (s) => qc.setQueryData(keys.snapshot(siteId), s),
  })
}

export const useReviewAnswer = (siteId: string) =>
  useSnapshotMutation(siteId, (v: { itemId: string; cmd: ReviewCommand }, rev) =>
    api.reviewAnswer(siteId, v.itemId, v.cmd, rev),
  )

export const useFindingAction = (siteId: string) =>
  useSnapshotMutation(siteId, (v: { findingId: string; cmd: FindingCommand }, rev) =>
    api.actOnFinding(siteId, v.findingId, v.cmd, rev),
  )
