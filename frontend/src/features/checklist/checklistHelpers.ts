import type { AreaId, Checklist, ItemAnswer } from '@/api/types'
import type {
  ChecklistBlock,
  ChecklistItem,
  ChecklistSegment,
  ConditionalAction,
} from '@/lib/checklist.types'

export type ChecklistFilter = 'all' | 'attention' | 'missing' | 'conflict'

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
  ca: ConditionalAction | undefined,
  answers: Record<string, ItemAnswer>,
): 'shown' | 'hidden' | 'pending' {
  if (!ca) return 'shown'
  const target = answers[ca.condition.itemId]
  if (!target || target.applicability === 'pending') return 'pending'
  if (target.applicability === 'hidden') {
    const holds = ca.condition.filled === false
    return ca.action === 'show' ? (holds ? 'shown' : 'hidden') : holds ? 'hidden' : 'shown'
  }
  const v = target.value
  if (!v) return 'pending'
  let isPartFilled = false
  if (v.type === 'radio') isPartFilled = v.partId === ca.condition.partId
  else if (v.type === 'checkbox') isPartFilled = v.partIds.includes(ca.condition.partId)
  else if (v.type === 'image') isPartFilled = (v.slots[ca.condition.partId]?.length ?? 0) > 0
  const holds = isPartFilled === ca.condition.filled
  return ca.action === 'show' ? (holds ? 'shown' : 'hidden') : holds ? 'hidden' : 'shown'
}

/** Determine effective applicability (answer overrides or template conditionalAction). */
export function getItemApplicability(
  item: ChecklistItem,
  segment: ChecklistSegment,
  block: ChecklistBlock,
  answers: Record<string, ItemAnswer>,
): 'shown' | 'hidden' | 'pending' {
  const ans = answers[item.id]
  if (ans) return ans.applicability
  const bApp = evalCondition(block.conditionalAction, answers)
  if (bApp !== 'shown') return bApp
  const sApp = evalCondition(segment.conditionalAction, answers)
  if (sApp !== 'shown') return sApp
  return evalCondition(item.conditionalAction, answers)
}

export function isItemAnswered(answer: ItemAnswer | undefined): boolean {
  if (!answer) return false
  return answer.status === 'filled' || answer.review === 'accepted' || answer.review === 'corrected'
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
): boolean {
  if (filter === 'all') return true
  if (!isAnswerableItem(item)) return false
  if (filter === 'attention') return needsAttention(answer)
  if (filter === 'missing') return answer?.status === 'missing' && answer.applicability !== 'hidden'
  if (filter === 'conflict') return answer?.status === 'conflict' && answer.applicability !== 'hidden'
  return true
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
