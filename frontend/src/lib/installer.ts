import { useQuery } from '@tanstack/react-query'
import { getJson, HTTP_MODE } from '@/api/http/client'
import type { Me } from '@/api/http/schema'

const DEMO: Me = { role: 'professional', display_name: 'Clara Consultant', email: 'consultant@demo.local' }

/** The one seeded installer (D27): live from /auth/me, the demo persona in mock mode. */
export function useInstaller(): Me | undefined {
  const { data } = useQuery({
    queryKey: ['installer-profile'],
    queryFn: () => (HTTP_MODE ? getJson<Me>('/auth/me') : Promise.resolve(DEMO)),
    staleTime: Infinity,
  })
  return data
}

export const firstName = (me?: Me) => me?.display_name?.split(' ')[0] ?? ''
export const initials = (me?: Me) =>
  (me?.display_name ?? '')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

export function greeting(now = new Date()) {
  const h = now.getHours()
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}
