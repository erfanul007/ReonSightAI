import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 767px)'

/** Below 768 px the site renders as the P2 assistant pocket (spec decision 8). */
export function useIsPhone() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia?.(QUERY)
      m?.addEventListener('change', cb)
      return () => m?.removeEventListener('change', cb)
    },
    () => window.matchMedia?.(QUERY).matches ?? false,
    () => false,
  )
}
