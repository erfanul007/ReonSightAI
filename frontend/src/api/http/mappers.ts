import type * as UI from '../types'
import { apiUrl, evidencePath } from './client'
import type * as Wire from './schema'

const SOURCE_KINDS: Record<Wire.Source, UI.SourceKind> = {
  visual_observation: 'seen',
  reported: 'said',
  inferred: 'inferred',
  external: 'external',
  human: 'confirmed',
}

type MapId = (id: string) => string

// Only used when the backend sends a label without a number (D16 thresholds: High ≥ 0.8, Medium ≥ 0.5).
const CONFIDENCE_FROM_LABEL = { high: 0.85, medium: 0.6, low: 0.3 } as const

export function fromAnswer(value: Wire.AnswerValue, evidenceId: MapId): UI.AnswerValue {
  switch (value.type) {
    case 'Radio': return { type: 'radio', partId: value.part_id }
    case 'Checkbox': return { type: 'checkbox', partIds: value.part_ids }
    case 'Freetext': return { type: 'text', text: value.text }
    case 'Image': return { type: 'image', slots: mapSlots(value.slots, evidenceId) }
  }
}

export function toAnswer(value: UI.AnswerValue, evidenceId: MapId): Wire.AnswerValue {
  switch (value.type) {
    case 'radio': return { type: 'Radio', part_id: value.partId }
    case 'checkbox': return { type: 'Checkbox', part_ids: value.partIds }
    case 'text': return { type: 'Freetext', text: value.text }
    case 'image': return { type: 'Image', slots: mapSlots(value.slots, evidenceId) }
  }
}

function mapSlots(slots: Record<string, string[]>, evidenceId: MapId) {
  return Object.fromEntries(Object.entries(slots).map(([part, ids]) => [part, ids.map(evidenceId)]))
}

export function evidenceRef(ref: Wire.EvidenceRef, source: Wire.Source | null, evidenceId: MapId): UI.EvidenceRef {
  const locator = ref.locator
  const id = evidenceId(ref.evidence_id)
  const base = {
    evidenceId: id === ref.evidence_id ? ref.source_id || id : id,
    sourceKind: source ? SOURCE_KINDS[source] : locator.type === 'transcript_segment' ? 'said' : 'seen',
  } satisfies UI.EvidenceRef
  switch (locator.type) {
    case 'transcript_segment': return { ...base, segmentIndex: locator.segment, quote: locator.quote }
    case 'video_time': return { ...base, tSeconds: locator.t_seconds }
    case 'whole_image': return base
  }
}

export const neutralId = (e: Wire.Evidence) => e.source_id || e.id

export function mapEvidence(rows: Wire.Evidence[]): UI.Evidence[] {
  const ids = new Map(rows.map((row) => [row.id, neutralId(row)]))
  const keyframes = new Map<string, UI.Keyframe[]>()
  for (const row of rows) {
    if (!row.derived_from || row.kind !== 'keyframe') continue
    const video = row.derived_from.evidence_id
    const frames = keyframes.get(video) ?? []
    frames.push({
      evidenceId: neutralId(row),
      tSeconds: row.derived_from.t_seconds,
      url: apiUrl(evidencePath(row.site_id, row.id)),
    })
    keyframes.set(video, frames)
  }
  for (const frames of keyframes.values()) frames.sort((a, b) => a.tSeconds - b.tSeconds)

  return rows.map((row) => {
    const url = apiUrl(evidencePath(row.site_id, row.id))
    const kind = row.kind === 'keyframe' ? 'photo' : row.kind
    const derived = row.derived_from
    return {
      id: neutralId(row),
      kind,
      label: neutralId(row), // the neutral id matches citations ("Seen in photo-01"); file names are camera noise
      area: null,
      processing: row.processing === 'pending' ? 'uploaded' : row.processing,
      contributor: row.uploaded_by === 'homeowner' ? 'homeowner' : 'professional',
      addedAt: row.created_at,
      url: kind === 'photo' || kind === 'video' ? url : undefined,
      thumbUrl: kind === 'photo' ? url : keyframes.get(row.id)?.[0]?.url,
      durationSeconds: row.duration_seconds ?? undefined,
      keyframes: keyframes.get(row.id),
      derivedFrom: derived ? { videoId: ids.get(derived.evidence_id) ?? derived.evidence_id, tSeconds: derived.t_seconds } : undefined,
    }
  })
}

