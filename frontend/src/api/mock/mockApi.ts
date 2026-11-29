import type {
  A2uiComponent, A2uiMessage, Api, Clarification, ClarificationControl, ClarificationDraft, CopilotAction, Evidence, EvidenceRef,
  ExternalReference, Followup, Invitation, SiteSnapshot, Visit, Zone,
} from '../types'
import { answerableItems, validValue } from './checklist'
import { missing } from './demoAnswers'
import { datasetPhoto, homeownerPhotoId } from './demoEvidence'
import { demoSnapshot, emptySnapshot, FUSE_CLARIFICATION, HP_CLARIFICATION, HP_FINDING } from './fixture'
import { PHOTO_FILES } from './photos'
import { pause, replay, replayHomeowner, runFor, startNotification } from './replay'
import { commit, currentState, locked, observeHomeownerJobs, saveFollowups, saveInvitation, snapshot, subscribe } from './store'
import { prepareUpload, restoreUpload } from './uploads'

export { resetDemo } from './store'

const TOKEN = 'demo-invite'
const latency = (ms = 150) => pause(ms)
const now = () => new Date().toISOString()

async function publicSnapshot(site: SiteSnapshot) {
  const copy = structuredClone(site)
  await Promise.all(copy.evidence.map(async (entry) => {
    if (!entry.url?.startsWith('blob:')) return
    const url = await restoreUpload(entry.url)
    if (entry.thumbUrl === entry.url) entry.thumbUrl = url
    entry.url = url
  }))
  return copy
}

function expectRevision(site: SiteSnapshot, revision: number) {
  if (site.revision !== revision) throw new Error(`409 Snapshot changed. Expected revision ${revision}, found ${site.revision}.`)
}

function ensureAvailable(site: SiteSnapshot) {
  if (site.run.status === 'running' && Date.now() - Date.parse(site.site.lastUpdated) < 45_000) {
    throw new Error('409 An analysis is already running.')
  }
}

function nextEvidenceId(site: SiteSnapshot, kind: 'photo' | 'video' | 'transcript' | 'note') {
  const reserved = kind === 'photo' ? Object.keys(PHOTO_FILES) : []
  let highest = 0
  for (const id of [...reserved, ...site.evidence.map((item) => item.id)]) {
    if (id.startsWith(`${kind}-`)) highest = Math.max(highest, Number(id.slice(kind.length + 1)) || 0)
  }
  return `${kind}-${String(highest + 1).padStart(kind === 'transcript' ? 1 : 2, '0')}`
}

type PendingFile = { kind: 'photo' | 'video'; label: string; url: string }

async function filesForUpload(files: File[], accepts: 'photo' | 'video' | 'both' = 'both'): Promise<PendingFile[]> {
  const described = files.map((file) => {
    const mediaType = file.type.split('/')[0] || (
      /\.(jpe?g|png|gif|webp|heic|heif|avif)$/i.test(file.name) ? 'image' :
      /\.(mp4|mov|webm|m4v)$/i.test(file.name) ? 'video' : ''
    )
    const kind: PendingFile['kind'] | null = mediaType === 'image' ? 'photo' : mediaType === 'video' ? 'video' : null
    if (!kind || (accepts !== 'both' && accepts !== kind)) throw new Error('400 Unsupported evidence file type.')
    return { file, kind }
  })
  return Promise.all(described.map(async ({ file, kind }) => ({ kind, label: file.name, url: await prepareUpload(file) })))
}

function addFiles(site: SiteSnapshot, files: PendingFile[], contributor: Evidence['contributor'], area: Evidence['area']) {
  return files.map(({ kind, label, url }) => {
    const entry: Evidence = {
      id: nextEvidenceId(site, kind), kind, label, url, area, contributor, processing: 'uploaded', addedAt: now(),
      ...(kind === 'photo' ? { thumbUrl: url } : {}),
    }
    site.evidence.push(entry)
    return entry
  })
}

