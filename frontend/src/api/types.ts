// Frontend ↔ backend contract. Mirrors API_CONTRACT.md; change both together, only through the lead.
import type { Checklist } from '@/lib/checklist.types'

export type { Checklist } from '@/lib/checklist.types'

/** Sidebar areas of the workspace; every entity, finding and evidence item may belong to one. */
export type AreaId = 'overview' | 'roof' | 'electrical' | 'heating' | 'outdoor' | 'requirements'

// ---------- evidence

export type EvidenceKind = 'photo' | 'video' | 'transcript' | 'note' | 'voice_note' | 'human'
export type EvidenceProcessing = 'uploaded' | 'processing' | 'processed' | 'failed'

export type TranscriptSegment = {
  index: number // array index in the Reonic transcript = segment ID
  timeSeconds: number
  speaker: string // "Speaker 1"
  role: 'consultant' | 'homeowner' | 'unknown' // inferred, marked as such in UI
  text: string
}

export type Keyframe = { tSeconds: number; url: string; evidenceId: string } // derived photo evidence

export type Evidence = {
  id: string // neutral: photo-07, video-01, transcript-1, note-01
  kind: EvidenceKind
  label: string // short human label, e.g. "Meter cabinet, door open"
  area: AreaId | null // null = unassigned
  processing: EvidenceProcessing
  contributor: 'professional' | 'homeowner'
  addedAt: string // ISO UTC
  url?: string // photo/video original
  thumbUrl?: string
  durationSeconds?: number // video
  keyframes?: Keyframe[] // video, after processing
  derivedFrom?: { videoId: string; tSeconds: number } // keyframe photos
  segments?: TranscriptSegment[] // transcript
  text?: string // note / human input
  qualityIssues?: string[] // "blurry", "label unreadable"
}

/** How we know something. Shown as: seen, said, inferred, external, confirmed. */
export type SourceKind = 'seen' | 'said' | 'inferred' | 'external' | 'confirmed'

/** Pointer into one evidence item. Exactly one locator for videos/transcripts. */
export type EvidenceRef = {
  evidenceId: string
  sourceKind: SourceKind
  tSeconds?: number // video moment
  segmentIndex?: number // transcript segment
  quote?: string // exact transcript quote
  note?: string // one-line observation
}

// ---------- checklist answers

export type AnswerStatus = 'filled' | 'missing' | 'conflict' | 'needs_human'
export type Applicability = 'shown' | 'hidden' | 'pending'
// 'reopened': new evidence contradicts a reviewed answer (backend spec D24)
export type ReviewState = 'unreviewed' | 'accepted' | 'corrected' | 'rejected' | 'reopened'

export type AnswerValue =
  | { type: 'radio'; partId: string | null }
  | { type: 'checkbox'; partIds: string[] }
  | { type: 'text'; text: string }
  | { type: 'image'; slots: Record<string, string[]> } // ImagePart.id → evidence IDs

export type ItemAnswer = {
  itemId: string
  value: AnswerValue | null
  status: AnswerStatus
  applicability: Applicability
  review: ReviewState
  confidence: number // 0..1; UI shows High ≥ 0.8, Medium ≥ 0.5, else Low (D16)
  reason: string // short, why this value
  evidence: EvidenceRef[]
  nextStep?: string // when unresolved
  changedInRevision: number
  history?: { revision: number; value: AnswerValue | null; by: 'copilot' | 'professional'; at: string }[]
}

// ---------- knowledge

export type EntityType =
  | 'roof'
  | 'meter_cabinet'
  | 'house_connection'
  | 'heating_system'
  | 'hot_water_tank'
  | 'heat_pump_location'
  | 'wall_opening'
  | 'battery_location'
  | 'inverter_location'
  | 'context' // the building, site, a space or a customer wish: shapes the drawing or the plan, never a marker
  | 'other'

/** Coarse zone on the schematic 3D house (backend spec: `zone`). 'unplaced' = listed beside the canvas, never guessed. */
export type Zone = 'roof' | 'attic' | 'living' | 'basement' | 'utility_room' | 'outside' | 'grid_connection' | 'unplaced'

