import type { Entity, Finding } from '@/api/types'
import type { HouseModel } from './types'

// shortcut: placeholder until the D35 generator lands (T2); draws only an empty outline.
export function buildHouseModel(entities: Entity[], _findings: Finding[] = []): HouseModel {
  return { roofs: [], storeys: 1, basement: false, markers: [], overflow: {}, unplaced: [], empty: entities.length === 0 }
}
