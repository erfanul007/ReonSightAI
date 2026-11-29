import type { Clarification, Invitation, RunEvent, SiteSnapshot } from '../types'
import { recompute } from './checklist'
import { demoSnapshot, emptySnapshot } from './fixture'

const KEY = 'reonsight-mock:v1'
const HISTORY_LIMIT = 256

export type HomeownerJob = {
  siteId: string
  runId: string
  clarificationId: string
  sourceIds: string[]
  respondent: Clarification['respondent']
  updateLocation: boolean
  phase: 'processing' | 'published' | 'resolved'
}
type State = {
  version: number
  cursor: number
  sites: Record<string, SiteSnapshot>
  events: RunEvent[]
  homeownerJobs: Record<string, HomeownerJob>
  invitation?: Invitation
}
type Subscription = { siteId: string; cursor: number; onEvent: (event: RunEvent) => void }
type Notification = Pick<RunEvent, 'kind' | 'payload'>

const fresh = (previous?: State): State => ({
  version: previous?.version ?? 0,
  cursor: previous?.cursor ?? 0,
  sites: structuredClone({ [demoSnapshot.site.id]: demoSnapshot, [emptySnapshot.site.id]: emptySnapshot }),
  events: [],
  homeownerJobs: {},
})

let state = fresh()
const subscriptions = new Set<Subscription>()
const jobListeners = new Set<(job: HomeownerJob) => void>()
const channel = typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('reonsight-mock')
  : undefined

function readStorage(): State | undefined {
  try {
    const saved = globalThis.localStorage?.getItem(KEY)
    return saved ? JSON.parse(saved) as State : undefined
  } catch {
    return undefined
  }
}

function deliver(subscription: Subscription) {
  for (const event of state.events) {
    if (!subscriptions.has(subscription)) break
    if (event.siteId !== subscription.siteId || event.cursor <= subscription.cursor) continue
    subscription.cursor = event.cursor
    subscription.onEvent(structuredClone(event))
  }
}

function announceJobs() {
  for (const job of Object.values(state.homeownerJobs ?? {})) {
    for (const listener of jobListeners) listener(job)
  }
}

export function observeHomeownerJobs(listener: (job: HomeownerJob) => void) {
  jobListeners.add(listener)
  currentState()
  announceJobs()
}

function receive(incoming: State | undefined) {
  if (!incoming || incoming.version <= state.version) return
  state = incoming
  for (const subscription of subscriptions) deliver(subscription)
  announceJobs()
}

if (channel) channel.onmessage = (event: MessageEvent<State>) => receive(event.data)
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === KEY) receive(readStorage())
  })
}

export function currentState() {
  receive(readStorage())
  return state
}

function save() {
  state.version++
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(state))
  } catch {
    // In private or restricted contexts the current tab still works.
  }
  channel?.postMessage(state)
  for (const subscription of subscriptions) deliver(subscription)
  announceJobs()
}

export function locked<T>(work: () => T): Promise<T> {
  const locks = globalThis.navigator?.locks
  return locks ? locks.request(KEY, work) : Promise.resolve().then(work)
}

export function snapshot(siteId: string): SiteSnapshot {
  const { sites } = currentState()
  if (!Object.hasOwn(sites, siteId)) throw new Error(`404 Site not found: ${siteId}`)
  return sites[siteId]
}

export function commit(site: SiteSnapshot, ...notifications: Notification[]) {
  site.revision++
  site.site.lastUpdated = new Date().toISOString()
  recompute(site)
  for (const { kind, payload } of notifications) {
    state.events.push({
      cursor: ++state.cursor,
      siteId: site.site.id,
      runId: site.run.id,
      revision: site.revision,
      kind, payload, at: site.site.lastUpdated,
    })
  }
  state.events = state.events.slice(-HISTORY_LIMIT)
  save()
}

export function saveInvitation(invitation: Invitation) {
  currentState().invitation = invitation
  save()
}

export function resetDemo() {
  const previous = currentState()
  state = fresh(previous)
  const demo = state.sites[demoSnapshot.site.id]
  demo.revision = previous.sites[demo.site.id].revision
  commit(demo, { kind: 'analysis.completed', payload: { message: 'Demo reset.' } })
}

export function subscribe(siteId: string, afterCursor: number, onEvent: (event: RunEvent) => void) {
  currentState()
  const subscription = { siteId, cursor: afterCursor, onEvent }
  subscriptions.add(subscription)
  queueMicrotask(() => deliver(subscription))
  return () => { subscriptions.delete(subscription) }
}

/** Demo only: the Lindenweg visit as it arrives from site, evidence in and nothing analysed yet. */
export function unanalysedDemo() {
  const previous = currentState()
  state = fresh(previous)
  const demo = state.sites[demoSnapshot.site.id]
  demo.revision = previous.sites[demo.site.id].revision
  Object.assign(demo, { entities: [], findings: [], clarifications: [], answers: {} })
  for (const e of demo.evidence) e.processing = 'uploaded'
  demo.run = { id: 'run-0', status: 'idle', stage: null, processedSources: 0, totalSources: 0, startedAt: null, finishedAt: null }
  commit(demo)
}