export type Assertion = {
  key: string // "material", "age_years", "main_fuse_a"
  label: string // "Roof covering"
  value: string // "Corrugated fibre cement"
  sourceKind: SourceKind
  confidence: number
  evidence: EvidenceRef[]
  disputed?: boolean
  competing?: { value: string; evidence: EvidenceRef[] }[] // kept, never merged away
}

export type Entity = {
  id: string // ent-roof
  type: EntityType
  label: string // "Main roof"
  area: AreaId
  zone: Zone
  existing: boolean // false = installation candidate (never drawn as installed)
  assertions: Assertion[]
  itemIds: string[] // checklist items this entity informs
  findingIds: string[]
  clarificationIds?: string[]
  references?: ExternalReference[]
}

// ---------- findings and clarifications

export type FindingKind = 'gap' | 'conflict' | 'risk' | 'quality'
// Backend spec D24. Readiness is decided by `blocksReadiness` (set by code), never by severity.
export type Severity = 'high' | 'medium' | 'info'

export type Finding = {
  id: string // fnd-asbestos
  kind: FindingKind
  severity: Severity
  certainty: 'suspected' | 'established'
  title: string // "Possible asbestos-containing fibre cement"
  whyItMatters: string
  nextStep: string
  actor: 'consultant' | 'planner' | 'homeowner'
  area: AreaId
  entityIds: string[]
  itemIds: string[]
  evidence: EvidenceRef[] // a gap names what is absent in `title`/`nextStep`
  blocksReadiness: boolean
  // open → accepted (professional confirms) | dismissed (with note) | resolved (closed by later evidence; mock-only until the backend confirms)
  state: 'open' | 'accepted' | 'dismissed' | 'resolved'
  resolution?: { by: 'professional' | 'homeowner'; at: string; note: string }
}

export type ClarificationControl =
  | { type: 'choice'; options: string[] }
  | { type: 'number'; unit: string } // "A", "m", "kWh"
  | { type: 'upload'; accept: 'photo' | 'video' | 'both' }
  | { type: 'text' }

export type Clarification = {
  id: string
  findingId: string | null
  question: string
  example?: string // homeowner-friendly example
  control: ClarificationControl // always plus an explicit "I don't know"
  respondent: 'professional' | 'homeowner'
  state: 'open' | 'answered' | 'unknown'
  answer?: string | string[] // evidence IDs for upload
  zone?: Zone | null // where it sits on the house; null = no linked entity or they disagree ("front door")
}

export type ClarificationKind =
  | 'request_photo' | 'single_choice' | 'multiple_choice' | 'free_text' | 'confirm_observation' | 'professional_review'
  | 'measurement'

/** A question to ask (backend ClarificationDraft); the copilot proposes these too. "I don't know" is always added. */
export type ClarificationDraft = {
  kind: ClarificationKind
  question: string
  options: string[]
  unit?: string | null // measurement only, e.g. "A"
  respondent: 'professional' | 'homeowner'
  itemIds: string[]
}

/** `findingId` set = "request evidence" on that finding. */
export type ClarificationInput = ClarificationDraft & { findingId?: string }

// ---------- copilot, follow-ups, references, house

export type CopilotAction =
  | { type: 'focus_item'; itemId: string }
  | { type: 'open_evidence'; evidence: EvidenceRef }
  | { type: 'highlight_entity'; entityId: string }
  | { type: 'propose_correction'; itemId: string; value: AnswerValue } // accept → reviewAnswer 'correct'
  | { type: 'propose_clarification'; draft: ClarificationDraft } // create → createClarification
  | { type: 'lookup_references'; entityId: string } // look up → lookupReferences

export type CopilotReply = {
  answer: string
  citations: EvidenceRef[]
  unknowns: string[] // what the evidence does not show
  actions: CopilotAction[]
  suggestions: string[] // up to 3 follow-up questions to offer next
}

