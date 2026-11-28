import { getJson, postJson } from './client'
import type { Me } from './schema'

const knownSites = new Map<string, string>()
const acceptances = new Map<string, Promise<string>>()

async function storageKey(token: string) {
  // The acceptance marker carries no reusable link token or cookie.
  if (!crypto.subtle) return undefined
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return 'reonsight:invite:' + Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function accept(token: string): Promise<string> {
  const key = await storageKey(token)
  const savedSite = key ? sessionStorage.getItem(key) : null
  const known = knownSites.get(token) ?? savedSite
  if (!known) {
    const accepted = await postJson<Me>('/invites/' + encodeURIComponent(token) + '/accept')
    if (accepted.role !== 'homeowner' || !accepted.site_id) {
      throw new Error('The backend did not return a homeowner session.')
    }
    knownSites.set(token, accepted.site_id)
    if (key) sessionStorage.setItem(key, accepted.site_id)
  }

  const expectedSite = known ?? knownSites.get(token)
  const me = await getJson<Me>('/auth/me')
  if (me.role !== 'homeowner' || !me.site_id || me.site_id !== expectedSite) {
    throw new Error('This invitation is no longer the active homeowner session.')
  }
  return me.site_id
}

export async function invitedSite(token: string): Promise<string> {
  const pending = acceptances.get(token)
  if (pending) return pending
  const acceptance = accept(token)
  acceptances.set(token, acceptance)
  try {
    return await acceptance
  } finally {
    acceptances.delete(token)
  }
}
