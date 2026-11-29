import type {
  AnswerStatus, Applicability, Checklist, ClarificationKind, ReviewState, RunEventKind, Severity, Zone,
} from '../types'

// Wire types from backend/openapi.json. Checklist templates arrive in their original form.
export type Actor = 'ai' | 'professional' | 'homeowner'
export type Role = Exclude<Actor, 'ai'>
export type Source = 'visual_observation' | 'reported' | 'inferred' | 'external' | 'human'
export type Me = { role: Role; display_name?: string | null; email?: string | null; site_id?: string | null }
export type Site = {
  id: string
  name: string
  address: string | null
  revision: number
  input_revision: number
  created_at: string
}
export type SiteDetail = Site & {
  checklist_id: string | null
  readiness: Readiness | null
  counts: Record<AnswerStatus | 'pending', number> | null
  latest_run: Run | null
}
export type Readiness = {
  ready: boolean
  blocking_finding_ids: string[]
  unresolved_required_item_ids: string[]
}
export type Run = {
  id: string
  site_id: string
  input_revision: number
  mode: 'initial' | 'incremental' | 'correction'
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'stale' | 'interrupted'
  model: string | null
  model_calls: number
  error: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}
export type RunEvent = {
  cursor: number
  site_id: string
  run_id: string | null
  revision: number
  kind: RunEventKind
  payload: Record<string, unknown>
  created_at: string
}
export type AnswerValue =
  | { type: 'Radio'; part_id: string | null }
  | { type: 'Checkbox'; part_ids: string[] }
  | { type: 'Freetext'; text: string }
  | { type: 'Image'; slots: Record<string, string[]> }
export type ItemState = {
  item_id: string
  item_type: string
  status: AnswerStatus | null
  applicability: Applicability
  review_state: ReviewState
  value: AnswerValue | null
  confidence: number | null
  confidence_label: 'high' | 'medium' | 'low' | null
  source_kind: Source | null
  reason: string | null
  next_action: string | null
  evidence: EvidenceRef[]
  finding_ids: string[]
  updated_by: Actor | null
  updated_at: string | null
}
export type ChecklistView = {
  id: string
  site_id: string
  revision: number
  template: Checklist
  applicability: Record<string, Applicability>
  items: ItemState[]
  readiness: Readiness
}
export type EvidenceRef = {
  evidence_id: string
  source_id: string
  locator:
    | { type: 'whole_image' }
    | { type: 'transcript_segment'; segment: number; quote: string }
    | { type: 'video_time'; t_seconds: number }
}
export type Evidence = {
  id: string
  site_id: string
  visit_id: string | null
  source_id: string
  kind: 'photo' | 'video' | 'transcript' | 'note' | 'keyframe' | 'voice_note'
  filename: string | null
  content_type: string
  size_bytes: number
  sha256: string
  duration_seconds: number | null
  derived_from: { evidence_id: string; t_seconds: number } | null
  clarification_id: string | null
  uploaded_by: Actor
  processing: 'pending' | 'processed' | 'failed'
  created_at: string
}
export type Transcript = {
  segments: { timeSeconds: number; speaker: string; text: string }[]
}
export type SiteGraph = {
  entities: {
    id: string
    type: string
    label: string
    zone: Zone
    status: AnswerStatus | null
    attributes: { name: string; value: unknown; disputed: boolean; source_kind: Source; evidence: EvidenceRef[] }[]
    evidence: EvidenceRef[]
    item_ids: string[]
    finding_ids: string[]
    clarification_ids?: string[]
    references?: ExternalReference[]
  }[]
  relationships: {
    id: string
    predicate: string
    from_entity_id: string
    to_entity_id: string
    source_kind: Source
    evidence: EvidenceRef[]
  }[]
}
export type Finding = {
  id: string
  site_id: string
  kind: 'missing' | 'conflict' | 'risk' | 'quality'
  severity: Severity
  state: 'open' | 'accepted' | 'dismissed'
  established: boolean
  blocks_readiness: boolean
  title: string
  detail: string
  next_action: string | null
  source_kind: Source
  item_ids: string[]
  entity_ids: string[]
  evidence: EvidenceRef[]
  created_at: string
  updated_at: string
}
export type Clarification = {
  id: string
  site_id: string
  finding_id: string | null
  kind: ClarificationKind
  question: string
  options: { id: string; text: string }[]
  unit?: string | null
  target_role: Role
  item_ids: string[]
  state: 'open' | 'answered' | 'dismissed'
  response: {
    choice_ids: string[]
    text: string | null
    unknown: boolean
    evidence_ids: string[]
    responded_by: Actor
    responded_at: string
  } | null
  created_at: string
  zone?: Zone | null
}
export type ClarificationDraft = {
  kind: ClarificationKind
  question: string
  options: string[]
  unit?: string | null
  target_role: Role
  item_ids: string[]
}
export type ClarificationIn = ClarificationDraft & { expected_revision: number; finding_id?: string | null }
export type CopilotAction =
  | { type: 'focus_item'; item_id: string }
  | { type: 'open_evidence'; evidence: EvidenceRef }
  | { type: 'highlight_entity'; entity_id: string }
  | { type: 'propose_correction'; item_id: string; value: AnswerValue }
  | { type: 'propose_clarification'; draft: ClarificationDraft }
  | { type: 'lookup_references'; entity_id: string }
export type CopilotReply = { answer: string; citations: EvidenceRef[]; unknowns: string[]; actions: CopilotAction[]; suggestions?: string[] }
export type Followup = {
  id: string
  site_id: string
  clarification_ids: string[]
  draft_text: string
  sent_text: string | null
  state: 'draft' | 'sent' | 'failed'
  phone_suffix: string | null
  provider_message_id: string | null
  error: string | null
  invite_url: string | null
  created_at: string
  sent_at: string | null
}
export type ExternalReference = {
  id: string
  query: string
  title: string
  url: string
  snippet: string
  source_kind: 'external'
  fetched_at: string
}
export type HouseEntity = { type: string; zone: Zone; existing: boolean }
export type ClarificationResponse = {
  choice_ids?: string[]
  text?: string
  unknown?: boolean
  evidence_ids?: string[]
}
export type Invite = { id: string; url: string; expires_at: string }
export type Handover = { id: string; revision: number }
export type Visit = { id: string; site_id: string; label: string; visited_at: string | null; created_at: string }
