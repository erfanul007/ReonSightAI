import { api } from '@/api'
import { getJson, HTTP_MODE, HttpError, postJson, sitePath } from '@/api/http/client'
import { commit, locked, snapshot } from '@/api/mock/store'
import type { AnswerValue, Clarification, SiteSnapshot } from '@/api/types'
import demo from './fixtures/transcript-2.promises.json'
import { countsOf, type PromiseLedger, type SpokenPromise, type SpokenReading } from './types'

/** Kept beside the shared `Api` on purpose: this feature drops into either frontend without touching it. */
export type PromisesApi = {
  getLedger(siteId: string): Promise<PromiseLedger>
  /** Asks the homeowner for a promised photo with the server's safe wording. */
  requestPhoto(siteId: string, promiseId: string): Promise<void>
}

type WireLedger = {
  consultant_speaker: string | null
  analysed: boolean
  counts: PromiseLedger['counts']
  promises: {
    id: string; source_id: string; segment: number; t_seconds: number; quote: string; medium: 'photo' | 'video'
    subject: string; rule: string | null; item_ids: string[]; item_title: string | null
    status: SpokenPromise['status']; kept_evidence: { evidence_id: string; source_id: string }[]; shots: number
    homeowner_safe: boolean; request_question: string | null; finding_id: string | null; clarification_id: string | null
    request_state: SpokenPromise['requestState']; homeowner_evidence: { evidence_id: string; source_id: string }[]
  }[]
  readings: {
    id: string; source_id: string; kind: SpokenReading['kind']; value: string; unit: string | null
    meter: string | null; segment: number; t_seconds: number; quote: string; check: SpokenReading['check']
    item_ids: string[]; checklist_value: string | null
  }[]
}

export const mapLedger = (w: WireLedger): PromiseLedger => ({
  consultantSpeaker: w.consultant_speaker,
  analysed: w.analysed,
  counts: w.counts,
  promises: w.promises.map((p) => ({
    id: p.id, sourceId: p.source_id, segment: p.segment, tSeconds: p.t_seconds, quote: p.quote, medium: p.medium,
    subject: p.subject, rule: p.rule, itemIds: p.item_ids, itemTitle: p.item_title, status: p.status,
    keptEvidence: p.kept_evidence.map((e) => ({ evidenceId: e.evidence_id, sourceId: e.source_id })),
    shots: p.shots, homeownerSafe: p.homeowner_safe, requestQuestion: p.request_question,
    findingId: p.finding_id, clarificationId: p.clarification_id, requestState: p.request_state,
    homeownerEvidence: p.homeowner_evidence.map((e) => ({ evidenceId: e.evidence_id, sourceId: e.source_id })),
  })),
  readings: w.readings.map((r) => ({
    id: r.id, sourceId: r.source_id, kind: r.kind, value: r.value, unit: r.unit, meter: r.meter,
    segment: r.segment, tSeconds: r.t_seconds, quote: r.quote, check: r.check, itemIds: r.item_ids,
    checklistValue: r.checklist_value,
  })),
})

const httpPromisesApi: PromisesApi = {
  async getLedger(siteId) {
    return mapLedger(await getJson<WireLedger>(sitePath(siteId) + '/promises'))
  },
  async requestPhoto(siteId, promiseId) {
    const send = async () => {
      const { revision } = await getJson<{ revision: number }>(sitePath(siteId))
      await postJson(sitePath(siteId) + '/promises/' + encodeURIComponent(promiseId) + ':request', {
        expected_revision: revision,
      })
    }
    try {
      await send()
    } catch (error) {
      // someone else changed the site between the two calls: read the revision again, once
      if (error instanceof HttpError && error.status === 409 && error.code === 'stale_revision') await send()
      else throw error
    }
  },
}

// ---- Demo replay: the real detector's output for the demo transcript, statuses from the replayed checklist ----

/** A request made from the ledger in the demo is a real mock clarification, so the homeowner's page shows it. */
const REQUEST_PREFIX = 'clr-promise-'

const slotEvidence = (value: AnswerValue | null | undefined) =>
  value?.type === 'image' ? Object.values(value.slots).flat() : []

const normalise = (text: string) => text.toUpperCase().replace(/[\s.\-/]/g, '')