/**
 * `siteInput` is the site's `input_revision`: a finished run made from older input is `stale`, so the assistant
 * offers Start again (the backend only re-runs by itself after a correction or an answered question).
 */
export function mapRun(run: Wire.Run | null, siteInput?: number): UI.Run {
  const outdated = siteInput !== undefined && run !== null && run.input_revision < siteInput
  const status = outdated && (run.status === 'completed' || run.status === 'partial') ? 'stale' : run?.status
  return {
    id: run?.id ?? '',
    status: status === 'queued' ? 'running' : status === 'interrupted' ? 'failed' : status ?? 'idle',
    stage: null,
    processedSources: 0,
    totalSources: 0,
    startedAt: run?.started_at ?? null,
    finishedAt: run?.finished_at ?? null,
    error: run?.error ? run.error.replace(/^[A-Za-z]+(Error|Exception):\s*/, '') : undefined,
  }
}

export function mapSite(site: Wire.Site): UI.SiteSummary {
  return {
    id: site.id, name: site.name, address: site.address ?? '', lastUpdated: site.created_at,
    isDemo: false, visitLabel: 'Site visit', scope: [], answered: 0, applicable: 0, openActions: 0,
  }
}

const ENTITY_AREAS: Record<UI.EntityType, UI.AreaId> = {
  roof: 'roof', meter_cabinet: 'electrical', house_connection: 'electrical', heating_system: 'heating',
  hot_water_tank: 'heating', heat_pump_location: 'outdoor', wall_opening: 'overview',
  battery_location: 'electrical', inverter_location: 'electrical', context: 'overview', other: 'overview',
}

// Backend ontology names (knowledge/ontology.py) that the UI draws as one of its own types.
const ENTITY_ALIASES: Record<string, UI.EntityType> = {
  roof_surface: 'roof', service_connection_box: 'house_connection', boiler: 'heating_system',
  building: 'context', site: 'context', space: 'context', customer_requirement: 'context',
}

const CANDIDATE_TYPES = new Set<UI.EntityType>(['heat_pump_location', 'battery_location', 'inverter_location'])

const humanize = (key: string) => key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

const entityType = (raw: string): UI.EntityType =>
  ENTITY_ALIASES[raw] ?? (Object.hasOwn(ENTITY_AREAS, raw) ? raw as UI.EntityType : 'other')

export function mapHouse(rows: Wire.HouseEntity[]): UI.HouseEntity[] {
  return rows.map((row) => ({ type: entityType(row.type), zone: row.zone, existing: row.existing }))
}

function mapEntity(row: Wire.SiteGraph['entities'][number], evidenceId: MapId): UI.Entity {
  const type = entityType(row.type)
  return {
    id: row.id, type, label: row.label, area: ENTITY_AREAS[type], zone: row.zone ?? 'unplaced',
    // shortcut: the backend has no installed/candidate flag; location types are installation candidates,
    // everything else is existing equipment. Upgrade when the graph exposes `existing`.
    existing: !CANDIDATE_TYPES.has(type),
    itemIds: row.item_ids, findingIds: row.finding_ids,
    ...(row.clarification_ids ? { clarificationIds: row.clarification_ids } : {}),
    ...(row.references ? { references: row.references.map(mapReference) } : {}),
    assertions: row.attributes.map((attr) => ({
      key: attr.name,
      label: humanize(attr.name),
      value: typeof attr.value === 'string' ? attr.value : JSON.stringify(attr.value) ?? '',
      sourceKind: SOURCE_KINDS[attr.source_kind],
      confidence: Number.NaN, // attributes carry no confidence in the backend
      evidence: attr.evidence.map((ref) => evidenceRef(ref, attr.source_kind, evidenceId)),
      ...(attr.disputed ? { disputed: true } : {}),
    })),
  }
}

