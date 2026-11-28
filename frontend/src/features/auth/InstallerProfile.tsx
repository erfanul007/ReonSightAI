import { useQuery } from '@tanstack/react-query'
import { getJson, HTTP_MODE } from '@/api/http/client'
import type { Me } from '@/api/http/schema'

const DEMO_INSTALLER: Me = { role: 'professional', display_name: 'Clara Consultant', email: 'consultant@demo.local' }

export function InstallerProfile() {
  return HTTP_MODE ? <LiveInstallerProfile /> : <ProfileMenu user={DEMO_INSTALLER} />
}

function LiveInstallerProfile() {
  const { data: user } = useQuery({ queryKey: ['installer-profile'], queryFn: () => getJson<Me>('/auth/me') })
  return user ? <ProfileMenu user={user} /> : null
}

function ProfileMenu({ user }: { user: Me }) {
  if (user.role !== 'professional') return null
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
