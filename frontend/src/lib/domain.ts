// Shared, pure helpers every screen reads the snapshot through. No React here.
import type {
  Clarification,
  Evidence,
  EvidenceRef,
  Finding,
  ItemAnswer,
  SiteSnapshot,
  TranscriptSegment,
} from '@/api/types'
import type { ChecklistItem } from './checklist.types'
import { formatTime } from './utils'

// ---------- names

/** "Example property · Lindenweg 7" → "Lindenweg 7". The street is what installers say. */
export function shortName(name: string): string {
  // Both "Example property · Lindenweg 7" and the seed's "Demo house — Sonnenweg 12" put the street last.
  const parts = name.split(/\s[·—–]\s|·/).map((part) => part.trim()).filter(Boolean)
  return parts[parts.length - 1] ?? name
}

/** "Lindenweg 7, 14467 Potsdam" → "Potsdam". */
export function town(address: string): string {
  const tail = address.split(',').pop()?.trim() ?? ''
  return tail.replace(/^\d{4,5}\s+/, '') || address
}

const SCOPE_LABEL = { pv: 'PV', battery: 'battery', heat_pump: 'heat pump' } as const
export const scopeLabel = (scope: SiteSnapshot['site']['scope']) => scope.map((s) => SCOPE_LABEL[s]).join(', ')

