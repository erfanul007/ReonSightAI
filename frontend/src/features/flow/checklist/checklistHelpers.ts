import type { Applicability, Checklist, ItemAnswer } from '@/api/types'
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
}

export function buildItemLookup(checklist: Checklist): Map<string, ItemLookupEntry> {
  const map = new Map<string, ItemLookupEntry>()
  for (const block of checklist.blocks) {
    for (const seg of block.segments) {
      for (const item of seg.items) {
        map.set(item.id, { item, blockName: block.name, segmentName: seg.name })
      }
    }
  }
  return map
}
