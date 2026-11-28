// shortcut: in-memory mock of the Api contract; replaced by httpApi when the backend lands.
// Owner after the first commit: Codex task S1 (event simulation, mutations, full fixture).
import type { Api, RunEvent, SiteSnapshot } from '../types'
import { demoSnapshot } from './fixture'

const sites = new Map<string, SiteSnapshot>([[demoSnapshot.site.id, structuredClone(demoSnapshot)]])
const listeners = new Map<string, Set<(e: RunEvent) => void>>()
const delay = <T>(v: T, ms = 150) => new Promise<T>((r) => setTimeout(() => r(v), ms))

function snap(siteId: string): SiteSnapshot {
  const s = sites.get(siteId)
  if (!s) throw new Error(`site not found: ${siteId}`)
  return s
}

const notImplemented = (name: string) => () => Promise.reject(new Error(`mockApi.${name} not implemented yet`))

export const mockApi: Api = {
  listSites: () => delay([...sites.values()].map((s) => s.site)),
  getSnapshot: (siteId) => delay(structuredClone(snap(siteId))),
  uploadEvidence: notImplemented('uploadEvidence'),
  startRun: notImplemented('startRun'),
  reviewAnswer: async (siteId, itemId, cmd) => {
    const s = snap(siteId)
    const a = s.answers[itemId]
    if (a) {
      if (cmd.action === 'accept') a.review = 'accepted'
      if (cmd.action === 'reject') a.review = 'rejected'
      if (cmd.action === 'correct') Object.assign(a, { value: cmd.value, review: 'corrected', status: 'filled' })
      s.revision += 1
      a.changedInRevision = s.revision
    }
    return delay(structuredClone(s))
  },
  actOnFinding: notImplemented('actOnFinding'),
  answerClarification: notImplemented('answerClarification'),
  createInvitation: (siteId) =>
    delay({ token: 'demo-invite', siteId, url: `${location.origin}/invite/demo-invite`, expiresAt: '2026-12-05T00:00:00Z' }),
  getInvitation: notImplemented('getInvitation'),
  submitInvitation: notImplemented('submitInvitation'),
  exportHandover: notImplemented('exportHandover'),
  subscribe: (siteId, _after, onEvent) => {
    const set = listeners.get(siteId) ?? new Set()
    set.add(onEvent)
    listeners.set(siteId, set)
    return () => set.delete(onEvent)
  },
}