export function visitDay(iso: string | null | undefined): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function clock(iso: string | null | undefined): string {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

// ---------- phase (spec: Assumptions)

export type Phase = 'start' | 'working' | 'needs_you' | 'report'

export function openBlockers(s: SiteSnapshot): Finding[] {
  return s.findings.filter((f) => f.state === 'open' && f.blocksReadiness)
}

export function openProfessionalQuestions(s: SiteSnapshot): Clarification[] {
  return s.clarifications.filter((c) => c.state === 'open' && c.respondent === 'professional')
}

export function openHomeownerRequests(s: SiteSnapshot): Clarification[] {
  return s.clarifications.filter((c) => c.state === 'open' && c.respondent === 'homeowner')
}

/** No evidence → start; run running → working; open blockers or professional questions → needs you; else report. */
export function phaseOf(s: SiteSnapshot): Phase {
  if (s.evidence.length === 0) return 'start'
  if (s.run.status === 'running') return 'working'
  if (s.run.status === 'idle') return 'start'
  // A run that stopped before it found anything has no result to show: go back to the files, with a retry.
  if (s.run.status === 'failed' && !hasResult(s)) return 'start'
  if (openBlockers(s).length > 0 || openProfessionalQuestions(s).length > 0) return 'needs_you'
  return 'report'
}

/** True once some analysis has landed: an answer, a finding or a component. */
export const hasResult = (s: SiteSnapshot) => s.readiness.answered > 0 || s.findings.length > 0 || s.entities.length > 0

/** "Potsdam · PV, battery" without stray separators when a part is empty. */
export const joinParts = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')

/** Failed or stale overlays the current phase (X1); the canvas keeps the last result. */
export const isDegraded = (s: SiteSnapshot) => s.run.status === 'failed' || s.run.status === 'stale'

/** Things that need a person now: open blocker findings first, then professional questions. */
export type Need =
  | { kind: 'finding'; id: string; finding: Finding }
  | { kind: 'question'; id: string; clarification: Clarification }

export function needsYou(s: SiteSnapshot): Need[] {
  const blockers = openBlockers(s).map((finding) => ({ kind: 'finding' as const, id: finding.id, finding }))
  const linked = new Set(blockers.map((b) => b.id))
  const questions = openProfessionalQuestions(s)
    .filter((c) => !c.findingId || !linked.has(c.findingId))
    .map((clarification) => ({ kind: 'question' as const, id: clarification.id, clarification }))
  return [...blockers, ...questions]
}

// ---------- evidence and citations

export const evidenceById = (s: Pick<SiteSnapshot, 'evidence'>, id: string) => s.evidence.find((e) => e.id === id)

/** "photo-23" → "23". Non-photo IDs pass through. */
export const photoNumber = (id: string) => id.replace(/^photo-0?/, '')

export function segmentOf(s: Pick<SiteSnapshot, 'evidence'>, ref: EvidenceRef): TranscriptSegment | undefined {
  if (ref.segmentIndex === undefined) return undefined
  return evidenceById(s, ref.evidenceId)?.segments?.[ref.segmentIndex]
}

/** The short chip text: "photo 23", "10:53", "clip 0:42", "note". */
export function citeLabel(s: Pick<SiteSnapshot, 'evidence'>, ref: EvidenceRef): string {
  const ev = evidenceById(s, ref.evidenceId)
  if (ref.segmentIndex !== undefined) {
    const seg = segmentOf(s, ref)
    return seg ? formatTime(seg.timeSeconds) : `line ${ref.segmentIndex + 1}`
  }
  if (ref.tSeconds !== undefined) return `clip ${formatTime(ref.tSeconds)}`
  if (!ev) return ref.evidenceId
  if (ev.kind === 'photo') return `photo ${photoNumber(ev.id)}`
  if (ev.kind === 'video') return 'clip'
  if (ev.kind === 'transcript') return 'transcript'
  return ev.contributor === 'homeowner' ? 'homeowner' : 'note'
}

/** The image to show for a ref: the photo itself, or the video keyframe nearest the cited second. */
export function refImage(s: Pick<SiteSnapshot, 'evidence'>, ref: EvidenceRef): string | undefined {
  const ev = evidenceById(s, ref.evidenceId)
  if (!ev) return undefined
  if (ev.kind === 'photo') return ev.thumbUrl ?? ev.url
  if (ev.kind === 'video' && ev.keyframes?.length) {
    const t = ref.tSeconds ?? 0
    const nearest = [...ev.keyframes].sort((a, b) => Math.abs(a.tSeconds - t) - Math.abs(b.tSeconds - t))[0]
    return nearest.url
  }
  return undefined
}

export const firstImageRef = (s: Pick<SiteSnapshot, 'evidence'>, refs: EvidenceRef[]) =>
  refs.find((r) => refImage(s, r) !== undefined)

export const isPhotoLike = (e: Evidence) => e.kind === 'photo' || e.kind === 'video'

// ---------- checklist

export type SegmentStat = { id: string; block: string; name: string; answered: number; applicable: number; open: number }

type Answerable = Extract<ChecklistItem, { type: 'Radio' | 'Checkbox' | 'Image' | 'Freetext' }>
export const isAnswerable = (item: ChecklistItem): item is Answerable =>
  item.type === 'Radio' || item.type === 'Checkbox' || item.type === 'Image' || item.type === 'Freetext'

export function allItems(s: SiteSnapshot) {
  return s.checklist.blocks.flatMap((block) =>
    block.segments.flatMap((segment) => segment.items.map((item) => ({ block, segment, item }))),
  )
}

/** Per-segment bars for the report; "answered" counts filled answers that are shown. */
export function segmentStats(s: SiteSnapshot): SegmentStat[] {
  return s.checklist.blocks.flatMap((block, b) =>
    block.segments
      .map((segment, i) => {
        let answered = 0
        let applicable = 0
        let open = 0
        for (const item of segment.items) {
          if (!isAnswerable(item)) continue
          const a: ItemAnswer | undefined = s.answers[item.id]
          if (a && a.applicability !== 'shown') continue
          applicable++
          if (a?.status === 'filled') answered++
          else open++
        }
        return { id: `${b}-${i}`, block: block.name, name: segment.name, answered, applicable, open }
      })
      .filter((seg) => seg.applicable > 0),
  )
}

export function itemTitle(s: SiteSnapshot, itemId: string): string {
  for (const block of s.checklist.blocks)
    for (const segment of block.segments)
      for (const item of segment.items) if (item.id === itemId) return 'title' in item ? item.title : itemId
  return itemId
}

/** The segment name ("PV system") when another item shares this item's title (Reonic repeats some questions per product), else null. */
export function itemPlace(s: SiteSnapshot, itemId: string): string | null {
  const title = itemTitle(s, itemId)
  let twins = 0
  let place: string | null = null
  for (const block of s.checklist.blocks)
    for (const segment of block.segments)
      for (const item of segment.items) {
        if (!('title' in item) || item.title !== title) continue
        twins++
        if (item.id === itemId) place = segment.name
      }
  return twins > 1 ? place : null
}

/** Count of distinct evidence citations across published answers. */
export function citationCount(s: SiteSnapshot): number {
  return Object.values(s.answers).reduce((n, a) => n + a.evidence.length, 0)
}

export function factCount(s: SiteSnapshot): number {
  return s.entities.reduce((n, e) => n + e.assertions.length, 0)
}

export const ACTOR_LABEL: Record<Finding['actor'], string> = {
  consultant: 'You',
  planner: 'Planner',
  homeowner: 'Homeowner',
}
