// Plain-text rendering of an answer value, shared by the trail, the report and the print document.
import type { AnswerValue, SiteSnapshot } from '@/api/types'
import type { ChecklistItem } from '@/lib/checklist.types'
import { allItems, citeLabel } from '@/lib/domain'

export function findItem(s: SiteSnapshot, itemId: string) {
  return allItems(s).find((entry) => entry.item.id === itemId)
}

function partText(item: ChecklistItem | undefined, partId: string): string {
  if (!item || !('parts' in item)) return partId
  const p = (item.parts as { id: string; text?: string; title?: string }[]).find((entry) => entry.id === partId)
  return p?.text ?? p?.title ?? partId
}

/** "Frankfurt pan tile", "photo 28, photo 30", or null when nothing is answered. */
export function valueText(s: SiteSnapshot, itemId: string, value: AnswerValue | null | undefined): string | null {
  if (!value) return null
  const item = findItem(s, itemId)?.item
  switch (value.type) {
    case 'radio':
      return value.partId ? partText(item, value.partId) : null
    case 'checkbox':
      return value.partIds.length ? value.partIds.map((id) => partText(item, id)).join(', ') : null
    case 'text':
      return value.text.trim() || null
    case 'image': {
      const ids = Object.values(value.slots).flat()
      if (!ids.length) return null
      return ids.map((evidenceId) => citeLabel(s, { evidenceId, sourceKind: 'seen' })).join(', ')
    }
  }
}

/** "Seg. title without the 'PV: ' prefix" for compact labels. */
export const segmentShort = (name: string) => name.replace(/^(PV|HP):\s*/, '')