function mapFinding(
  row: Wire.Finding, evidenceId: MapId, areas: Map<string, UI.AreaId>, homeownerFindings: Set<string | null>,
): UI.Finding {
  return {
    id: row.id, kind: row.kind === 'missing' ? 'gap' : row.kind, severity: row.severity,
    certainty: row.established ? 'established' : 'suspected',
    title: row.title, whyItMatters: row.detail, nextStep: row.next_action ?? '',
    actor: homeownerFindings.has(row.id) ? 'homeowner' : 'consultant',
    area: row.entity_ids.map((id) => areas.get(id)).find((area) => area && area !== 'overview') ?? 'overview',
    entityIds: row.entity_ids, itemIds: row.item_ids,
    evidence: row.evidence.map((ref) => evidenceRef(ref, row.source_kind, evidenceId)),
    blocksReadiness: row.blocks_readiness, state: row.state,
  }
}

const isUnknownOption = (option: { id: string; text: string }) =>
  option.id === 'unknown' || /^(i don.?t know|not sure|unknown)$/i.test(option.text.trim())

export function mapClarification(row: Wire.Clarification, evidenceId: MapId): UI.Clarification {
  let control: UI.ClarificationControl = { type: 'text' }
  if (row.kind === 'request_photo') {
    control = { type: 'upload', accept: 'photo' }
  } else if (row.kind === 'measurement') {
    control = { type: 'number', unit: row.unit ?? '' }
  } else if (row.options.some((option) => !isUnknownOption(option))) {
    control = { type: 'choice', options: row.options.filter((option) => !isUnknownOption(option)).map((option) => option.text) }
  }

  const response = row.response
  const labels = response?.choice_ids.map((id) => row.options.find((option) => option.id === id)?.text ?? id)
  const answer = response?.evidence_ids.length ? response.evidence_ids.map(evidenceId)
    : labels?.length ? labels.join(', ') : response?.text ?? undefined
  return {
    id: row.id, findingId: row.finding_id, question: row.question, control, respondent: row.target_role,
    state: response?.unknown ? 'unknown' : row.state === 'dismissed' ? 'answered' : row.state,
    answer, zone: row.zone ?? null,
  }
}

export const toDraft = (draft: UI.ClarificationDraft): Wire.ClarificationDraft => ({
  kind: draft.kind, question: draft.question, options: draft.options, unit: draft.unit ?? null,
  target_role: draft.respondent, item_ids: draft.itemIds,
})

const fromDraft = (draft: Wire.ClarificationDraft): UI.ClarificationDraft => ({
  kind: draft.kind, question: draft.question, options: draft.options, unit: draft.unit ?? null,
  respondent: draft.target_role, itemIds: draft.item_ids,
})

function mapAction(action: Wire.CopilotAction, evidenceId: MapId): UI.CopilotAction {
  switch (action.type) {
    case 'focus_item': return { type: action.type, itemId: action.item_id }
    case 'open_evidence': return { type: action.type, evidence: evidenceRef(action.evidence, null, evidenceId) }
    case 'highlight_entity': return { type: action.type, entityId: action.entity_id }
    case 'propose_correction': return { type: action.type, itemId: action.item_id, value: fromAnswer(action.value, evidenceId) }
    case 'propose_clarification': return { type: action.type, draft: fromDraft(action.draft) }
    case 'lookup_references': return { type: action.type, entityId: action.entity_id }
  }
}

export function mapCopilot(reply: Wire.CopilotReply, evidenceId: MapId): UI.CopilotReply {
  return {
    answer: reply.answer, unknowns: reply.unknowns, suggestions: reply.suggestions ?? [],
    citations: reply.citations.map((ref) => evidenceRef(ref, null, evidenceId)),
    actions: reply.actions.map((action) => mapAction(action, evidenceId)),
  }
}

