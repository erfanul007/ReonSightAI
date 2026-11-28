import type { AnswerValue, Evidence } from '@/api/types'
import type { ChecklistItem } from '@/lib/checklist.types'

export function ChecklistValue({
  item,
  value,
  evidenceById,
}: {
  item: ChecklistItem
  value: AnswerValue | null | undefined
  evidenceById: Map<string, Evidence>
}) {
  if (item.type === 'Signature') return 'Requires a human signature'

  if (item.type === 'Radio' && value?.type === 'radio') {
    return item.parts.find((part) => part.id === value.partId)?.text ?? 'No answer yet'
  }
  if (item.type === 'Checkbox' && value?.type === 'checkbox') {
    const selected = item.parts.filter((part) => value.partIds.includes(part.id))
    return selected.length ? selected.map((part) => part.text).join(', ') : 'No options selected'
  }
  if (item.type === 'Freetext' && value?.type === 'text') {
    return value.text.trim() || 'No answer yet'
  }
  if (item.type === 'Image' && value?.type === 'image') {
    const assigned = item.parts.filter((part) => value.slots[part.id]?.length > 0)
    if (assigned.length) {
      return assigned.map((part) => (
        <span key={part.id} className="block">
          {part.title}: {value.slots[part.id].map((id) => evidenceById.get(id)?.label ?? id).join(', ')}
        </span>
      ))
    }
  }
  return 'No answer yet'
}