/** The homeowner request behind each item, as the server's ledger finds it: through its finding's items. */
function homeownerRequests(snapshot: SiteSnapshot) {
  const byItem = new Map<string, Clarification>()
  for (const c of snapshot.clarifications) {
    if (c.respondent !== 'homeowner' || c.control.type !== 'upload' || !c.findingId) continue
    const finding = snapshot.findings.find((f) => f.id === c.findingId)
    for (const id of finding?.itemIds ?? []) byItem.set(id, c)
  }
  return byItem
}

export function demoLedger(snapshot: SiteSnapshot): PromiseLedger {
  const analysed = snapshot.run.status === 'completed' || snapshot.run.status === 'partial'
  const evidenceIds = new Set(snapshot.evidence.map((e) => e.id))
  const byItem = homeownerRequests(snapshot)
  const promises: SpokenPromise[] = demo.promises.map((p) => {
    const shown = p.itemIds.filter((id) => snapshot.answers[id] && snapshot.answers[id].applicability !== 'hidden')
    const kept = [...new Set(shown.flatMap((id) => slotEvidence(snapshot.answers[id]?.value)))]
    const status = shown.length === 0 ? 'noted' : kept.length > 0 ? 'kept' : analysed ? 'missing' : 'waiting'
    const open = status === 'missing' || status === 'waiting'
    const request =
      snapshot.clarifications.find((c) => c.id === REQUEST_PREFIX + p.id) ??
      shown.map((id) => byItem.get(id)).find(Boolean)
    const sent = request?.state === 'answered' && Array.isArray(request.answer) ? request.answer : []
    return {
      ...p,
      medium: p.medium as SpokenPromise['medium'],
      itemIds: shown,
      itemTitle: shown.length ? p.itemTitle : null,
      status,
      keptEvidence: kept.map((id) => ({ evidenceId: id, sourceId: evidenceIds.has(id) ? id : '?' })),
      homeownerSafe: open && p.requestQuestion !== null,
      requestQuestion: p.requestQuestion,
      findingId: null,
      clarificationId: request?.id ?? null,
      requestState: request ? (request.state === 'open' ? 'open' : request.state === 'answered' ? 'answered' : 'dismissed') : null,
      homeownerEvidence: sent.map((id) => ({ evidenceId: id, sourceId: evidenceIds.has(id) ? id : '?' })),
    }
  })
  const meterText = demo.meterNumberItemIds
    .map((id) => snapshot.answers[id]?.value)
    .flatMap((v) => (v?.type === 'text' && v.text ? [v.text] : []))
  const readings: SpokenReading[] = demo.readings.map((r) => {
    const base = { ...r, kind: r.kind as SpokenReading['kind'], itemIds: [], checklistValue: null }
    if (r.kind !== 'meter_number') return { ...base, check: 'info' }
    const hit = meterText.find((t) => normalise(t).includes(r.value))
    return hit
      ? { ...base, check: 'matches', checklistValue: hit }
      : { ...base, check: 'not_in_checklist' }
  })
  return { consultantSpeaker: demo.consultantSpeaker, analysed, counts: countsOf(promises), promises, readings }
}

const mockPromisesApi: PromisesApi = {
  async getLedger(siteId) {
    return demoLedger(await api.getSnapshot(siteId))
  },
  async requestPhoto(siteId, promiseId) {
    await locked(() => {
      const site = snapshot(siteId)
      const promise = demoLedger(site).promises.find((p) => p.id === promiseId)
      if (!promise) throw new HttpError(404, 'not_found', 'Not found.')
      if (promise.status === 'kept') throw new HttpError(409, 'already_kept', 'This photo is already in the visit.')
      if (!promise.homeownerSafe || !promise.requestQuestion) {
        throw new HttpError(422, 'unsafe_request', 'Only a professional can take this photo safely.')
      }
      if (promise.clarificationId) throw new HttpError(409, 'already_requested', 'The homeowner was already asked.')
      site.clarifications.push({
        id: REQUEST_PREFIX + promise.id,
        findingId: null,
        question: promise.requestQuestion,
        control: { type: 'upload', accept: 'photo' },
        respondent: 'homeowner',
        state: 'open',
      })
      commit(site, { kind: 'clarification.required', payload: { message: 'Asked the homeowner for a promised photo.' } })
    })
  },
}

export const promisesApi: PromisesApi = HTTP_MODE ? httpPromisesApi : mockPromisesApi
