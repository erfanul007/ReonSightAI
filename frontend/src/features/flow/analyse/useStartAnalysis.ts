import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api'
import { keys } from '@/api/hooks'
import type { SiteSnapshot } from '@/api/types'

/**
 * Starts a run and puts the returned run straight into the cached snapshot, so the Analyse step never
 * flashes its "not started" state while the refetch is in flight. The snapshot stays the truth: it is
 * invalidated right after.
 */
export function useStartAnalysis(siteId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.startRun(siteId),
    onSuccess: (run) => {
      qc.setQueryData<SiteSnapshot>(keys.snapshot(siteId), (cached) => (cached ? { ...cached, run } : cached))
      void qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
      void qc.invalidateQueries({ queryKey: keys.sites })
    },
  })
}

/** "409 An analysis is already running." → "An analysis is already running." */
export function plainMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(/^\d{3}\s+/, '').trim() || 'Something went wrong.'
}
