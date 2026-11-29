import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api'
import { keys } from '@/api/hooks'
import { promisesApi } from './api'

export const promiseKeys = { ledger: (siteId: string) => ['promises', siteId] as const }

/** The ledger is derived state: every run event (new photo, published slot, finding) can change it. */
export function usePromiseLedger(siteId: string) {
  const qc = useQueryClient()
  useEffect(
    () => api.subscribe(siteId, 0, () => void qc.invalidateQueries({ queryKey: promiseKeys.ledger(siteId) })),
    [siteId, qc],
  )
  return useQuery({ queryKey: promiseKeys.ledger(siteId), queryFn: () => promisesApi.getLedger(siteId) })
}

export function useRequestPromisedPhoto(siteId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (promiseId: string) => promisesApi.requestPhoto(siteId, promiseId),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: promiseKeys.ledger(siteId) })
      void qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
    },
  })
}
