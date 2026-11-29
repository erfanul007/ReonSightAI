import type { A2uiMessage, Api, ClarificationKind, Evidence, RunEvent, RunStage, SiteSnapshot } from './types'
import { getJson, HttpError, postJson, request, sitePath, evidencePath } from './http/client'
import {
  mapClarification, mapCopilot, mapEvidence, mapFollowup, mapHouse, mapReference, mapRun, mapSite, mapSnapshot, mapVisit, neutralId,
  toAnswer, toDraft, transcriptSegments,
} from './http/mappers'
import { invitedSite } from './http/invitation'
import type * as Wire from './http/schema'
import { fetchEvents, subscribeToEvents } from './http/sse'

const activeChecklists = new Map<string, { id: string; revision: number }>()
const evidenceIds = new Map<string, Map<string, string>>()
// Backend evidence UUID → neutral ID, as of the last snapshot read.
const cachedEvidenceId = (siteId: string, id: string) => evidenceIds.get(siteId)?.get(id) ?? id

// The backend run has no stage or counts, so live progress is read from the events it streams (replayed on subscribe).
type Progress = { runId: string; stage: RunStage; processed: Set<string>; announced?: boolean }
const progress = new Map<string, Progress>()
const STAGE_OF: Partial<Record<RunEvent['kind'], RunStage>> = {
  'analysis.started': 'planning', 'evidence.processed': 'extracting', 'finding.proposed': 'analysing',
  'clarification.required': 'verifying', 'answer.published': 'publishing',
}
export function trackProgress(e: RunEvent) {
  const stage = e.payload.stage ?? STAGE_OF[e.kind]
  if (!stage || !e.runId) return
  const p = progress.get(e.siteId)?.runId === e.runId ? progress.get(e.siteId)! : { runId: e.runId, stage, processed: new Set<string>() }
  // D45: once the backend announces stages (`stage.started`), a stage guessed from an event kind never overrides one
  if (e.payload.stage) p.announced = true
  if (e.payload.stage || !p.announced) p.stage = stage
  if (e.kind === 'evidence.processed' && e.payload.evidenceId) p.processed.add(e.payload.evidenceId)
  progress.set(e.siteId, p)
}
export function withProgress(s: SiteSnapshot): SiteSnapshot {
  const p = progress.get(s.site.id)
  if (s.run.status !== 'running' || p?.runId !== s.run.id) return s
  const total = s.evidence.filter((e) => !e.derivedFrom).length
  return { ...s, run: { ...s.run, stage: p.stage, processedSources: Math.min(p.processed.size, total), totalSources: total } }
}

async function listEvents(siteId: string) {
  const events = await fetchEvents(siteId, cachedEvidenceId)
  events.forEach(trackProgress)
  return events
}

function listEvidence(siteId: string) {
  return getJson<Wire.Evidence[]>(sitePath(siteId) + '/evidence')
}

function listClarifications(siteId: string) {
  return getJson<Wire.Clarification[]>(sitePath(siteId) + '/clarifications')
}

async function optionalRead<T>(pending: Promise<T>): Promise<T | null> {
  try {
    return await pending
  } catch (error) {
    // These collection routes were published before their implementations.
    if (error instanceof HttpError && error.status === 501 && error.code === 'not_implemented') return null
    throw error
  }
}

function checklistId(site: Wire.SiteDetail, index: Wire.ChecklistView[]) {
  const id = site.checklist_id ?? index[0]?.id
  if (!id) throw new Error('This site does not have a checklist yet.')
  return id
}

