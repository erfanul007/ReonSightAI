import { useQuery } from '@tanstack/react-query'
import { getJson } from '@/api/http/client'
import type { Me } from '@/api/http/schema'

export function InstallerProfile() {
  const { data: user } = useQuery({
    queryKey: ['installer-profile'],
    queryFn: () => getJson<Me>('/auth/me'),
    initialData: import.meta.env.VITE_API_MODE === 'http' ? undefined : {
      role: 'professional' as const, display_name: 'Clara Consultant', email: 'consultant@demo.local',
    },
    enabled: import.meta.env.VITE_API_MODE === 'http',
  })
  if (!user || user.role !== 'professional') return null
  return (
    <details className="relative text-sm">
      <summary className="cursor-pointer rounded-md px-2 py-1">{user.display_name}</summary>
      <div className="absolute right-0 z-20 mt-1 rounded-md border border-border bg-surface p-3 shadow-sm">
        <div className="font-medium">Installer</div>
        <div>{user.email}</div>
      </div>
    </details>
  )
}