/** Homeowner SMS follow-up. A failed send still resolves: `error: 'vonage_unconfigured'` = no SMS, copy `inviteUrl`. */
export type Followup = {
  id: string
  siteId: string
  clarificationIds: string[]
  draftText: string
  sentText: string | null // approved text plus the invite link
  state: 'draft' | 'sent' | 'failed'
  phoneSuffix: string | null // already masked by the backend, e.g. "***123"
  providerMessageId: string | null
  error: 'vonage_unconfigured' | (string & {}) | null
  inviteUrl: string | null // only in the send response, never in listFollowups
  createdAt: string
  sentAt: string | null
}

/** Web reference for identified equipment; never evidence of the site's condition. */
export type ExternalReference = {
  id: string
  query: string
  title: string
  url: string
  snippet: string
  sourceKind: 'external'
  fetchedAt: string
}

/** Homeowner-safe entity: what and where only (no labels, values or findings). */
export type HouseEntity = { type: EntityType; zone: Zone; existing: boolean }

export type Visit = {
  id: string
  siteId: string
  label: string
  visitedAt: string | null
  createdAt: string
}

/** A2UI v0.9 server-to-client messages for one clarification (backend `GET …/clarifications/{cid}/a2ui`, D29). */
export type A2uiComponent =
  | { id: string; component: 'Column'; children: string[] }
  | { id: string; component: 'Text'; text: string }
  | {
      id: string
      component: 'ChoicePicker'
      variant: 'mutuallyExclusive' | 'multipleSelection'
      options: { label: string; value: string }[]
      value: { path: string }
    }
  | {
      id: string
      component: 'TextField'
      label: string
      value: { path: string }
      variant?: 'number' | 'longText' | 'shortText'
    }
  | {
      id: string
      component: 'Button'
      child: string
      variant?: string
      action: { event: { name: string; context: Record<string, unknown> } }
    }

export type A2uiMessage =
  | { version: string; createSurface: { surfaceId: string; catalogId: string } }
  | { version: string; updateComponents: { surfaceId: string; components: A2uiComponent[] } }
  | { version: string; updateDataModel: { surfaceId: string; path: string; value: Record<string, unknown> } }

// ---------- site, runs, snapshot

export type RunStatus = 'idle' | 'running' | 'completed' | 'partial' | 'failed' | 'stale'
export type RunStage = 'planning' | 'extracting' | 'linking' | 'analysing' | 'verifying' | 'publishing'

export type Run = {
  id: string
  status: RunStatus
  stage: RunStage | null
  processedSources: number
  totalSources: number
  startedAt: string | null
  finishedAt: string | null
  error?: string
}

export type SiteSummary = {
  id: string
  name: string // "Example property · Musterstraße 12"
  address: string
  isDemo: boolean
  visitLabel: string // "Visit 01"
  scope: ('pv' | 'battery' | 'heat_pump')[]
  lastUpdated: string
  openActions: number
  answered: number
  applicable: number
}

export type Readiness = {
  ready: boolean
  blockers: string[] // finding IDs with blocksReadiness && state open
  missingRequired: string[] // shown required item IDs that are missing or conflict (also block readiness)
  answered: number
  applicable: number
}

/** Everything the workspace renders; the snapshot is the truth, events only say "refetch". */
export type SiteSnapshot = {
  site: SiteSummary
  revision: number
  checklist: Checklist
  answers: Record<string, ItemAnswer> // by item ID
  evidence: Evidence[]
  entities: Entity[]
  findings: Finding[]
  clarifications: Clarification[]
  run: Run
  readiness: Readiness
}

// ---------- live progress (ARCHITECTURE §8 is the only vocabulary)

export type RunEventKind =
  | 'analysis.started'
  | 'stage.started'
  | 'evidence.processed'
  | 'finding.proposed'
  | 'finding.reviewed'
  | 'answer.published'
  | 'clarification.required'
  | 'analysis.completed'
  | 'analysis.failed'

