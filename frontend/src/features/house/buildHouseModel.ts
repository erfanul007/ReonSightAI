// D35: the house is generated per site from its entities. Pure; nothing is drawn that the evidence doesn't state.
import type { Entity, Finding } from '@/api/types'
import type { HouseMarker, HouseModel, MarkerTone, PlacedZone, RoofFace } from './types'

/** Marker numbering and drawing order: roofs first, then these zones. */
export const ZONE_ORDER: PlacedZone[] = ['roof', 'attic', 'living', 'utility_room', 'basement', 'grid_connection', 'outside']

/** Markers drawn per zone; the rest become "+n". */
export const MAX_PER_ZONE = 3

const TILES = /\b(tiles?|tiled|pan tiles?|pantiles?|pans|ziegel|slates?|shingles?|biber)\b/i
const CORRUGATED = /\b(corrugated|wellplatten?|wellblech|trapezoidal|profiled sheets?)\b/i
const FLAT = /\bflat roof\b|\bflachdach\b|\bflat\b/i
const PITCH = /\b\d{1,2}\s*°|\bpitch(ed)?\b|\bgable\b|\bhip(ped)?\b|\bsatteldach\b|\bmono-?pitch\b/i
const PANELS = /\b(pv|photovoltaic|solar (panels?|modules?|array))\b/i
const STOREYS = /\b(\d)\s*(storeys?|stories|floors?|geschosse?)\b/i

const text = (e: Entity) => e.assertions.map((a) => `${a.key} ${a.label} ${a.value}`).join(' · ')
const roofText = (e: Entity) => `${e.label} · ${text(e)}`

function roofShape(e: Entity): RoofFace['shape'] {
  const t = roofText(e)
  if (e.assertions.some((a) => a.key === 'pitch') || PITCH.test(t) || TILES.test(t)) return 'pitched'
  if (FLAT.test(t)) return 'flat'
  return 'unknown'
}

function roofCovering(e: Entity): RoofFace['covering'] {
  const t = text(e) || e.label
  if (CORRUGATED.test(t)) return 'corrugated'
  if (TILES.test(t)) return 'tiles'
  return 'unknown'
}

const findingsFor = (e: Entity, findings: Finding[]) =>
  findings.filter((f) => f.entityIds.includes(e.id) || e.findingIds.includes(f.id))

/** Tone rules (D35 brief), first match wins. */
export function markerTone(e: Entity, findings: Finding[]): { tone: MarkerTone; status: string } {
  const own = findingsFor(e, findings)
  const open = own.filter((f) => f.state === 'open')
  if (open.some((f) => f.blocksReadiness && f.kind === 'risk')) return { tone: 'coral', status: 'blocks planning' }
  if (open.some((f) => f.kind === 'conflict')) return { tone: 'sun', status: 'conflict' }
  if (own.some((f) => f.state === 'accepted')) return { tone: 'sun', status: 'decided by a person' }
  if (open.some((f) => f.actor === 'homeowner')) return { tone: 'sky', status: 'waiting on the homeowner' }
  if (!e.existing) return { tone: 'leaf', status: 'proposed' }
  if (open.some((f) => f.blocksReadiness)) return { tone: 'leaf', status: 'open question' }
  return { tone: 'leaf', status: 'existing' }
}

const TONE_RANK: Record<MarkerTone, number> = { coral: 0, sun: 1, sky: 2, leaf: 3, stone: 4 }

/** Main roof first: the one called "main", else the first stated. */
function orderRoofs(roofs: Entity[]): Entity[] {
  const main = roofs.find((r) => /\bmain\b|\bhaupt/i.test(r.label)) ?? roofs[0]
  return main ? [main, ...roofs.filter((r) => r !== main)] : []
}

function statedStoreys(entities: Entity[]): number | null {
  for (const e of entities)
    for (const a of e.assertions) {
      if (/^(storeys|floors|stories)$/i.test(a.key)) {
        const n = parseInt(a.value, 10)
        if (n >= 1 && n <= 9) return n
      }
      const m = STOREYS.exec(`${a.label} ${a.value}`)
      if (m && /storey|stor|floor|geschoss/i.test(a.key + a.label + a.value)) {
        const n = parseInt(m[1], 10)
        if (n >= 1 && n <= 9) return n
      }
    }
  return null
}

export function buildHouseModel(entities: Entity[], findings: Finding[] = []): HouseModel {
  if (entities.length === 0)
    return { roofs: [], storeys: 1, storeysStated: false, basement: false, markers: [], overflow: {}, overflowed: [], unplaced: [], empty: true }

  const roofEntities = orderRoofs(entities.filter((e) => e.type === 'roof' && e.zone !== 'unplaced'))
  const roofIds = new Set(roofEntities.map((r) => r.id))

  // Stable numbering: roofs, then the rest of each zone in ZONE_ORDER (entity order within), then unplaced.
  const ordered: Entity[] = [...roofEntities]
  for (const zone of ZONE_ORDER) for (const e of entities) if (e.zone === zone && !roofIds.has(e.id)) ordered.push(e)
  for (const e of entities) if (e.zone === 'unplaced') ordered.push(e)

  const all: HouseMarker[] = ordered.map((e, i) => {
    const { tone, status } = markerTone(e, findings)
    const zone = (e.zone === 'unplaced' ? 'roof' : e.zone) as PlacedZone // unplaced markers never read `zone` for drawing
    return { id: e.id, n: i + 1, label: e.label, zone: roofIds.has(e.id) ? 'roof' : zone, tone, proposed: !e.existing, entity: e, status }
  })

  const roofs: RoofFace[] = roofEntities.map((e) => {
    const m = all.find((x) => x.id === e.id)!
    const t = text(e)
    return { id: e.id, label: e.label, shape: roofShape(e), covering: roofCovering(e), tone: m.tone, panels: PANELS.test(t) }
  })

  const markers: HouseMarker[] = []
  const overflowed: HouseMarker[] = []
  const overflow: HouseModel['overflow'] = {}
  for (const zone of ZONE_ORDER) {
    const inZone = all.filter((m) => m.entity!.zone !== 'unplaced' && m.zone === zone)
    if (inZone.length <= MAX_PER_ZONE) {
      markers.push(...inZone)
      continue
    }
    // Never hide a blocker behind "+n": keep the most urgent tones, drawn in number order.
    const keep = new Set(
      [...inZone].sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone] || a.n - b.n).slice(0, MAX_PER_ZONE).map((m) => m.id),
    )
    markers.push(...inZone.filter((m) => keep.has(m.id)))
    const rest = inZone.filter((m) => !keep.has(m.id))
    overflowed.push(...rest)
    overflow[zone] = rest.length
  }

  const stated = statedStoreys(entities)
  return {
    roofs,
    storeys: stated ?? 1,
    storeysStated: stated !== null,
    basement: entities.some((e) => e.zone === 'basement'),
    markers,
    overflow,
    overflowed,
    unplaced: all.filter((m) => m.entity!.zone === 'unplaced'),
    empty: false,
  }
}
