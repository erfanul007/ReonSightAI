import type { Api, Clarification, Evidence, EvidenceRef, Invitation, SiteSnapshot } from '../types'
import { answerableItems, validValue } from './checklist'
import { missing } from './demoAnswers'
import { datasetPhoto, homeownerPhotoId } from './demoEvidence'
import { demoSnapshot, FUSE_CLARIFICATION, HP_CLARIFICATION, HP_FINDING } from './fixture'
import { PHOTO_FILES } from './photos'
import { pause, replay, replayHomeowner, runFor, startNotification } from './replay'
import { commit, currentState, locked, observeHomeownerJobs, saveInvitation, snapshot, subscribe } from './store'
import { prepareUpload, restoreUpload } from './uploads'
import { mockCopilot, mockDraft, mockList, mockSend } from './copilot'

export { resetDemo, unanalysedDemo } from './store'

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

export const mockApi: Api = {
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
    const files = Array.isArray(input) ? await filesForUpload(input) : undefined
    return locked(() => {
      const site = snapshot(siteId)
      const entries = Array.isArray(input)
        ? addFiles(site, files ?? [], 'professional', null) : [addText(site, input)]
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
        if (cmd.action === 'accept' && finding.blocksReadiness && !note) throw new Error('400 resolution note required')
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

  async getInvitation(token) {
    await latency(110)
    const site = siteForToken(token)
    return {
      siteName: site.site.name,
      askedBy: site.site.isDemo ? 'Clara Consultant' : 'Your installer',
      requests: structuredClone(site.clarifications.filter((request) => request.respondent === 'homeowner' && request.state === 'open')),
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

  async askCopilot(siteId, question) {
    await latency(900)
    return mockCopilot(snapshot(siteId), question)
  },

  async listFollowups(siteId) {
    await latency()
    return mockList(siteId)
  },

  async draftFollowup(siteId, clarificationIds) {
    await latency(260)
    return mockDraft(snapshot(siteId), clarificationIds)
  },

  async sendFollowup(siteId, followupId, text, phone) {
    await latency(500)
    const invitation = await locked(() => {
      const value = invitationFor(siteId)
      saveInvitation(value)
      return value
    })
    return mockSend(siteId, followupId, text, phone.replace(/\s+/g, ''), invitation.url)
  },

  subscribe,
}
