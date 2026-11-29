// Pure derivations for the RF report and its print document. Everything here reads the snapshot; nothing is invented.
import type { Entity, Finding, SiteSnapshot } from '@/api/types'
import type { Callout, HouseMarker } from '@/features/house'
import type { Tone } from '@/components/ui'
import { ACTOR_LABEL, citationCount, clock, evidenceById, factCount, isAnswerable, itemTitle, segmentStats } from '@/lib/domain'
import { valueText } from '@/features/why/answerText'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "Possible asbestos…" → "possible asbestos…", but "PV system" stays. */
const lowerFirst = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t)

// ---------- verdict

export type Verdict = { ready: boolean; headline: string; reason: string; blockers: Finding[]; missingRequired: number }

export function verdictOf(s: SiteSnapshot): Verdict {
  const blockers = s.readiness.blockers
    .map((id) => s.findings.find((f) => f.id === id))
    .filter((f): f is Finding => Boolean(f))
  const missingRequired = s.readiness.missingRequired.length
  if (s.readiness.ready)
    return { ready: true, headline: 'Ready.', reason: 'Nothing blocks planning and every required answer is in. A person still approves the handover.', blockers, missingRequired }

  const b = blockers.length
  const lead = b ? lowerFirst(blockers[0].title) : ''
  const open = plural(missingRequired, 'required answer is', 'required answers are')
  const reason =
    b && missingRequired
      ? `${plural(b, 'finding blocks', 'findings block')} planning, starting with ${lead}, and ${open} still open.`
      : b
        ? `${plural(b, 'finding blocks', 'findings block')} planning, starting with ${lead}; every required answer is in.`
        : `Nothing is flagged as blocking, but ${open} still open.`
  return { ready: false, headline: 'Not yet.', reason, blockers, missingRequired }
}

// ---------- needs attention, by who acts

const ACTOR_ORDER: Record<Finding['actor'], number> = { consultant: 0, planner: 1, homeowner: 2 }
const SEVERITY_ORDER: Record<Finding['severity'], number> = { high: 0, medium: 1, info: 2 }
export const ACTOR_TONE: Record<Finding['actor'], Tone> = { consultant: 'sun', planner: 'stone', homeowner: 'sky' }

export type AttentionRow = {
  finding: Finding
  /** The house marker number when the finding's component is drawn. */
  n?: number
  tone: HouseMarker['tone'] | null
  detail: string
  actor: string
}

/** Open findings: blockers first, then by who acts (you, planner, homeowner), then severity. */
export function attentionRows(s: SiteSnapshot, markers: HouseMarker[] = []): AttentionRow[] {
  const byEntity = new Map(markers.map((m) => [m.id, m]))
  return s.findings
    .filter((f) => f.state === 'open')
    .map((f, i) => ({ f, i }))
    .sort(
      (a, b) =>
        Number(b.f.blocksReadiness) - Number(a.f.blocksReadiness) ||
        ACTOR_ORDER[a.f.actor] - ACTOR_ORDER[b.f.actor] ||
        SEVERITY_ORDER[a.f.severity] - SEVERITY_ORDER[b.f.severity] ||
        a.i - b.i,
    )
    .map(({ f }) => {
      const marker = f.entityIds.map((id) => byEntity.get(id)).find(Boolean)
      const asked = s.clarifications.find((c) => c.findingId === f.id && c.state === 'open' && c.respondent === 'homeowner')
      return {
        finding: f,
        n: marker?.n,
        tone: marker?.tone ?? null,
        detail: asked ? 'Asked the homeowner · not answered yet' : f.nextStep,
        actor: ACTOR_LABEL[f.actor],
      }
    })
}

// ---------- checklist

export function checklistSummary(s: SiteSnapshot) {
  const segments = segmentStats(s)
  const answered = segments.reduce((n, seg) => n + seg.answered, 0)
  const applicable = segments.reduce((n, seg) => n + seg.applicable, 0)
  const answers = Object.values(s.answers)
  const notApplicable = answers.filter((a) => a.applicability === 'hidden').length
  const filled = answers.filter((a) => a.applicability === 'shown' && a.status === 'filled')
  const everyAnswerCited = filled.length > 0 && filled.every((a) => a.evidence.length > 0)
  return { segments, answered, applicable, notApplicable, everyAnswerCited }
}

/** "Step 1 - Grid operator registration" → "Grid operator registration". */
export const blockShort = (name: string) => name.replace(/^Step \d+\s*-\s*/, '')

/** The items of one segment from a `segmentStats` id ("block-segment"). */
export function segmentItems(s: SiteSnapshot, id: string) {
  const [b, i] = id.split('-').map(Number)
  const block = s.checklist.blocks[b]
  const segment = block?.segments[i]
  if (!segment) return null
  const items = segment.items.filter(isAnswerable).filter((item) => {
    const a = s.answers[item.id]
    return !a || a.applicability === 'shown'
  })
  return { block, segment, items }
}