function addText(site: SiteSnapshot, input: { kind: 'note' | 'transcript'; text: string }) {
  const text = input.text.trim()
  if (!text) throw new Error('400 Evidence text is empty.')
  const entry: Evidence = {
    id: nextEvidenceId(site, input.kind), kind: input.kind,
    label: input.kind === 'transcript' ? 'Uploaded transcript' : 'Visit note', area: null,
    contributor: 'professional', processing: 'uploaded', addedAt: now(), text,
  }
  if (input.kind === 'transcript') {
    entry.segments = [{ index: 0, timeSeconds: 0, speaker: 'Unknown', role: 'unknown', text }]
  }
  site.evidence.push(entry)
  return entry
}

function invitationFor(siteId: string): Invitation {
  const origin = typeof location === 'undefined' ? '' : location.origin
  return { token: TOKEN, siteId, url: `${origin}/invite/${TOKEN}`, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() }
}

function siteForToken(token: string) {
  if (token !== TOKEN) throw new Error('404 Invitation not found.')
  const invitation = currentState().invitation
  if (invitation && Date.parse(invitation.expiresAt) <= Date.now()) throw new Error('404 Invitation expired.')
  return snapshot(invitation?.siteId ?? demoSnapshot.site.id)
}

function openRequest(site: SiteSnapshot, id: string, respondent?: Clarification['respondent']) {
  const request = site.clarifications.find((entry) => entry.id === id && (!respondent || entry.respondent === respondent))
  if (!request) throw new Error('404 Clarification not found.')
  if (request.state !== 'open') throw new Error('409 This clarification is already closed.')
  return request
}

function recordAnswer(site: SiteSnapshot, request: Clarification, answer: string | string[]) {
  if (answer === 'unknown') {
    request.state = 'unknown'
    request.answer = undefined
    return
  }
  switch (request.control.type) {
    case 'upload':
      if (!Array.isArray(answer) || !answer.length) throw new Error('400 Attach evidence to answer this request.')
      for (const id of answer) {
        const evidence = site.evidence.find((entry) => entry.id === id)
        const accepted = request.control.accept
        if (!evidence || !['photo', 'video'].includes(evidence.kind) || (accepted !== 'both' && accepted !== evidence.kind)) {
          throw new Error('400 Evidence does not match the requested media type.')
        }
      }
      break
    case 'choice':
      if (typeof answer !== 'string' || !request.control.options.includes(answer)) throw new Error('400 Choose a listed answer.')
      break
    case 'number':
      if (typeof answer !== 'string' || !answer.trim() || !Number.isFinite(Number(answer))) throw new Error('400 Enter a number.')
      if (request.id === FUSE_CLARIFICATION && Number(answer) <= 0) throw new Error('400 Fuse rating must be positive.')
      break
    case 'text':
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('400 Enter an answer.')
      break
  }
  request.state = 'answered'
  request.answer = Array.isArray(answer) ? [...answer] : answer.trim()
}

function resolveAnsweredGap(site: SiteSnapshot, request: Clarification) {
  const finding = site.findings.find((entry) => entry.id === request.findingId)
  if (request.state !== 'answered' || finding?.state !== 'open' || finding.kind !== 'gap') return
  if (request.id === FUSE_CLARIFICATION) {
    const entry: Evidence = {
      id: nextEvidenceId(site, 'note'), kind: 'human', label: 'Verified main fuse rating', area: 'electrical',
      contributor: 'professional', processing: 'processed', text: `${request.answer} A`, addedAt: now(),
    }
    site.evidence.push(entry)
    const evidence: EvidenceRef[] = [{ evidenceId: entry.id, sourceKind: 'confirmed' }]
    finding.evidence.push(...evidence)
    const service = site.entities.find((entity) => entity.id === 'ent-service')
    const rating = service?.assertions.find((assertion) => assertion.key === 'main_fuse_a')
    if (rating) Object.assign(rating, { value: entry.text, sourceKind: 'confirmed', confidence: 1, evidence })
  }
  if (Array.isArray(request.answer)) {
    finding.evidence.push(...request.answer.map((evidenceId) => ({ evidenceId, sourceKind: 'seen' as const })))
  }
  const unit = request.control.type === 'number' ? ` ${request.control.unit}` : ''
  finding.state = 'resolved'
  finding.resolution = {
    by: request.respondent, at: now(),
    note: Array.isArray(request.answer) ? 'Requested evidence supplied.' : `Answer recorded: ${request.answer}${unit}`,
  }
  return true
}

