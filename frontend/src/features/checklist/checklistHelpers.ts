import type { Applicability, AreaId, Checklist, ItemAnswer } from '@/api/types'
import type { ChecklistFilter } from '@/lib/selection'
import type {
  ChecklistBlock,
  ChecklistItem,
  ChecklistSegment,
  ConditionalAction,
} from '@/lib/checklist.types'

export const ANSWERABLE_TYPES = new Set<ChecklistItem['type']>(['Radio', 'Checkbox', 'Freetext', 'Image'])

export function isAnswerableItem(item: ChecklistItem): boolean {
  return ANSWERABLE_TYPES.has(item.type)
}

/** Map a template segment + block name to a workspace AreaId for sidebar filtering. */
export function segmentArea(blockName: string, segmentName: string): Exclude<AreaId, 'overview'> {
  const b = blockName.toLowerCase()
  const s = segmentName.toLowerCase()
  if (s.includes('roof')) return 'roof'
  if (s.includes('meter cabinet') || b.includes('grid operator')) return 'electrical'
  if (s.includes('indoor')) return 'heating'
  if (s.includes('outdoor')) return 'outdoor'
  if (s.includes('basic') || s.includes('building') || s.includes('scaffolding')) return 'requirements'
  return 'requirements'
}

export const AREA_LABELS: Record<AreaId, string> = {
  overview: 'Overview',
  roof: 'Roof',
  electrical: 'Electrical',
  heating: 'Heating',
  outdoor: 'Outdoor',
  requirements: 'Requirements',
}

function evalCondition(
  ca: ConditionalAction,
  answers: Record<string, ItemAnswer>,
): Applicability {
  const target = answers[ca.condition.itemId]
  const v = target?.value
  if (target?.status !== 'filled' || target.applicability === 'pending' || !v) return 'pending'
  if (v.type === 'radio' && v.partId === null) return 'pending'
  let isPartFilled = false
  if (target.applicability === 'hidden') isPartFilled = false
  else if (v.type === 'radio') isPartFilled = v.partId === ca.condition.partId
  else if (v.type === 'checkbox') isPartFilled = v.partIds.includes(ca.condition.partId)
  else if (v.type === 'image') isPartFilled = (v.slots[ca.condition.partId]?.length ?? 0) > 0
  const holds = isPartFilled === ca.condition.filled
  return ca.action === 'show' ? (holds ? 'shown' : 'hidden') : holds ? 'hidden' : 'shown'
}

export function getItemVisibility(
  item: ChecklistItem,
  segment: ChecklistSegment,
  block: ChecklistBlock,
  answers: Record<string, ItemAnswer>,
): { applicability: Applicability; dependsOn?: string } {
  for (const action of [block.conditionalAction, segment.conditionalAction, item.conditionalAction]) {
    if (!action) continue
    const applicability = evalCondition(action, answers)
    if (applicability === 'pending') return { applicability, dependsOn: action.condition.itemId }
    if (applicability === 'hidden') return { applicability }
  }
  return { applicability: answers[item.id]?.applicability ?? 'shown' }
}

export function isItemAnswered(answer: ItemAnswer | undefined): boolean {
  return answer?.status === 'filled'
}

export function needsAttention(answer: ItemAnswer | undefined): boolean {
  if (!answer) return false
  if (answer.applicability === 'hidden') return false
  return (
    answer.status === 'missing' ||
    answer.status === 'conflict' ||
    answer.status === 'needs_human' ||
    answer.review === 'reopened'
  )
}

export function matchesFilter(
  item: ChecklistItem,
  answer: ItemAnswer | undefined,
  filter: ChecklistFilter,
  applicability: Applicability,
): boolean {
  if (filter === 'all') return true
  if (!isAnswerableItem(item) || applicability === 'hidden') return false
  if (filter === 'attention') return applicability === 'pending' || needsAttention(answer)
  return answer?.status === filter
}

/** Strip simple template markdown/HTML markers like **<mark>...</mark>** safely into plain text. */
export function cleanTemplateText(raw: string): string {
  return raw
    .replace(/<\/?mark>/gi, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .trim()
}

export type ItemLookupEntry = {
  item: ChecklistItem
  blockName: string
  segmentName: string
  area: Exclude<AreaId, 'overview'>
}

export function buildItemLookup(checklist: Checklist): Map<string, ItemLookupEntry> {
  const map = new Map<string, ItemLookupEntry>()
  for (const block of checklist.blocks) {
    for (const seg of block.segments) {
      const area = segmentArea(block.name, seg.name)
      for (const item of seg.items) {
        map.set(item.id, { item, blockName: block.name, segmentName: seg.name, area })
      }
    }
  }
  return map
}