// ---------- how we know

export function provenanceOf(s: SiteSnapshot) {
  const photos = s.evidence.filter((e) => e.kind === 'photo' && !e.derivedFrom).length
  const stills = s.evidence.reduce((n, e) => n + (e.kind === 'video' ? (e.keyframes?.length ?? 0) : 0), 0)
  const shown = Object.values(s.answers).filter((a) => a.applicability === 'shown')
  const answers = shown.filter((a) => a.status === 'filled').length
  // Held back: answers the publication policy would not publish as filled after the Skeptic's review
  // (AGENT_WORKFLOWS §6: contradicted → conflict, requires_expert → needs_human).
  const heldBack = shown.filter((a) => a.status === 'conflict' || a.status === 'needs_human').length
  return { photos, stills, facts: factCount(s), answers, citations: citationCount(s), heldBack }
}

// ---------- decided by a person

export type DecisionRow = { id: string; title: string; detail: string; at?: string; itemId?: string; findingId?: string }

export function decisionsOf(s: SiteSnapshot): DecisionRow[] {
  const rows: DecisionRow[] = []
  for (const a of Object.values(s.answers)) {
    const by = (a.history ?? []).filter((h) => h.by === 'professional')
    const last = by[by.length - 1]
    if (!last && a.review === 'unreviewed') continue
    const value = valueText(s, a.itemId, a.value)
    const detail =
      a.review === 'rejected' ? 'Rejected the draft answer' : last ? `Set to “${value ?? '—'}”` : `Accepted “${value ?? '—'}”`
    rows.push({ id: `a-${a.itemId}`, title: itemTitle(s, a.itemId), detail, at: last?.at, itemId: a.itemId })
  }
  for (const f of s.findings) {
    if (f.resolution?.by !== 'professional') continue
    const verb = f.state === 'dismissed' ? 'Dismissed' : f.state === 'accepted' ? 'Accepted' : 'Closed'
    rows.push({ id: `f-${f.id}`, title: f.title, detail: `${verb} · ${f.resolution.note}`, at: f.resolution.at, findingId: f.id })
  }
  for (const c of s.clarifications) {
    if (c.respondent !== 'professional' || c.state === 'open') continue
    const answer = c.state === 'unknown' ? 'Not known' : Array.isArray(c.answer) ? `${c.answer.length} file(s)` : (c.answer ?? '—')
    rows.push({ id: `c-${c.id}`, title: c.question, detail: `Answered “${answer}”` })
  }
  return rows.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
}

export const decisionTime = (row: DecisionRow) => (row.at ? clock(row.at) : '')

// ---------- house callouts

export function entityFindings(s: SiteSnapshot, entity: Entity) {
  return s.findings.filter((f) => entity.findingIds.includes(f.id) || f.entityIds.includes(entity.id))
}

function decidedByPerson(s: SiteSnapshot, entity: Entity) {
  const answered = entity.itemIds.some((id) => {
    const a = s.answers[id]
    return a && (a.review !== 'unreviewed' || a.history?.some((h) => h.by === 'professional'))
  })
  return answered || entityFindings(s, entity).some((f) => f.resolution?.by === 'professional')
}

function fromHomeowner(s: SiteSnapshot, entity: Entity) {
  const refs = [...entity.assertions.flatMap((a) => a.evidence), ...entity.itemIds.flatMap((id) => s.answers[id]?.evidence ?? [])]
  return refs.some((r) => evidenceById(s, r.evidenceId)?.contributor === 'homeowner')
}

/** The callout card for a marker: what it is, and the one fact that matters for planning. */
export function describeMarker(s: SiteSnapshot, marker: HouseMarker): Callout | null {
  const entity = marker.entity ?? s.entities.find((e) => e.id === marker.id)
  if (!entity) return null
  const open = entityFindings(s, entity).filter((f) => f.state === 'open')
  const detail = entity.assertions[0]?.value
  const shown = entity.itemIds.map((id) => s.answers[id]).filter((a) => a && a.applicability === 'shown')
  const answered = shown.filter((a) => a.status === 'filled').length

  let tag: Callout['tag']
  if (open.some((f) => f.blocksReadiness)) tag = { tone: 'coral', text: 'Blocks planning' }
  else if (decidedByPerson(s, entity)) tag = { tone: 'sun', text: 'Decided by a person' }
  else if (fromHomeowner(s, entity)) tag = { tone: 'sky', text: 'Photo from homeowner' }
  else if (open.some((f) => f.actor === 'homeowner')) tag = { tone: 'sky', text: 'Waiting for homeowner' }
  else if (open.some((f) => f.kind === 'conflict')) tag = { tone: 'sun', text: 'Sources disagree' }
  else if (shown.length) tag = { tone: answered === shown.length ? 'leaf' : 'stone', text: `${answered} of ${shown.length} answered` }
  else if (!entity.existing) tag = { tone: 'stone', text: 'Proposed' }
  return { title: entity.label, detail, tag }
}