export const mapFollowup = (row: Wire.Followup): UI.Followup => ({
  id: row.id, siteId: row.site_id, clarificationIds: row.clarification_ids, draftText: row.draft_text,
  sentText: row.sent_text, state: row.state, phoneSuffix: row.phone_suffix,
  providerMessageId: row.provider_message_id, error: row.error, inviteUrl: row.invite_url,
  createdAt: row.created_at, sentAt: row.sent_at,
})

export const mapReference = (row: Wire.ExternalReference): UI.ExternalReference => ({
  id: row.id, query: row.query, title: row.title, url: row.url, snippet: row.snippet,
  sourceKind: 'external', fetchedAt: row.fetched_at,
})

export const mapVisit = (row: Wire.Visit): UI.Visit => ({
  id: row.id, siteId: row.site_id, label: row.label, visitedAt: row.visited_at, createdAt: row.created_at,
})

type SnapshotRows = {
  site: Wire.SiteDetail
  checklist: Wire.ChecklistView
  evidence: Wire.Evidence[]
  graph: Wire.SiteGraph
  findings: Wire.Finding[] | null
  clarifications: Wire.Clarification[]
}

export function mapSnapshot(rows: SnapshotRows): UI.SiteSnapshot {
  const ids = new Map(rows.evidence.map((e) => [e.id, neutralId(e)]))
  const evidenceId = (id: string) => ids.get(id) ?? id
  // An item the copilot never published (no update, no value) is "not analysed yet", not "missing".
  const analysed = (row: Wire.ChecklistView['items'][number]) => row.updated_at !== null || row.value !== null
  const answers: Record<string, UI.ItemAnswer> = Object.fromEntries(rows.checklist.items.filter(analysed).map((row) => {
    // Keep visibility for display rows without counting them as answerable.
    const answer: UI.ItemAnswer = {
      itemId: row.item_id, value: row.value ? fromAnswer(row.value, evidenceId) : null,
      status: row.status ?? 'needs_human', applicability: row.applicability ?? 'pending', review: row.review_state,
      confidence: row.confidence ?? (row.confidence_label ? CONFIDENCE_FROM_LABEL[row.confidence_label] : Number.NaN), reason: row.reason ?? '', nextStep: row.next_action ?? undefined,
      evidence: row.evidence.map((ref) => evidenceRef(ref, row.source_kind, evidenceId)), changedInRevision: -1,
    }
    return [row.item_id, answer]
  }))
  const shown = rows.checklist.items.filter((row) => row.status !== null && row.applicability === 'shown')
  const answered = shown.filter((row) => row.status === 'filled').length
  const applicable = shown.length
  const entities = rows.graph.entities.map((row) => mapEntity(row, evidenceId))
  const areas = new Map(entities.map((entity) => [entity.id, entity.area]))
  const homeownerFindings = new Set(rows.clarifications.filter((row) => row.target_role === 'homeowner').map((row) => row.finding_id))
  const findings = (rows.findings ?? []).map((row) => mapFinding(row, evidenceId, areas, homeownerFindings))
  const open = findings.filter((finding) => finding.state === 'open')
  const ready = rows.site.readiness ?? rows.checklist.readiness
  const blockers = [...new Set([
    ...ready.blocking_finding_ids,
    ...open.filter((finding) => finding.blocksReadiness).map((finding) => finding.id),
  ])]
  const missingRequired = ready.unresolved_required_item_ids

  return {
    site: { ...mapSite(rows.site), answered, applicable, openActions: open.length },
    revision: rows.site.revision,
    checklist: rows.checklist.template,
    answers,
    evidence: mapEvidence(rows.evidence),
    entities,
    findings,
    clarifications: rows.clarifications.map((row) => mapClarification(row, evidenceId)),
    run: mapRun(rows.site.latest_run, rows.site.input_revision),
    readiness: {
      ready: rows.findings !== null && ready.ready && blockers.length === 0 && missingRequired.length === 0,
      blockers, missingRequired, answered, applicable,
    },
  }
}

export const transcriptSegments = (transcript: Wire.Transcript['segments']): UI.TranscriptSegment[] =>
  transcript.map((segment, index) => ({ ...segment, index, role: 'unknown' }))
