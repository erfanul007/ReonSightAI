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
}

export type RoofFace = {
  id: string // entity ID
  label: string
  /** 'pitched' only when a pitch or a pitched covering is stated; otherwise the outline is dashed. */
  shape: 'pitched' | 'flat' | 'unknown'
  /** Material hint drives the fill pattern: tiles, corrugated, panels. */
  covering: 'tiles' | 'corrugated' | 'unknown'
  tone: MarkerTone
}

export type HouseModel = {
  roofs: RoofFace[] // main roof first; a second roof is drawn as a lower annex
  storeys: number // stated storeys, at least 1
  basement: boolean // only when a basement-zoned entity or statement exists
  markers: HouseMarker[] // at most 3 drawn per zone; the rest are counted in `overflow`
  overflow: Partial<Record<PlacedZone, number>>
  unplaced: HouseMarker[] // listed in the tray beside the drawing, never guessed onto it
  empty: boolean // no entities yet: draw the dashed "waiting for evidence" outline
}
