// Frontend ↔ backend contract. Mirrors API_CONTRACT.md; change both together, only through the lead.
import type { Checklist } from '@/lib/checklist.types'

export type { Checklist } from '@/lib/checklist.types'

/** Sidebar areas of the workspace; every entity, finding and evidence item may belong to one. */
export type AreaId = 'overview' | 'roof' | 'electrical' | 'heating' | 'outdoor' | 'requirements'

// ---------- evidence

export type EvidenceKind = 'photo' | 'video' | 'transcript' | 'note' | 'human'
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
  /** Zone of the first linked entity (spec decision 6a); null or absent shows the "front door" marker. */
  zone?: Zone | null
  state: 'open' | 'answered' | 'unknown'
  answer?: string | string[] // evidence IDs for upload
}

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
  payload: { evidenceId?: string; findingId?: string; itemIds?: string[]; stage?: RunStage; message?: string }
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

// ---------- copilot (D28) and follow-ups (D30)

/** Typed actions change nothing until clicked. */
export type CopilotAction =
  | { type: 'focus_item'; itemId: string }
  | { type: 'open_evidence'; evidence: EvidenceRef }
  | { type: 'highlight_entity'; entityId: string }
  | { type: 'propose_correction'; itemId: string }
  | { type: 'propose_clarification'; question: string; respondent: 'professional' | 'homeowner' }
  | { type: 'lookup_references'; entityId: string }

export type CopilotReply = { answer: string; citations: EvidenceRef[]; unknowns: string[]; actions: CopilotAction[] }

export type Followup = {
  id: string
  clarificationIds: string[]
  draftText: string
  sentText: string | null
  state: 'draft' | 'sent' | 'failed'
  phoneSuffix: string | null // only the last 3 digits are ever stored
  error: string | null
  inviteUrl: string | null // set once sent or failed: copy it if the SMS did not go out
  createdAt: string
  sentAt: string | null
}

/** The one API surface the UI uses. `mockApi` implements it now; `httpApi` later, same shape. */
export interface Api {
  listSites(): Promise<SiteSummary[]>
  getSnapshot(siteId: string): Promise<SiteSnapshot>
  uploadEvidence(siteId: string, files: File[] | { kind: 'note' | 'transcript'; text: string }): Promise<Evidence[]>
  startRun(siteId: string): Promise<Run>
  reviewAnswer(siteId: string, itemId: string, cmd: ReviewCommand, expectedRevision: number): Promise<SiteSnapshot>
  actOnFinding(siteId: string, findingId: string, cmd: FindingCommand, expectedRevision: number): Promise<SiteSnapshot>
  answerClarification(siteId: string, clarificationId: string, answer: string | string[] | 'unknown'): Promise<SiteSnapshot>
  createInvitation(siteId: string): Promise<Invitation>
  /** Homeowner side, token-scoped */
  getInvitation(token: string): Promise<{ siteName: string; askedBy: string; requests: Clarification[] }>
  submitInvitation(token: string, clarificationId: string, answer: string | File[] | 'unknown'): Promise<void>
  exportHandover(siteId: string): Promise<Blob>
  askCopilot(siteId: string, question: string): Promise<CopilotReply>
  listFollowups(siteId: string): Promise<Followup[]>
  /** Drafts a text for the open homeowner requests (all of them when none are given). */
  draftFollowup(siteId: string, clarificationIds?: string[]): Promise<Followup>
  sendFollowup(siteId: string, followupId: string, text: string, phone: string): Promise<Followup>
  /** SSE in production; returns unsubscribe. */
  subscribe(siteId: string, afterCursor: number, onEvent: (e: RunEvent) => void): () => void
}