function queueHomeownerRun(site: SiteSnapshot, request: Clarification, sources: Evidence[]) {
  for (const source of sources) source.processing = 'processing'
  site.run = runFor(site, sources.length)
  const siteId = site.site.id
  currentState().homeownerJobs[siteId] = {
    siteId, runId: site.run.id, clarificationId: request.id, phase: 'processing',
    sourceIds: sources.map((entry) => entry.id), respondent: request.respondent, updateLocation: request.findingId === HP_FINDING,
  }
  commit(site, startNotification(site.run))
}

function controlFor(draft: ClarificationDraft): ClarificationControl {
  switch (draft.kind) {
    case 'request_photo': return { type: 'upload', accept: 'photo' }
    case 'single_choice':
    case 'multiple_choice': return { type: 'choice', options: [...draft.options] }
    case 'measurement': return { type: 'number', unit: draft.unit ?? '' }
    default: return { type: 'text' }
  }
}

// Same rule as the backend: the zone the finding's entities agree on, else null.
function zoneFor(site: SiteSnapshot, findingId: string | null): Zone | null {
  const ids = site.findings.find((entry) => entry.id === findingId)?.entityIds ?? []
  const zones = new Set(site.entities.filter((entity) => ids.includes(entity.id)).map((entity) => entity.zone))
  return zones.size === 1 ? [...zones][0] : null
}

const followupsOf = (siteId: string) => currentState().followups?.[siteId] ?? []

// Any open workspace can continue the short run if the invite window closes after submitting.
const activeJobs = new Set<string>()
observeHomeownerJobs((job) => {
  if (activeJobs.has(job.runId)) return
  activeJobs.add(job.runId)
  void replayHomeowner(job, (site) => {
    const request = site.clarifications.find((entry) => entry.id === job.clarificationId)
    return request && resolveAnsweredGap(site, request) ? request.findingId : undefined
  }).finally(() => { activeJobs.delete(job.runId) })
})

const mockVisits = new Map<string, Visit[]>()

/** Mirrors `backend/src/reonsight/collaboration/a2ui.py` for mock mode. */
function buildMockA2ui(q: Clarification): A2uiMessage[] {
  const surface = `clarification-${q.id}`
  const components: A2uiComponent[] = [{ id: 'question', component: 'Text', text: q.question }]
  const children = ['question']
  const submitCtx = { clarification_id: q.id, choice_ids: { path: '/choice_ids' }, text: { path: '/text' }, unknown: false }
  if (q.control.type === 'choice') {
    components.push({
      id: 'input', component: 'ChoicePicker', variant: 'mutuallyExclusive',
      options: q.control.options.map((o) => ({ label: o, value: o })), value: { path: '/choice_ids' },
    })
  } else if (q.control.type === 'number') {
    components.push({
      id: 'input', component: 'TextField', label: q.control.unit ? `Value (${q.control.unit})` : 'Value',
      value: { path: '/text' }, variant: 'number',
    })
  } else if (q.control.type === 'upload') {
    components.push(
      { id: 'input_label', component: 'Text', text: 'Add photo' },
      { id: 'input', component: 'Button', child: 'input_label', variant: 'primary', action: { event: { name: 'upload_photo', context: { clarification_id: q.id } } } },
    )
  } else {
    components.push({ id: 'input', component: 'TextField', label: 'Answer', value: { path: '/text' }, variant: 'longText' })
  }
  children.push('input')
  if (q.control.type !== 'upload') {
    components.push(
      { id: 'submit_label', component: 'Text', text: 'Send' },
      { id: 'submit', component: 'Button', child: 'submit_label', variant: 'primary', action: { event: { name: 'submit_response', context: submitCtx } } },
    )
    children.push('submit')
  }
  components.push(
    { id: 'unknown_label', component: 'Text', text: "I don't know" },
    { id: 'unknown', component: 'Button', child: 'unknown_label', variant: 'borderless', action: { event: { name: 'submit_response', context: { clarification_id: q.id, choice_ids: [], text: null, unknown: true } } } },
  )
  children.push('unknown')
  components.unshift({ id: 'root', component: 'Column', children })
  return [
    { version: 'v0.9', createSurface: { surfaceId: surface, catalogId: 'https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json' } },
    { version: 'v0.9', updateComponents: { surfaceId: surface, components } },
    { version: 'v0.9', updateDataModel: { surfaceId: surface, path: '/', value: { choice_ids: [], text: '' } } },
  ]
}

