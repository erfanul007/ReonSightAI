// D35: the house is a schematic zone map generated per site from its entities (ui-ux/canvas/house-model.html).
import type { Entity, Finding, Zone } from '@/api/types'

/** Full `Entity` or the homeowner-safe `{ type, zone, existing }` shape (no ids, labels, values or findings). */
export type HouseEntity = Pick<Entity, 'type' | 'zone' | 'existing'> &
  Partial<Pick<Entity, 'id' | 'label' | 'assertions' | 'findingIds'>>

export type MarkerTone = 'risk' | 'waiting' | 'conflict' | 'proposed' | 'fine'
export type PlacedZone = Exclude<Zone, 'unplaced'>
export type RoofShape = 'gable' | 'shed' | 'flat' | 'unknown'

export type HouseMarker = {
  id: string // entity id, or `<type>-<index>` for the homeowner shape
  n: number // 1-based number shown in the marker and the list
  label: string
  zone: Zone
  tone: MarkerTone
  proposed: boolean // existing === false: always drawn dashed, never as installed
}

export type ZoneGroup = { zone: PlacedZone; markers: HouseMarker[]; shown: HouseMarker[]; more: number }

export type HouseModel = {
  // One block: no entity type states a separate building (frontend EntityType has none), so the site is one main building.
  roofs: { id: string; label: string; shape: RoofShape }[] // one per roof entity (= roof surface)
  attic: boolean // drawn only when an entity is zoned there
  basement: boolean // drawn only when an entity is zoned there
  zones: ZoneGroup[] // only zones with markers, in ZONE_ORDER
  unplaced: HouseMarker[] // the tray beside the drawing, never guessed into a zone
}

export type HouseOptions = {
  findings?: Finding[] // to colour markers by their open findings
  waiting?: Set<string> // entity ids waiting on someone else (e.g. an open homeowner request)
}

export const ZONE_ORDER: PlacedZone[] = ['roof', 'attic', 'living', 'utility_room', 'basement', 'outside', 'grid_connection']
export const MAX_SHOWN = 3

export const ZONE_LABEL: Record<Zone, string> = {
  roof: 'Roof',
  attic: 'Attic',
  living: 'Living floor',
  utility_room: 'Utility room',
  basement: 'Basement',
  outside: 'Outside',
  grid_connection: 'Grid connection',
  unplaced: 'Not placed yet',
}

export const TONE_LABEL: Record<MarkerTone, string> = {
  risk: 'Blocker or risk',
  waiting: 'Waiting on someone else',
  conflict: 'Conflict or decided',
  proposed: 'Proposed, not installed',
  fine: 'Existing, fine',
}

/** "heat_pump_location" → "Heat pump location". */
export const plainType = (type: string) => (type.charAt(0).toUpperCase() + type.slice(1)).replaceAll('_', ' ')

// Only an explicit shape assertion sets the roof form; pitch or material alone never does.
function roofShape(e: HouseEntity): RoofShape {
  const v = e.assertions?.find((a) => a.key === 'shape' || a.key === 'roof_shape')?.value.toLowerCase() ?? ''
  if (/gable|pitched|saddle|hip/.test(v)) return 'gable'
  if (/shed|mono|lean/.test(v)) return 'shed'
  if (/flat/.test(v)) return 'flat'
  return 'unknown'
}

// Precedence: risk/blocker > waiting on someone else > conflict/decided > proposed > existing and fine.
function toneOf(e: HouseEntity, id: string, byId: Map<string, Finding>, waiting?: Set<string>): MarkerTone {
  const fs = (e.findingIds ?? []).flatMap((f) => byId.get(f) ?? [])
  const open = fs.filter((f) => f.state === 'open')
  if (open.some((f) => f.blocksReadiness || f.kind === 'risk')) return 'risk'
  if (waiting?.has(id)) return 'waiting'
  const competing = e.assertions?.some((a) => a.competing?.length)
  // "decided" = a professional accepted a finding on it.
  if (competing || open.some((f) => f.kind === 'conflict') || fs.some((f) => f.state === 'accepted')) return 'conflict'
  return e.existing ? 'fine' : 'proposed'
}

export function buildHouseModel(all: HouseEntity[], opts: HouseOptions = {}): HouseModel {
  const entities = all.filter((e) => e.type !== 'context') // the block, a space or a wish: not a component on it
  const byId = new Map((opts.findings ?? []).map((f) => [f.id, f]))
  const markers = entities.map((e, i): HouseMarker => {
    const id = e.id ?? `${e.type}-${i}`
    return {
      id,
      n: i + 1,
      label: e.label ?? plainType(e.type),
      zone: e.zone,
      tone: toneOf(e, id, byId, opts.waiting),
      proposed: !e.existing,
    }
  })
  const roofs = entities.flatMap((e, i) =>
    e.type === 'roof' ? [{ id: markers[i].id, label: markers[i].label, shape: roofShape(e) }] : [],
  )
  const zones = ZONE_ORDER.flatMap((zone) => {
    const list = markers.filter((m) => m.zone === zone)
    if (!list.length) return []
    const over = list.length > MAX_SHOWN
    return [{ zone, markers: list, shown: over ? list.slice(0, MAX_SHOWN) : list, more: over ? list.length - MAX_SHOWN : 0 }]
  })
  return {
    roofs,
    attic: markers.some((m) => m.zone === 'attic'),
    basement: markers.some((m) => m.zone === 'basement'),
    zones,
    unplaced: markers.filter((m) => m.zone === 'unplaced'),
  }
}
