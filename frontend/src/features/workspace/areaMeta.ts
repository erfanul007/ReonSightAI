import { ClipboardList, Flame, Home, LayoutGrid, Trees, Zap, type LucideIcon } from 'lucide-react'
import type { AreaId, Checklist, RunStage, Zone } from '@/api/types'
import type { ChecklistItem } from '@/lib/checklist.types'

export const AREAS: { id: AreaId; label: string; Icon: LucideIcon }[] = [
  { id: 'overview', label: 'Overview', Icon: LayoutGrid },
  { id: 'roof', label: 'Roof', Icon: Home },
  { id: 'electrical', label: 'Electrical', Icon: Zap },
  { id: 'heating', label: 'Heating', Icon: Flame },
  { id: 'outdoor', label: 'Outdoor', Icon: Trees },
  { id: 'requirements', label: 'Requirements', Icon: ClipboardList },
]

const AREA_LABEL_MAP: Record<AreaId, string> = {
  overview: 'Overview',
  roof: 'Roof',
  electrical: 'Electrical',
  heating: 'Heating',
  outdoor: 'Outdoor',
  requirements: 'Requirements',
}

export function formatAreaLabel(area: AreaId | null): string {
  return area ? AREA_LABEL_MAP[area] : 'Unassigned'
}

const ZONE_LABELS: Record<Zone, string> = {
  roof: 'Roof',
  attic: 'Attic',
  living: 'Living area',
  basement: 'Basement',
  utility_room: 'Utility room',
  outside: 'Outside',
  grid_connection: 'Grid connection',
  unplaced: 'Unplaced',
}

export function formatZoneLabel(zone: Zone): string {
  return ZONE_LABELS[zone]
}

const STAGE_LABELS: Record<RunStage, string> = {
  planning: 'planning',
  extracting: 'extracting',
  linking: 'linking',
  analysing: 'analysing',
  verifying: 'verifying',
  publishing: 'publishing',
}

export function formatRunStage(stage: RunStage | null): string {
  return stage ? STAGE_LABELS[stage] : 'working'
}

export type ResolvedChecklistItem = {
  item: ChecklistItem
  blockName: string
  segmentName: string
}

/** Look up a checklist item and its block/segment context by ID. */
export function findChecklistItem(checklist: Checklist, itemId: string): ResolvedChecklistItem | null {
  for (const block of checklist.blocks) {
    for (const segment of block.segments) {
      for (const item of segment.items) {
        if (item.id === itemId) {
          return { item, blockName: block.name, segmentName: segment.name }
        }
      }
    }
  }
  return null
}

export function getChecklistItemTitle(checklist: Checklist, itemId: string): string {
  const found = findChecklistItem(checklist, itemId)
  if (!found) return itemId
  return 'title' in found.item ? found.item.title : itemId
}