export const mockApi: Api = {
  async createSite(input) {
    await latency()
    return locked(() => {
      const state = currentState()
      const id = `site-${Object.keys(state.sites).length + 1}-${Date.now().toString(36)}`
      const site = structuredClone(emptySnapshot)
      site.site = { ...site.site, id, name: input.name, address: input.address, lastUpdated: new Date().toISOString() }
      state.sites[id] = site
      commit(site)
      return structuredClone(site.site)
    })
  },

  async listSites() {
    await latency()
    return structuredClone(Object.values(currentState().sites).map((site) => site.site))
  },

  async getSnapshot(siteId) {
    await latency()
    return publicSnapshot(snapshot(siteId))
  },

  async uploadEvidence(siteId, input) {
    await latency(220)
    snapshot(siteId)
    // a transcript (.json) or note (.txt/.md) file is text evidence, as on the backend
    const isText = (f: File) => /\.(json|txt|md)$/i.test(f.name)
    const texts = Array.isArray(input)
      ? await Promise.all(input.filter(isText).map(async (f) => ({ kind: /\.json$/i.test(f.name) ? 'transcript' as const : 'note' as const, text: await f.text() })))
      : [input]
    const files = Array.isArray(input) ? await filesForUpload(input.filter((f) => !isText(f))) : []
    return locked(() => {
      const site = snapshot(siteId)
      const entries = [...addFiles(site, files, 'professional', null), ...texts.map((t) => addText(site, t))]
      if (entries.length) commit(site)
      return structuredClone(entries)
    })
  },

  async startRun(siteId) {
    await latency(180)
    return locked(() => {
      const site = snapshot(siteId)
      ensureAvailable(site)
      const previous = structuredClone(site)
      delete currentState().homeownerJobs[siteId]
      for (const entry of site.evidence) entry.processing = 'processing'
      site.run = runFor(site, site.evidence.length)
      commit(site, startNotification(site.run))
      void replay(siteId, site.run.id, previous)
      return structuredClone(site.run)
    })
  },

  async reviewAnswer(siteId, itemId, cmd, expectedRevision) {
    await latency(140)
    return locked(() => {
      const site = snapshot(siteId)
      expectRevision(site, expectedRevision)
      const item = answerableItems.find((entry) => entry.id === itemId)
      if (!item) throw new Error('404 Reviewable checklist item not found.')
      const existing = site.answers[itemId]
      if (cmd.action !== 'correct' && !existing) throw new Error('404 Answer not found.')
      const answer = existing ?? missing(itemId, 'Enter an answer.')
      const revision = site.revision + 1
      if (cmd.action === 'correct') {
        if (!validValue(item, cmd.value, site)) throw new Error('400 Invalid value for this checklist item.')
        answer.history = [
          ...(answer.history ?? [{ revision: answer.changedInRevision, value: answer.value, by: 'copilot', at: site.site.lastUpdated }]),
          { revision, value: structuredClone(cmd.value), by: 'professional', at: now() },
        ]
        answer.value = structuredClone(cmd.value)
        answer.review = 'corrected'
        answer.status = 'filled'
        answer.confidence = 1
        answer.reason = cmd.note?.trim() || 'Corrected by the professional.'
        delete answer.nextStep
      } else {
        answer.review = cmd.action === 'accept' ? 'accepted' : 'rejected'
        if (cmd.action === 'reject' && cmd.note?.trim()) answer.nextStep = cmd.note.trim()
      }
      answer.changedInRevision = revision
      site.answers[itemId] = answer
      commit(site, { kind: 'answer.published', payload: { itemIds: [itemId] } })
      return publicSnapshot(site)
    })
  },

  async actOnFinding(siteId, findingId, cmd, expectedRevision) {
    await latency(150)
    return locked(() => {
      const site = snapshot(siteId)
      expectRevision(site, expectedRevision)
      const finding = site.findings.find((entry) => entry.id === findingId)
      if (!finding) throw new Error('404 Finding not found.')
      if (cmd.action === 'request_evidence') {
        site.clarifications.push({
          ...structuredClone(cmd.clarification), id: `clr-${site.revision + 1}`, findingId, state: 'open', answer: undefined,
        })
        commit(site, { kind: 'clarification.required', payload: { findingId } })
      } else {
        const note = cmd.note?.trim()
        if (cmd.action === 'dismiss' && !note) throw new Error('400 A dismissal note is required.')
        finding.state = cmd.action === 'accept' ? 'accepted' : 'dismissed'
        finding.resolution = { by: 'professional', at: now(), note: note || 'Reviewed and accepted.' }
        commit(site, { kind: 'finding.reviewed', payload: { findingId } })
      }
      return publicSnapshot(site)
    })
  },

  async answerClarification(siteId, clarificationId, answer) {
    await latency(170)
    return locked(() => {
      const site = snapshot(siteId)
      const request = openRequest(site, clarificationId)
      if (request.findingId === HP_FINDING && Array.isArray(answer)) ensureAvailable(site)
      recordAnswer(site, request, answer)
      if (request.findingId === HP_FINDING && Array.isArray(request.answer)) {
        const sources = site.evidence.filter((entry) => request.answer?.includes(entry.id))
        queueHomeownerRun(site, request, sources)
      } else {
        resolveAnsweredGap(site, request)
        commit(site, ...(request.findingId ? [{ kind: 'finding.reviewed' as const, payload: { findingId: request.findingId } }] : []))
      }
      return publicSnapshot(site)
    })
  },

  async createInvitation(siteId) {
    await latency()
    return locked(() => {
      snapshot(siteId)
      const invitation = invitationFor(siteId)
      saveInvitation(invitation)
      return invitation
    })
  },

  async asProfessional() {}, // the mock has no session

  async getInvitation(token) {
    await latency(110)
    const site = siteForToken(token)
    return {
      siteId: site.site.id,
      siteName: site.site.name,
      askedBy: site.site.isDemo ? 'Clara Consultant' : 'Your installer',
      // open and answered ones, like the backend (spec D6c: "Sent" vs "Confirmed")
      requests: structuredClone(site.clarifications.filter((request) => request.respondent === 'homeowner')),
    }
  },

  async submitInvitation(token, clarificationId, answer) {
    await latency(240)
    const initial = siteForToken(token)
    const initialRequest = openRequest(initial, clarificationId, 'homeowner')
    const upload = Array.isArray(answer)
    if (upload && initialRequest.control.type !== 'upload') throw new Error('400 This request does not accept files.')
    if (!upload && initialRequest.control.type === 'upload' && answer !== 'unknown') throw new Error('400 Attach a file for this request.')
    const files = upload && initialRequest.control.type === 'upload' ? await filesForUpload(answer, initialRequest.control.accept) : []
    await locked(() => {
      const site = siteForToken(token)
      const request = openRequest(site, clarificationId, 'homeowner')
      if (!upload) {
        recordAnswer(site, request, answer)
        resolveAnsweredGap(site, request)
        const notifications = request.findingId ? [{ kind: 'finding.reviewed' as const, payload: { findingId: request.findingId } }] : []
        commit(site, ...notifications)
        return
      }
      ensureAvailable(site)
      const demoPhoto = site.site.isDemo && request.id === HP_CLARIFICATION && files.length === 0
      if (!demoPhoto && files.length === 0) throw new Error('400 Attach evidence to answer this request.')
      const area = site.findings.find((finding) => finding.id === request.findingId)?.area ?? null
      const entries = demoPhoto ? [datasetPhoto(homeownerPhotoId, {
        id: site.evidence.some((entry) => entry.id === homeownerPhotoId) ? nextEvidenceId(site, 'photo') : homeownerPhotoId,
        addedAt: now(), contributor: 'homeowner',
      })] : addFiles(site, files, 'homeowner', area)
      if (demoPhoto) site.evidence.push(...entries)
      recordAnswer(site, request, entries.map((entry) => entry.id))
      queueHomeownerRun(site, request, entries)
    })
  },

  async exportHandover(siteId) {
    await latency(180)
    const site = snapshot(siteId)
    const evidence = site.evidence.map(({ id, kind, label, contributor, url, derivedFrom, keyframes, segments }) => ({
      id, kind, label, contributor,
      locators: {
        url, derivedFrom, keyframes,
        segments: segments?.map(({ index, timeSeconds }) => ({ segmentIndex: index, timeSeconds })),
      },
    }))
    return new Blob([JSON.stringify({
      draft: true, approved: false,
      checklist: site.checklist, answers: site.answers, evidence, findings: site.findings, readiness: site.readiness,
      revision: site.revision, exportedAt: now(),
    }, null, 2)], { type: 'application/json' })
  },

  async approveHandover(siteId, expectedRevision) {
    await latency(150)
    const site = snapshot(siteId)
    expectRevision(site, expectedRevision)
    if (!site.readiness.ready) throw new Error('409 Resolve the blocking findings first.')
    return { id: `handover-${site.revision}`, revision: site.revision }
  },

  async askCopilot(siteId, question, onThinking) {
    for (const topic of ['Reading the site', 'Checking the evidence', 'Writing the answer']) {
      onThinking?.(topic)
      await latency(250)
    }
    const site = snapshot(siteId)
    const open = site.findings.filter((entry) => entry.state === 'open')
    const words = question.toLowerCase().match(/[a-zäöüß]{5,}/g) ?? []
    const score = (entry: (typeof open)[number]) => {
      const text = `${entry.title} ${entry.whyItMatters} ${entry.nextStep}`.toLowerCase()
      return words.filter((word) => text.includes(word)).length
    }
    const best = [...open].sort((a, b) => score(b) - score(a))[0]
    const general = /block|open|missing|need|planning|ready|homeowner/i.test(question)
    const finding = general ? (open.find((entry) => entry.blocksReadiness) ?? open[0]) : best && score(best) > 0 ? best : undefined
    if (!finding) return { answer: "I can't find evidence for that in this visit.", citations: [], unknowns: [], actions: [], suggestions: [] }
    const actions: CopilotAction[] = [
      ...finding.itemIds.slice(0, 1).map((itemId) => ({ type: 'focus_item' as const, itemId })),
      ...finding.entityIds.slice(0, 1).map((entityId) => ({ type: 'highlight_entity' as const, entityId })),
    ]
    return {
      answer: `${finding.title}. ${finding.whyItMatters}`,
      citations: structuredClone(finding.evidence.slice(0, 3)),
      unknowns: [finding.nextStep],
      actions,
      suggestions: ['What should I ask the homeowner?', 'What else is still open?'],
    }
  },

  async transcribeQuestion() {
    await latency(400)
    return 'What blocks planning?'
  },

  async createClarification(siteId, { findingId, ...draft }, expectedRevision) {
    await latency(150)
    return locked(() => {
      const site = snapshot(siteId)
      expectRevision(site, expectedRevision)
      if (findingId && !site.findings.some((entry) => entry.id === findingId)) throw new Error('404 Finding not found.')
      const request: Clarification = {
        id: `clr-${site.revision + 1}`, findingId: findingId ?? null, question: draft.question, control: controlFor(draft),
        respondent: draft.respondent, state: 'open', zone: zoneFor(site, findingId ?? null),
      }
      site.clarifications.push(request)
      commit(site, { kind: 'clarification.required', payload: findingId ? { findingId } : {} })
      return structuredClone(request)
    })
  },

  async listFollowups(siteId) {
    await latency()
    snapshot(siteId)
    return followupsOf(siteId).map((entry) => ({ ...structuredClone(entry), inviteUrl: null }))
  },

  async draftFollowup(siteId, input) {
    await latency(180)
    return locked(() => {
      const site = snapshot(siteId)
      const open = site.clarifications.filter((entry) => entry.respondent === 'homeowner' && entry.state === 'open')
      const ids = input.clarificationIds ?? []
      if (ids.some((id) => !open.some((entry) => entry.id === id))) throw new Error('422 Not an open homeowner request.')
      const chosen = ids.length ? open.filter((entry) => ids.includes(entry.id)) : open
      if (!chosen.length) throw new Error('422 There is no open homeowner request to follow up.')
      const installer = site.site.isDemo ? 'Clara Consultant' : 'your installer'
      const lines = chosen.map((entry, index) => `${index + 1}. ${entry.question}`).join('\n')
      const followups = followupsOf(siteId)
      const followup: Followup = {
        id: `fu-${followups.length + 1}`, siteId, clarificationIds: chosen.map((entry) => entry.id),
        draftText: `Hello, this is ${installer} from your home visit. To finish the planning we still need:\n${lines}\nAnswer here:`,
        sentText: null, state: 'draft', phoneSuffix: null, providerMessageId: null, error: null, inviteUrl: null,
        createdAt: now(), sentAt: null,
      }
      saveFollowups(siteId, [...followups, followup])
      return structuredClone(followup)
    })
  },

  async sendFollowup(siteId, followupId, { text, phone }) {
    await latency(300)
    return locked(() => {
      snapshot(siteId)
      if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('422 Enter the number in international format, e.g. +4915112345678.')
      if (!text.trim()) throw new Error('422 The message is empty.')
      const followups = structuredClone(followupsOf(siteId))
      const followup = followups.find((entry) => entry.id === followupId)
      if (!followup) throw new Error('404 Not found.')
      if (followup.state !== 'draft') throw new Error('409 This follow-up was already sent.')
      const invitation = invitationFor(siteId)
      saveInvitation(invitation)
      Object.assign(followup, {
        state: 'sent', sentText: `${text.trim()}\n${invitation.url}`, phoneSuffix: `***${phone.slice(-3)}`,
        providerMessageId: `mock-${followup.id}`, inviteUrl: invitation.url, sentAt: now(),
      })
      saveFollowups(siteId, followups)
      return structuredClone(followup)
    })
  },

  async listReferences(siteId, entityId) {
    await latency(80)
    const entity = snapshot(siteId).entities.find((entry) => entry.id === entityId)
    if (!entity) throw new Error('404 Not found.')
    return structuredClone(entity.references ?? [])
  },

  async lookupReferences(siteId, entityId) {
    await latency(300)
    return locked(() => {
      const site = snapshot(siteId)
      const entity = site.entities.find((entry) => entry.id === entityId)
      if (!entity) throw new Error('404 Not found.')
      const refs: ExternalReference[] = [{
        id: `ref-${entity.id}`, query: entity.label, title: `${entity.label}: manufacturer data sheet`,
        url: `https://duckduckgo.com/?q=${encodeURIComponent(entity.label + ' data sheet')}`,
        snippet: `Technical data and installation notes for ${entity.label.toLowerCase()}.`,
        sourceKind: 'external', fetchedAt: site.site.lastUpdated,
      }]
      entity.references = refs
      commit(site)
      return structuredClone(refs)
    })
  },

  async getClarificationA2ui(siteId, clarificationId) {
    await latency(60)
    const site = snapshot(siteId)
    const q = site.clarifications.find((entry) => entry.id === clarificationId)
    if (!q) throw new Error('404 Not found.')
    return buildMockA2ui(q)
  },

  async listVisits(siteId) {
    await latency(60)
    const site = snapshot(siteId)
    return mockVisits.get(siteId) ?? [{
      id: `visit-${siteId}-1`, siteId, label: site.site.visitLabel || 'Visit 01',
      visitedAt: site.site.lastUpdated, createdAt: site.site.lastUpdated,
    }]
  },

  async createVisit(siteId, input) {
    await latency(120)
    snapshot(siteId)
    const list = mockVisits.get(siteId) ?? [{
      id: `visit-${siteId}-1`, siteId, label: snapshot(siteId).site.visitLabel || 'Visit 01',
      visitedAt: snapshot(siteId).site.lastUpdated, createdAt: snapshot(siteId).site.lastUpdated,
    }]
    const created: Visit = {
      id: `visit-${siteId}-${list.length + 1}`, siteId, label: input.label.trim() || `Visit 0${list.length + 1}`,
      visitedAt: input.visitedAt ?? now(), createdAt: now(),
    }
    mockVisits.set(siteId, [...list, created])
    return created
  },

  async getHouse(siteId) {
    await latency()
    return snapshot(siteId).entities.map(({ type, zone, existing }) => ({ type, zone, existing }))
  },

  // shortcut: the mock keeps no event history, so its activity log is empty; record events in the store if the mock demo needs it.
  async listEvents() {
    return []
  },

  subscribe,
}
