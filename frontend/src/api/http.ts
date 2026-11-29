import type { Api, CopilotAction, Evidence, Followup, RunEvent, RunStage, SiteSnapshot } from './types'
import { getJson, HttpError, postJson, request, sitePath, evidencePath } from './http/client'
import { evidenceRef, mapClarification, mapEvidence, mapRun, mapSite, mapSnapshot, neutralId, toAnswer, transcriptSegments } from './http/mappers'
import { invitedSite } from './http/invitation'
import type * as Wire from './http/schema'
import { subscribeToEvents } from './http/sse'

const activeChecklists = new Map<string, { id: string; revision: number }>()
const evidenceIds = new Map<string, Map<string, string>>()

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
  const live = liveRuns.get(siteId)
  if (snapshot.run.status === 'running' && live?.runId === snapshot.run.id) {
    // Every source read and nothing later seen yet: the analyst is filling the checklist.
    snapshot.run.stage = live.stage === 'extracting' && live.processed.size >= snapshot.evidence.length ? 'analysing' : live.stage
    snapshot.run.processedSources = live.processed.size
    snapshot.run.totalSources = snapshot.evidence.length
  }
  await Promise.all(snapshot.evidence.map((item, index) => loadEvidenceContent(evidence[index], item)))
  return snapshot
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
      // The findings routes have only :accept/:dismiss; a request is a clarification linked to the finding.
      const c = cmd.clarification
      await postJson(sitePath(siteId) + '/clarifications', {
        expected_revision: expectedRevision,
        finding_id: findingId,
        kind: c.control.type === 'upload' ? 'request_photo' : c.control.type === 'choice' ? 'single_choice' : 'free_text',
        question: c.question,
        options: c.control.type === 'choice' ? c.control.options : [],
        unit: c.control.type === 'number' ? c.control.unit : null,
        target_role: c.respondent,
        item_ids: [],
      })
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

  async getInvitation(token) {
    const siteId = await invitedSite(token)
    const [site, clarifications] = await Promise.all([
      getJson<Wire.SiteDetail>(sitePath(siteId)), listClarifications(siteId),
    ])
    return {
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
    // The API lists approvals oldest first, with the immutable revision each one captured.
    const handover = handovers.filter((candidate) => candidate.revision === snapshot.revision).at(-1)
    if (!handover) return draftExport(snapshot)
    return (await request(path + '/' + encodeURIComponent(handover.id) + '/export')).blob()
  },

  async askCopilot(siteId, question) {
    const reply = await postJson<Wire.CopilotReply>(sitePath(siteId) + '/copilot', { question })
    const id = (wire: string) => evidenceIds.get(siteId)?.get(wire) ?? wire
    const actions = reply.actions.flatMap((a): CopilotAction[] => {
      switch (a.type) {
        case 'focus_item': return [{ type: 'focus_item', itemId: a.item_id }]
        case 'open_evidence': return [{ type: 'open_evidence', evidence: evidenceRef(a.evidence, null, id) }]
        case 'highlight_entity': return [{ type: 'highlight_entity', entityId: a.entity_id }]
        case 'propose_correction': return [{ type: 'propose_correction', itemId: a.item_id }]
        case 'propose_clarification': return [{ type: 'propose_clarification', question: a.draft.question, respondent: a.draft.target_role === 'homeowner' ? 'homeowner' : 'professional' }]
        case 'lookup_references': return [{ type: 'lookup_references', entityId: a.entity_id }]
        default: return []
      }
    })
    return { answer: reply.answer, unknowns: reply.unknowns, citations: reply.citations.map((r) => evidenceRef(r, null, id)), actions }
  },

  async listFollowups(siteId) {
    return (await getJson<Wire.Followup[]>(sitePath(siteId) + '/followups')).map(mapFollowup)
  },

  async draftFollowup(siteId, clarificationIds = []) {
    return mapFollowup(await postJson<Wire.Followup>(sitePath(siteId) + '/followups', { clarification_ids: clarificationIds }))
  },

  async sendFollowup(siteId, followupId, text, phone) {
    return mapFollowup(await postJson<Wire.Followup>(
      sitePath(siteId) + '/followups/' + encodeURIComponent(followupId) + ':send', { text, phone },
    ))
  },

  subscribe(siteId, afterCursor, onEvent) {
    return subscribeEvents(siteId, afterCursor, (event) => {
      trackLiveRun(event)
      onEvent(event)
    })
  },
}

const subscribeEvents = subscribeToEvents((siteId, id) => evidenceIds.get(siteId)?.get(id) ?? id)

/**
 * The run row carries no stage or progress; the event stream does. The latest stage and the processed sources of the
 * current run are kept here and laid over the snapshot, so the team tiles and the progress line move in http mode too.
 */
const liveRuns = new Map<string, { runId: string; stage: RunStage | null; processed: Set<string> }>()

function trackLiveRun(event: RunEvent) {
  if (!event.runId) return
  let live = liveRuns.get(event.siteId)
  if (!live || live.runId !== event.runId) {
    live = { runId: event.runId, stage: null, processed: new Set() }
    liveRuns.set(event.siteId, live)
  }
  if (event.kind === 'evidence.processed' && event.payload.evidenceId) live.processed.add(event.payload.evidenceId)
  // The API names a stage on some events only; otherwise the kind says how far the run got. Never step back.
  const stage = event.payload.stage ?? STAGE_OF_KIND[event.kind]
  if (stage && (!live.stage || STAGE_ORDER.indexOf(stage) > STAGE_ORDER.indexOf(live.stage))) live.stage = stage
}

const STAGE_ORDER: RunStage[] = ['planning', 'extracting', 'linking', 'analysing', 'verifying', 'publishing']
const STAGE_OF_KIND: Partial<Record<RunEvent['kind'], RunStage>> = {
  'analysis.started': 'planning',
  'evidence.processed': 'extracting',
  'finding.proposed': 'verifying',
  'finding.reviewed': 'verifying',
  'answer.published': 'publishing',
  'clarification.required': 'publishing',
}

function mapFollowup(row: Wire.Followup): Followup {
  return {
    id: row.id, clarificationIds: row.clarification_ids, draftText: row.draft_text, sentText: row.sent_text,
    state: row.state, phoneSuffix: row.phone_suffix, error: row.error, inviteUrl: row.invite_url,
    createdAt: row.created_at, sentAt: row.sent_at,
  }
}