export type RunEvent = {
  cursor: number
  siteId: string
  runId: string
  revision: number
  kind: RunEventKind
  payload: { evidenceId?: string; findingId?: string; clarificationId?: string; itemIds?: string[]; stage?: RunStage; message?: string }
  at: string
}

// ---------- commands

export type ReviewCommand =
  | { action: 'accept' }
  | { action: 'reject'; note?: string }
  | { action: 'correct'; value: AnswerValue; note?: string }

export type FindingCommand =
  | { action: 'accept'; note?: string }
  | { action: 'dismiss'; note: string }
  | { action: 'request_evidence'; clarification: Omit<Clarification, 'id' | 'state'> }

export type Invitation = { token: string; siteId: string; url: string; expiresAt: string }

/** The one API surface the UI uses. `mockApi` implements it now; `httpApi` later, same shape. */
export interface Api {
  listSites(): Promise<SiteSummary[]>
  /** A new visit: the site with the default checklist attached, ready for evidence. */
  createSite(input: { name: string; address: string }): Promise<SiteSummary>
  getSnapshot(siteId: string): Promise<SiteSnapshot>
  uploadEvidence(siteId: string, files: File[] | { kind: 'note' | 'transcript'; text: string }): Promise<Evidence[]>
  startRun(siteId: string): Promise<Run>
  reviewAnswer(siteId: string, itemId: string, cmd: ReviewCommand, expectedRevision: number): Promise<SiteSnapshot>
  actOnFinding(siteId: string, findingId: string, cmd: FindingCommand, expectedRevision: number): Promise<SiteSnapshot>
  answerClarification(siteId: string, clarificationId: string, answer: string | string[] | 'unknown'): Promise<SiteSnapshot>
  createInvitation(siteId: string): Promise<Invitation>
  /** Demo persona switch back (D31): drops a homeowner session this browser took by opening an invite. */
  asProfessional(): Promise<void>
  /** Homeowner side, token-scoped */
  getInvitation(token: string): Promise<{ siteId: string; siteName: string; askedBy: string; requests: Clarification[] }>
  submitInvitation(token: string, clarificationId: string, answer: string | File[] | 'unknown'): Promise<void>
  exportHandover(siteId: string): Promise<Blob>
  /** Approves the handover at this revision; the backend refuses while anything blocks readiness (D24, D26). */
  approveHandover(siteId: string, expectedRevision: number): Promise<{ id: string; revision: number }>
  /** `onThinking` gets a short topic line each time the copilot moves on while it thinks (D47). */
  askCopilot(siteId: string, question: string, onThinking?: (topic: string) => void): Promise<CopilotReply>
  /** A recorded question → the text that was heard. Nothing is stored. */
  transcribeQuestion(siteId: string, audio: File): Promise<string>
  createClarification(siteId: string, input: ClarificationInput, expectedRevision: number): Promise<Clarification>
  listFollowups(siteId: string): Promise<Followup[]>
  /** No `clarificationIds`: every open homeowner request. */
  draftFollowup(siteId: string, input: { clarificationIds?: string[] }): Promise<Followup>
  /** `phone` in E.164; the backend keeps only the last 3 digits. */
  sendFollowup(siteId: string, followupId: string, input: { text: string; phone: string }): Promise<Followup>
  listReferences(siteId: string, entityId: string): Promise<ExternalReference[]>
  lookupReferences(siteId: string, entityId: string): Promise<ExternalReference[]>
  getClarificationA2ui(siteId: string, clarificationId: string): Promise<A2uiMessage[]>
  listVisits(siteId: string): Promise<Visit[]>
  createVisit(siteId: string, input: { label: string; visitedAt?: string | null }): Promise<Visit>
  /** Professional or this site's homeowner. */
  getHouse(siteId: string): Promise<HouseEntity[]>
  /** SSE in production; returns unsubscribe. */
  subscribe(siteId: string, afterCursor: number, onEvent: (e: RunEvent) => void): () => void
  /** Everything that has happened on the site so far (the activity log). */
  listEvents(siteId: string): Promise<RunEvent[]>
}