async function readSnapshot(siteId: string, retry = true): Promise<SiteSnapshot> {
  const path = sitePath(siteId)
  const site = getJson<Wire.SiteDetail>(path)
  const index = getJson<Wire.ChecklistView[]>(path + '/checklists')
  const [detail, checklist, evidence, graph, findings, clarifications] = await Promise.all([
    site,
    Promise.all([site, index]).then(([detail, index]) =>
      getJson<Wire.ChecklistView>(path + '/checklists/' + encodeURIComponent(checklistId(detail, index))),
    ),
    listEvidence(siteId),
    optionalRead(getJson<Wire.SiteGraph>(path + '/graph')),
    optionalRead(getJson<Wire.Finding[]>(path + '/findings')),
    optionalRead(listClarifications(siteId)),
  ])
  if (detail.revision !== checklist.revision) {
    if (retry) return readSnapshot(siteId, false)
    throw new HttpError(409, 'revision_conflict', 'The site changed while loading. Reload the workspace.')
  }

  activeChecklists.set(siteId, { id: checklist.id, revision: detail.revision })
  evidenceIds.set(siteId, new Map(evidence.map((row) => [row.id, neutralId(row)])))
  const snapshot = mapSnapshot({
    site: detail, checklist, evidence, graph: graph ?? { entities: [], relationships: [] },
    findings, clarifications: clarifications ?? [],
  })
  // A lost file costs that one source its text, never the whole site.
  await Promise.all(snapshot.evidence.map((item, index) => loadEvidenceContent(evidence[index], item).catch(() => undefined)))
  // Live progress normally arrives on the event stream. Behind a proxy that buffers it, a running analysis would
  // stay on "planning" with no sources counted, so a running snapshot first replays the stored events.
  if (snapshot.run.status === 'running') await listEvents(siteId).catch(() => undefined)
  return withProgress(snapshot)
}

async function loadEvidenceContent(row: Wire.Evidence, item: Evidence) {
  if (row.kind === 'note') {
    item.text = await (await request(evidencePath(row.site_id, row.id))).text()
  } else if (row.kind === 'transcript') {
    const content = await getJson<Wire.Transcript>(evidencePath(row.site_id, row.id))
    item.segments = transcriptSegments(content.segments)
  }
}

function upload(siteId: string, value: File | string, clarificationId?: string) {
  const body = new FormData()
  if (typeof value === 'string') body.set('note', value)
  else body.set('file', value)
  if (clarificationId) body.set('clarification_id', clarificationId)
  return getJson<Wire.Evidence>(sitePath(siteId) + '/evidence', { method: 'POST', body })
}

type CopilotLine =
  | { type: 'thinking'; topic: string }
  | { type: 'reply'; reply: Wire.CopilotReply }
  | { type: 'error'; code: string; message: string }

/** Reads the NDJSON answer stream (D47): thinking topics as they arrive, then the reply or the error. */
async function copilotReply(response: Response, onThinking?: (topic: string) => void): Promise<Wire.CopilotReply> {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    buffer += decoder.decode(value, { stream: !done })
    const rows = buffer.split('\n')
    buffer = done ? '' : rows.pop()! // the last piece may be half a line
    for (const row of rows.filter(Boolean)) {
      const line = JSON.parse(row) as CopilotLine
      if (line.type === 'reply') return line.reply
      if (line.type === 'error') throw new HttpError(503, line.code, line.message)
      onThinking?.(line.topic)
    }
    if (done) throw new HttpError(502, 'stream_ended', 'The answer stopped before it finished.')
  }
}

function transcriptFile(text: string) {
  // Reonic JSON is passed through. Pasted plain text has no speaker or timestamp metadata.
  let content = text
  try {
    JSON.parse(text)
  } catch {
    content = JSON.stringify({ segments: [{ timeSeconds: 0, speaker: '', text }] })
  }
  return new File([content], 'transcript.json', { type: 'application/json' })
}

async function wireEvidenceIds(siteId: string) {
  const evidence = await listEvidence(siteId)
  const ids = new Map(evidence.flatMap((row) => [[neutralId(row), row.id], [row.id, row.id]]))
  return (id: string) => {
    const uuid = ids.get(id)
    if (!uuid) throw new Error('Evidence ' + id + ' is no longer available on this site.')
    return uuid
  }
}

async function respond(siteId: string, clarificationId: string, answer: string | string[]) {
  const path = sitePath(siteId) + '/clarifications/' + encodeURIComponent(clarificationId) + '/response'
  let body: Wire.ClarificationResponse
  if (answer === 'unknown') {
    body = { unknown: true }
  } else if (Array.isArray(answer)) {
    body = { evidence_ids: answer.map(await wireEvidenceIds(siteId)) }
  } else {
    const clarification = (await listClarifications(siteId)).find((row) => row.id === clarificationId)
    if (!clarification) throw new Error('This clarification is no longer available.')
    const option = clarification.options.find((option) => option.text === answer)
    body = option ? { choice_ids: [option.id] } : { text: answer }
  }
  await postJson(path, body)
}

