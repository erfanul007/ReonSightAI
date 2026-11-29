import { useSyncExternalStore } from 'react'

const QUERY = '(max-width: 767px)'
const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : null)

/** Decision 8: below 768 px the site renders as the P2 pocket. False without `matchMedia` (SSR, plain jsdom). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const m = media()
      m?.addEventListener('change', onChange)
      return () => m?.removeEventListener('change', onChange)
    },
    () => media()?.matches ?? false,
    () => false,
  )
}
