import {
  BatteryCharging,
  Box,
  Cpu,
  DoorOpen,
  Droplets,
  Flame,
  Home,
  PlugZap,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { AreaId, Entity, EntityType, Evidence, Finding, Severity, Zone } from '@/api/types'

export const ENTITY_META: Record<EntityType, { Icon: LucideIcon; typeLabel: string }> = {
  roof: { Icon: Home, typeLabel: 'Roof' },
  meter_cabinet: { Icon: Zap, typeLabel: 'Meter cabinet' },
  house_connection: { Icon: PlugZap, typeLabel: 'Grid connection' },
  heating_system: { Icon: Flame, typeLabel: 'Heating system' },
  hot_water_tank: { Icon: Droplets, typeLabel: 'Hot water tank' },
  heat_pump_location: { Icon: Wind, typeLabel: 'Heat pump location' },
  wall_opening: { Icon: DoorOpen, typeLabel: 'Wall opening' },
  battery_location: { Icon: BatteryCharging, typeLabel: 'Battery storage' },
  inverter_location: { Icon: Cpu, typeLabel: 'Inverter' },
  other: { Icon: Box, typeLabel: 'Component' },
}

export const AREA_LABELS: Record<AreaId, string> = {
  overview: 'Overview',
  roof: 'Roof',
  electrical: 'Electrical',
  heating: 'Heating',
  outdoor: 'Outdoor',
  requirements: 'Requirements',
}

export const AREA_ORDER: AreaId[] = ['roof', 'electrical', 'heating', 'outdoor', 'requirements', 'overview']

export const ZONE_LABELS: Record<Zone, string> = {
  roof: 'Roof',
  attic: 'Attic',
  living: 'Living floor',
  basement: 'Basement',
  utility_room: 'Utility room',
  outside: 'Outside yard',
  grid_connection: 'Grid connection',
  unplaced: 'Unplaced',
}

export type PlacedZone = Exclude<Zone, 'unplaced'>

export type Vec3 = [number, number, number]

export const ZONE_ANCHORS: Record<PlacedZone, { center: Vec3; cameraOffset: Vec3 }> = {
  roof: { center: [0, 2.74, 0.98], cameraOffset: [4.2, 2.6, 5.2] },
  attic: { center: [0, 2.25, 0], cameraOffset: [4.6, 2.1, 5.0] },
  living: { center: [-1.1, 0.85, 0.4], cameraOffset: [-4.2, 2.4, 5.2] },
  utility_room: { center: [1.25, 0.78, -0.55], cameraOffset: [5.0, 2.6, 4.6] },
  basement: { center: [0.85, -0.78, 0.35], cameraOffset: [4.6, 1.9, 5.4] },
  grid_connection: { center: [2.85, 0.65, 1.05], cameraOffset: [5.2, 2.0, 4.8] },
  outside: { center: [-4.1, 0.35, 0.8], cameraOffset: [-3.8, 2.6, 5.8] },
}

export const DEFAULT_CAMERA_POSITION: Vec3 = [9.2, 6.8, 10.2]
export const DEFAULT_CAMERA_TARGET: Vec3 = [0, 1.0, 0]

export interface PlacedEntity {
  entity: Entity
  position: Vec3
}

const SAME_ZONE_OFFSETS: Vec3[] = [
  [0, 0, 0],
  [1.05, 0, -0.55],
  [-1.05, 0, 0.55],
  [0.65, 0.55, 0.65],
  [-0.65, 0.55, -0.65],
]

/** Compute deterministic 3D anchor positions for placed entities, offsetting peers in the same zone. */
export function computePlacedEntities(entities: Entity[]): PlacedEntity[] {
  const byZone = new Map<PlacedZone, Entity[]>()
  for (const entity of entities) {
    if (entity.zone === 'unplaced') continue
    const list = byZone.get(entity.zone) ?? []
    list.push(entity)
    byZone.set(entity.zone, list)
  }

  const placed: PlacedEntity[] = []
  for (const [zone, list] of byZone.entries()) {
    const base = ZONE_ANCHORS[zone].center
    const count = list.length
    list.forEach((entity, idx) => {
      let offset: Vec3 = [0, 0, 0]
      if (count === 2) {
        offset = idx === 0 ? [-0.58, 0, 0.2] : [0.58, 0, -0.2]
      } else if (count > 2) {
        offset = SAME_ZONE_OFFSETS[idx % SAME_ZONE_OFFSETS.length]
      }
      placed.push({
        entity,
        position: [base[0] + offset[0], base[1] + offset[1], base[2] + offset[2]],
      })
    })
  }
  return placed
}

const SEVERITY_RANK: Record<Severity, number> = { high: 3, medium: 2, info: 1 }

/** Return open findings tied to an entity and its highest severity. */
export function getEntityOpenFindings(entity: Entity, findings: Finding[]) {
  const idSet = new Set(entity.findingIds)
  const openFindings = findings.filter(
    (f) => f.state === 'open' && (idSet.has(f.id) || f.entityIds.includes(entity.id)),
  )
  let highestSeverity: Severity | null = null
  let hasBlocker = false
  for (const f of openFindings) {
    if (f.blocksReadiness) hasBlocker = true
    if (!highestSeverity || SEVERITY_RANK[f.severity] > SEVERITY_RANK[highestSeverity]) {
      highestSeverity = f.severity
    }
  }
  return { openFindings, highestSeverity, hasBlocker }
}

/** Collect unique Evidence items referenced by an entity's assertions or findings. */
export function collectEntityEvidence(entity: Entity, findings: Finding[], evidenceList: Evidence[]): Evidence[] {
  const byId = new Map(evidenceList.map((e) => [e.id, e]))
  const seen = new Set<string>()
  const out: Evidence[] = []

  const addId = (id: string) => {
    if (seen.has(id)) return
    const item = byId.get(id)
    if (item) {
      seen.add(id)
      out.push(item)
    }
  }

  for (const a of entity.assertions) {
    for (const ref of a.evidence) addId(ref.evidenceId)
    for (const comp of a.competing ?? []) {
      for (const ref of comp.evidence) addId(ref.evidenceId)
    }
  }
  const fSet = new Set(entity.findingIds)
  for (const f of findings) {
    if (fSet.has(f.id) || f.entityIds.includes(entity.id)) {
      for (const ref of f.evidence) addId(ref.evidenceId)
    }
  }
  return out
}

/** Whether any evidence linked to this entity has completed processing. */
export function hasProcessedEvidence(entity: Entity, findings: Finding[], evidenceList: Evidence[]): boolean {
  return collectEntityEvidence(entity, findings, evidenceList).some((e) => e.processing === 'processed')
}

/** Check browser WebGL capability safely (returns false in jsdom or disabled GPU environments). */
export function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')
    return Boolean(gl)
  } catch {
    return false
  }
}