function draftExport(snapshot: SiteSnapshot): Blob {
  const body = {
    draft: true,
    approved: false,
    note: 'Draft export of an unapproved site visit. Not a planning handover.',
    exportedAt: new Date().toISOString(),
    site: { id: snapshot.site.id, name: snapshot.site.name },
    revision: snapshot.revision,
    readiness: snapshot.readiness,
    checklist: snapshot.checklist,
    answers: snapshot.answers,
    findings: snapshot.findings,
    evidence: snapshot.evidence.map(({ id, kind, label, contributor, derivedFrom }) => ({ id, kind, label, contributor, derivedFrom })),
  }
  return new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' })
}

export const httpApi: Api = {
  async listSites() {
    return (await getJson<Wire.Site[]>('/sites')).map(mapSite)
  },

  async createSite(input) {
    const site = await postJson<Wire.Site>('/sites', { name: input.name, address: input.address })
    await postJson(sitePath(site.id) + '/checklists', {}) // the Reonic example checklist (template null)
    return mapSite(site)
  },

  getSnapshot: readSnapshot,

  async uploadEvidence(siteId, input) {
    const files = Array.isArray(input) ? input : [input.kind === 'note' ? input.text : transcriptFile(input.text)]
    const rows: Wire.Evidence[] = []
    // The backend accepts only one file per request.
    for (const file of files) rows.push(await upload(siteId, file))
    const result = mapEvidence(rows)
    await Promise.all(result.map((item, index) => loadEvidenceContent(rows[index], item)))
    return result
  },

  async startRun(siteId) {
    return mapRun(await postJson<Wire.Run>(sitePath(siteId) + '/runs'))
  },

  async reviewAnswer(siteId, itemId, cmd, expectedRevision) {
    const path = sitePath(siteId)
    let checklist = activeChecklists.get(siteId)
    if (checklist?.revision !== expectedRevision) {
      const [site, index] = await Promise.all([
        getJson<Wire.SiteDetail>(path), getJson<Wire.ChecklistView[]>(path + '/checklists'),
      ])
      if (site.revision !== expectedRevision) {
        throw new HttpError(409, 'revision_conflict', 'The site has changed. Reload the workspace.')
      }
      checklist = { id: checklistId(site, index), revision: site.revision }
    }
    const body: { expected_revision: number; note?: string; value?: Wire.AnswerValue } = {
      expected_revision: expectedRevision, note: 'note' in cmd ? cmd.note : undefined,
    }
    if (cmd.action === 'correct') {
      const resolve = cmd.value.type === 'image' ? await wireEvidenceIds(siteId) : (id: string) => id
      body.value = toAnswer(cmd.value, resolve)
    }
    await postJson(path + '/checklists/' + encodeURIComponent(checklist.id) +
      '/items/' + encodeURIComponent(itemId) + ':' + cmd.action, body)
    return readSnapshot(siteId)
  },

  async actOnFinding(siteId, findingId, cmd, expectedRevision) {
    if (cmd.action === 'request_evidence') {
      const c = cmd.clarification
      const kind: ClarificationKind =
        c.control.type === 'upload' ? 'request_photo'
          : c.control.type === 'choice' ? 'single_choice'
            : c.control.type === 'number' ? 'measurement' : 'free_text'
      await postJson<Wire.Clarification>(sitePath(siteId) + '/clarifications', {
        kind,
        question: c.question,
        options: c.control.type === 'choice' ? c.control.options : [],
        unit: c.control.type === 'number' ? c.control.unit : null,
        target_role: c.respondent,
        item_ids: [],
        expected_revision: expectedRevision,
        finding_id: findingId,
      } satisfies Wire.ClarificationIn)
      return readSnapshot(siteId)
    }
    await postJson(sitePath(siteId) + '/findings/' + encodeURIComponent(findingId) + ':' + cmd.action, {
      expected_revision: expectedRevision, note: cmd.note,
    })
    return readSnapshot(siteId)
  },

  async answerClarification(siteId, clarificationId, answer) {
    await respond(siteId, clarificationId, answer)
    return readSnapshot(siteId)
  },

  async createInvitation(siteId) {
    const invite = await postJson<Wire.Invite>(sitePath(siteId) + '/invites', {})
    const token = new URL(invite.url).pathname.split('/').at(-1)
    if (!token) throw new Error('The backend did not return an invitation token.')
    return { token: decodeURIComponent(token), siteId, url: invite.url, expiresAt: invite.expires_at }
  },

  async asProfessional() {
    await postJson('/demo/persona', { role: 'professional' })
  },

  async getInvitation(token) {
    const siteId = await invitedSite(token)
    const [site, clarifications] = await Promise.all([
      getJson<Wire.SiteDetail>(sitePath(siteId)), listClarifications(siteId),
    ])
    return {
      siteId,
      siteName: site.name,
      askedBy: 'your installer',
      requests: clarifications.filter((row) => row.target_role === 'homeowner')
        .map((row) => mapClarification(row, (id) => id)),
    }
  },

  async submitInvitation(token, clarificationId, answer) {
    const siteId = await invitedSite(token)
    if (Array.isArray(answer)) {
      for (const file of answer) await upload(siteId, file, clarificationId)
    } else {
      await respond(siteId, clarificationId, answer)
    }
  },

  async exportHandover(siteId) {
    const path = sitePath(siteId) + '/handovers'
    const [snapshot, handovers] = await Promise.all([readSnapshot(siteId), getJson<Wire.Handover[]>(path)])
    // Approving bumps the site revision by 1, so an approval made at snapshot.revision - 1 on a ready site is current.
    const handover = handovers.filter((candidate) =>
      candidate.revision === snapshot.revision || (snapshot.readiness.ready && candidate.revision === snapshot.revision - 1),
    ).at(-1)
    if (!handover) return draftExport(snapshot)
    return (await request(path + '/' + encodeURIComponent(handover.id) + '/export')).blob()
  },

  async approveHandover(siteId, expectedRevision) {
    const row = await postJson<Wire.Handover>(sitePath(siteId) + '/handovers', { expected_revision: expectedRevision })
    return { id: row.id, revision: row.revision }
  },

  async askCopilot(siteId, question, onThinking) {
    const response = await request(sitePath(siteId) + '/copilot/stream', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }),
    })
    const reply = await copilotReply(response, onThinking)
    return mapCopilot(reply, (id) => cachedEvidenceId(siteId, id))
  },

  async transcribeQuestion(siteId, audio) {
    const body = new FormData()
    body.set('file', audio)
    return (await getJson<{ text: string }>(sitePath(siteId) + '/copilot/transcribe', { method: 'POST', body })).text
  },

  async createClarification(siteId, { findingId, ...draft }, expectedRevision) {
    const body: Wire.ClarificationIn = { ...toDraft(draft), expected_revision: expectedRevision, finding_id: findingId ?? null }
    const row = await postJson<Wire.Clarification>(sitePath(siteId) + '/clarifications', body)
    return mapClarification(row, (id) => cachedEvidenceId(siteId, id))
  },

  async listFollowups(siteId) {
    return (await getJson<Wire.Followup[]>(sitePath(siteId) + '/followups')).map(mapFollowup)
  },

  async draftFollowup(siteId, input) {
    const body = { clarification_ids: input.clarificationIds ?? [] }
    return mapFollowup(await postJson<Wire.Followup>(sitePath(siteId) + '/followups', body))
  },

  async sendFollowup(siteId, followupId, input) {
    const path = sitePath(siteId) + '/followups/' + encodeURIComponent(followupId) + ':send'
    return mapFollowup(await postJson<Wire.Followup>(path, { text: input.text, phone: input.phone }))
  },

  async listReferences(siteId, entityId) {
    const path = sitePath(siteId) + '/entities/' + encodeURIComponent(entityId) + '/references'
    return (await getJson<Wire.ExternalReference[]>(path)).map(mapReference)
  },

  async lookupReferences(siteId, entityId) {
    const path = sitePath(siteId) + '/entities/' + encodeURIComponent(entityId) + '/references'
    return (await postJson<Wire.ExternalReference[]>(path)).map(mapReference)
  },

  async getClarificationA2ui(siteId, clarificationId) {
    const path = sitePath(siteId) + '/clarifications/' + encodeURIComponent(clarificationId) + '/a2ui'
    return getJson<A2uiMessage[]>(path)
  },

  async listVisits(siteId) {
    return (await getJson<Wire.Visit[]>(sitePath(siteId) + '/visits')).map(mapVisit)
  },

  async createVisit(siteId, input) {
    return mapVisit(await postJson<Wire.Visit>(sitePath(siteId) + '/visits', { label: input.label, visited_at: input.visitedAt ?? null }))
  },

  async getHouse(siteId) {
    return mapHouse(await getJson<Wire.HouseEntity[]>(sitePath(siteId) + '/house'))
  },

  listEvents,

  subscribe: (siteId, after, onEvent) =>
    subscribeToEvents(cachedEvidenceId)(siteId, after, (e) => {
      trackProgress(e)
      onEvent(e)
    }),
}
