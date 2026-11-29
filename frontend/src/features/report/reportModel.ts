// RF report facts, all read from the snapshot. Readiness comes only from `readiness` (D24, D26), never inferred.
import type { AnswerValue, Applicability, EvidenceKind, SiteSnapshot } from '@/api/types'
import type { ChecklistItem, ConditionalAction } from '@/lib/checklist.types'

export type Who = 'you' | 'homeowner' | 'planner'
export const WHO_LABEL: Record<Who, string> = { you: 'You', homeowner: 'Homeowner · waiting', planner: 'Planner' }
// Ranked by who acts: what the professional can do now, then what waits on the homeowner, then the planner.
const WHO_RANK: Record<Who, number> = { you: 0, homeowner: 1, planner: 2 }

export type AttentionRow = {
  key: string
  what: string
  detail: string
  who: Who
  blocks: boolean // counts against readiness (a readiness blocker or a missing required item)
  booked: boolean // accepted blocker: confirmed and booked, still blocks (D26)
  itemId?: string // for "Why?"
}
export type BlockBar = { blockIndex: number; name: string; answered: number; applicable: number }
export type Verdict = { ready: boolean; word: 'Ready' | 'Not yet.'; left: number }
export type Provenance = { byKind: [EvidenceKind, number][]; professional: number; homeowner: number; facts: number }
export type ReportModel = { verdict: Verdict; attention: AttentionRow[]; bars: BlockBar[]; provenance: Provenance }

type Answerable = Extract<ChecklistItem, { type: 'Radio' | 'Checkbox' | 'Image' | 'Freetext' }>
const isAnswerable = (i: ChecklistItem): i is Answerable => ['Radio', 'Checkbox', 'Image', 'Freetext'].includes(i.type)

export function findItem(s: SiteSnapshot, itemId: string): ChecklistItem | undefined {
  for (const b of s.checklist.blocks) for (const seg of b.segments) for (const i of seg.items) if (i.id === itemId) return i
}
export const itemTitle = (s: SiteSnapshot, itemId: string) => {
  const i = findItem(s, itemId)
  return i && 'title' in i ? i.title : itemId
}

function selected(v: AnswerValue | null | undefined): string[] {
  if (v?.type === 'radio') return v.partId ? [v.partId] : []
  if (v?.type === 'checkbox') return v.partIds
  if (v?.type === 'image') return Object.keys(v.slots).filter((k) => v.slots[k].length > 0)
  return []
}

/** The answer as text for the document: option texts, the free text, or the attached evidence IDs. */
export function answerText(s: SiteSnapshot, itemId: string): string {
  const a = s.answers[itemId]
  const v = a?.value
  if (!a || !v || a.status === 'missing') return 'Missing'
  const item = findItem(s, itemId)
  const parts = item && 'parts' in item ? (item.parts as { id: string; text?: string; title?: string }[]) : []
  const name = (id: string) => parts.find((p) => p.id === id)?.text ?? parts.find((p) => p.id === id)?.title ?? id
  if (v.type === 'text') return v.text
  if (v.type === 'image') return Object.values(v.slots).flat().join(', ') || 'Missing'
  return selected(v).map(name).join(', ') || 'Missing'
}

/**
 * Visibility of an item. An answer carries the backend's applicability; an unanswered item is evaluated from its
 * conditions like the mock's readiness (`api/mock/checklist.ts`), so the bars sum to `readiness`.
 */
function visibility(s: SiteSnapshot, actions: (ConditionalAction | undefined)[], seen: Map<string, Applicability>): Applicability {
  let vis: Applicability = 'shown'
  for (const action of actions) {
    if (!action || vis === 'hidden') continue
    const ctl = s.answers[action.condition.itemId]
    const ctlVis = seen.get(action.condition.itemId)
    const v = ctl?.value
    if (ctl?.status !== 'filled' || !v || ctlVis === undefined || ctlVis === 'pending') return 'pending'
    const filled = ctlVis !== 'hidden' && selected(v).includes(action.condition.partId)
    const ok = filled === action.condition.filled
    if (action.action === 'show' ? !ok : ok) vis = 'hidden'
  }
  return vis
}

export type ShownItem = { block: SiteSnapshot['checklist']['blocks'][number]; segment: string; item: Answerable; answer?: SiteSnapshot['answers'][string] }

