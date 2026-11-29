// Contract for the per-site house (D35). Every surface (site canvas, report, homeowner, phone) renders
// a HouseModel through <IsoHouse>; nothing else draws a house.
import type { Entity, Zone } from '@/api/types'

export type PlacedZone = Exclude<Zone, 'unplaced'>

/** leaf: existing, fine · coral: risk or blocker · sun: conflict or decided · sky: waiting on someone else · stone: unknown */
export type MarkerTone = 'leaf' | 'coral' | 'sun' | 'sky' | 'stone'

export type HouseMarker = {
  id: string // entity ID, or a clarification ID on the homeowner page
  n: number // the number drawn in the marker and used in callouts and lists
  label: string
  zone: PlacedZone
  tone: MarkerTone
  proposed: boolean // dashed, never drawn installed
  entity?: Entity
  /** Short state for chips and screen readers: "blocks planning", "conflict", "proposed", "existing". */
  status?: string
}

export type RoofFace = {
  id: string // entity ID
  label: string
  /** 'pitched' only when a pitch or a pitched covering is stated; otherwise the outline is dashed. */
  shape: 'pitched' | 'flat' | 'unknown'
  /** Material hint drives the fill pattern: tiles, corrugated, panels. */
  covering: 'tiles' | 'corrugated' | 'unknown'
  tone: MarkerTone
  /** True only when an assertion names solar panels / PV on this surface; never invented. */
  panels?: boolean
}

export type HouseModel = {
  roofs: RoofFace[] // main roof first; a second roof is drawn as a lower annex
  storeys: number // stated storeys, at least 1
  storeysStated?: boolean // false: `storeys` is the default, drawn as a neutral height
  basement: boolean // only when a basement-zoned entity or statement exists
  markers: HouseMarker[] // at most 3 drawn per zone; the rest are counted in `overflow`
  overflow: Partial<Record<PlacedZone, number>>
  /** The markers counted in `overflow` (not drawn, still listed by ComponentList). */
  overflowed?: HouseMarker[]
  /** Listed in the tray beside the drawing, never guessed onto it. Their `zone` is a placeholder; read `entity.zone`. */
  unplaced: HouseMarker[]
  empty: boolean // no entities yet: draw the dashed "waiting for evidence" outline
}