/** Every answerable item the report counts (visibility `shown`), in template order. The CSV export and the bars share it. */
export function shownItems(s: SiteSnapshot): ShownItem[] {
  const seen = new Map<string, Applicability>()
  const rows: ShownItem[] = []
  for (const b of s.checklist.blocks)
    for (const seg of b.segments)
      for (const i of seg.items) {
        if (!isAnswerable(i)) continue
        const a = s.answers[i.id]
        const vis = a ? a.applicability : visibility(s, [b.conditionalAction, seg.conditionalAction, i.conditionalAction], seen)
        seen.set(i.id, vis)
        if (vis === 'shown') rows.push({ block: b, segment: seg.name, item: i, answer: a })
      }
  return rows
}

export function checklistBars(s: SiteSnapshot): BlockBar[] {
  const shown = shownItems(s)
  // the dataset repeats block names per product ("Step 1 - Grid operator registration"); the first segment tells them apart
  const dup = new Set(s.checklist.blocks.map((b) => b.name).filter((n, i, all) => all.indexOf(n) !== i))
  return s.checklist.blocks.map((b, blockIndex) => {
    const mine = shown.filter((r) => r.block === b)
    const applicable = mine.length
    const answered = mine.filter((r) => r.answer?.status === 'filled').length
    return { blockIndex, name: dup.has(b.name) && b.segments[0]?.name ? `${b.name} · ${b.segments[0].name}` : b.name, answered, applicable }
  })
}

export function attentionRows(s: SiteSnapshot): AttentionRow[] {
  const { readiness } = s
  const blockerIds = new Set(readiness.blockers)
  const blockers = s.findings.filter((f) => blockerIds.has(f.id))
  const covered = new Set(blockers.flatMap((f) => f.itemIds))
  const rows: AttentionRow[] = [
    ...blockers.map((f): AttentionRow => ({
      key: f.id,
      what: f.title,
      detail: f.nextStep,
      who: f.actor === 'consultant' ? 'you' : f.actor,
      blocks: true,
      booked: f.state === 'accepted',
      itemId: f.itemIds[0],
    })),
    ...readiness.missingRequired.filter((id) => !covered.has(id)).map((id): AttentionRow => {
      const a = s.answers[id]
      return {
        key: id,
        what: itemTitle(s, id),
        detail: a?.nextStep ?? (a?.status === 'conflict' ? 'Sources disagree.' : 'Required, not answered yet.'),
        who: 'you',
        blocks: true,
        booked: false,
        itemId: id,
      }
    }),
    ...s.clarifications
      .filter((c) => c.state === 'open' && !(c.findingId && blockerIds.has(c.findingId)))
      .map((c): AttentionRow => {
        const f = s.findings.find((x) => x.id === c.findingId)
        return {
          key: c.id,
          what: c.question,
          detail: c.respondent === 'homeowner' ? 'Asked the homeowner, not answered yet.' : 'Open question for you.',
          who: c.respondent === 'homeowner' ? 'homeowner' : 'you',
          blocks: false,
          booked: false,
          itemId: f?.itemIds[0],
        }
      }),
  ]
  // Array.sort is stable: inside a group, blockers stay before missing items before questions.
  return rows.sort((a, b) => WHO_RANK[a.who] - WHO_RANK[b.who])
}

export function provenance(s: SiteSnapshot): Provenance {
  const { evidence } = s
  const kinds = new Map<EvidenceKind, number>()
  for (const e of evidence) kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1)
  return {
    byKind: [...kinds],
    professional: evidence.filter((e) => e.contributor === 'professional').length,
    homeowner: evidence.filter((e) => e.contributor === 'homeowner').length,
    // "facts" = entity assertions (the snapshot has no observation count; spec Assumptions).
    facts: s.entities.reduce((n, e) => n + e.assertions.length, 0),
  }
}

export function reportModel(s: SiteSnapshot): ReportModel {
  const { ready } = s.readiness
  const attention = attentionRows(s)
  return {
    // counted from the rows shown, so "N left" always matches the list
    verdict: { ready, word: ready ? 'Ready' : 'Not yet.', left: ready ? 0 : attention.filter((r) => r.blocks).length },
    attention,
    bars: checklistBars(s),
    provenance: provenance(s),
  }
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** "1 item left" while blocked; approval's disabled reason is "Blocked by N items". */
export const verdictLine = (v: Verdict) => (v.ready ? 'Nothing blocks planning.' : v.left ? `${plural(v.left, 'item')} left` : 'Not ready for planning yet.')
export const approveReason = (v: Verdict) => (v.ready ? null : v.left ? `Blocked by ${plural(v.left, 'item')}` : 'Not ready for planning yet.')
