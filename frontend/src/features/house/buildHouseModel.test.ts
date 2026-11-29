import { describe, expect, it } from 'vitest'
import { demoSnapshot } from '@/api/mock/fixture'
import type { Assertion, Entity, Finding } from '@/api/types'
import { buildHouseModel } from './buildHouseModel'
import { buildScene } from './scene'

const said = (key: string, label: string, value: string): Assertion => ({ key, label, value, sourceKind: 'said', confidence: 0.8, evidence: [] })

let seq = 0
function entity(partial: Partial<Entity> & Pick<Entity, 'type' | 'zone'>): Entity {
  seq++
  return { id: `ent-${seq}`, label: `Thing ${seq}`, area: 'overview', existing: true, assertions: [], itemIds: [], findingIds: [], ...partial }
}

function finding(partial: Partial<Finding> & Pick<Finding, 'kind' | 'entityIds'>): Finding {
  return {
    id: `fnd-${++seq}`, severity: 'medium', certainty: 'established', title: 't', whyItMatters: 'w', nextStep: 'n', actor: 'consultant',
    area: 'overview', itemIds: [], evidence: [], blocksReadiness: false, state: 'open', ...partial,
  }
}

describe('buildHouseModel (D35)', () => {
  it('is empty with no entities', () => {
    const m = buildHouseModel([])
    expect(m.empty).toBe(true)
    expect(m.markers).toEqual([])
    expect(m.roofs).toEqual([])
  })

  it('draws one roof face per roof surface, main first', () => {
    const lower = entity({ type: 'roof', zone: 'roof', label: 'Lower roof' })
    const main = entity({ type: 'roof', zone: 'roof', label: 'Main roof', assertions: [said('material', 'Covering', 'Clay pan tiles')] })
    const m = buildHouseModel([lower, main])
    expect(m.roofs.map((r) => r.id)).toEqual([main.id, lower.id])
    expect(m.markers.slice(0, 2).map((x) => [x.n, x.id])).toEqual([[1, main.id], [2, lower.id]])
  })

  it('draws a roof dashed (unknown) unless a pitch or a pitched covering is stated', () => {
    const plain = entity({ type: 'roof', zone: 'roof', label: 'Roof', assertions: [said('note', 'Note', 'Not visible on the photos')] })
    const pitched = entity({ type: 'roof', zone: 'roof', label: 'Garage roof', assertions: [said('pitch', 'Pitch', 'About 30°')] })
    const [a, b] = buildHouseModel([plain, pitched]).roofs
    expect(a.shape).toBe('unknown')
    expect(a.covering).toBe('unknown')
    expect(b.shape).toBe('pitched')
  })

  it('reads the covering from assertion text and never invents panels', () => {
    const tiles = entity({ type: 'roof', zone: 'roof', label: 'Main roof', assertions: [said('material', 'Covering', 'Frankfurt pan tiles')] })
    const sheets = entity({ type: 'roof', zone: 'roof', label: 'Shed', assertions: [said('material', 'Covering', 'Corrugated fibre cement sheets')] })
    const [t, s] = buildHouseModel([tiles, sheets]).roofs
    expect([t.covering, t.shape, t.panels]).toEqual(['tiles', 'pitched', false])
    expect([s.covering, s.shape]).toEqual(['corrugated', 'unknown'])
    const pv = entity({ type: 'roof', zone: 'roof', assertions: [said('pv', 'Existing system', 'PV array, 12 modules')] })
    expect(buildHouseModel([pv]).roofs[0].panels).toBe(true)
  })

  it('draws a basement only when an entity is zoned there', () => {
    const utility = entity({ type: 'heating_system', zone: 'utility_room' })
    expect(buildHouseModel([utility]).basement).toBe(false)
    const cellar = entity({ type: 'meter_cabinet', zone: 'basement' })
    expect(buildHouseModel([utility, cellar]).basement).toBe(true)
  })

  it('draws at most 3 markers per zone and counts the rest as "+n", never hiding a blocker', () => {
    const items = Array.from({ length: 5 }, (_, i) => entity({ type: 'other', zone: 'basement', label: `B${i}` }))
    const risk = finding({ kind: 'risk', blocksReadiness: true, entityIds: [items[4].id] })
    const m = buildHouseModel(items, [risk])
    const drawn = m.markers.filter((x) => x.zone === 'basement')
    expect(drawn).toHaveLength(3)
    expect(m.overflow.basement).toBe(2)
    expect(m.overflowed).toHaveLength(2)
    expect(drawn.map((x) => x.label)).toContain('B4')
    expect(drawn.map((x) => x.n)).toEqual([...drawn.map((x) => x.n)].sort((a, b) => a - b))
  })

  it('puts unplaced entities in the tray, numbered after everything drawn', () => {
    const wall = entity({ type: 'wall_opening', zone: 'unplaced', existing: false })
    const meter = entity({ type: 'meter_cabinet', zone: 'basement' })
    const m = buildHouseModel([wall, meter])
    expect(m.unplaced.map((x) => x.id)).toEqual([wall.id])
    expect(m.markers.map((x) => x.id)).toEqual([meter.id])
    expect(m.unplaced[0].n).toBe(2)
    expect(m.unplaced[0].proposed).toBe(true)
  })

  it('numbers by zone order: roofs, attic, living, utility room, basement, grid connection, outside', () => {
    const out = entity({ type: 'heat_pump_location', zone: 'outside' })
    const grid = entity({ type: 'house_connection', zone: 'grid_connection' })
    const base = entity({ type: 'meter_cabinet', zone: 'basement' })
    const util = entity({ type: 'heating_system', zone: 'utility_room' })
    const roof = entity({ type: 'roof', zone: 'roof' })
    const m = buildHouseModel([out, grid, base, util, roof])
    expect(m.markers.map((x) => x.id)).toEqual([roof.id, util.id, base.id, grid.id, out.id])
    expect(m.markers.map((x) => x.n)).toEqual([1, 2, 3, 4, 5])
  })

  it('applies the tone rules in order', () => {
    const e = () => entity({ type: 'other', zone: 'living' })
    const [risk, conflict, decided, homeowner, fine, proposed] = [e(), e(), e(), e(), e(), { ...e(), existing: false }]
    const fs = [
      finding({ kind: 'risk', blocksReadiness: true, entityIds: [risk.id] }),
      finding({ kind: 'conflict', entityIds: [conflict.id, risk.id] }),
      finding({ kind: 'gap', state: 'accepted', entityIds: [decided.id] }),
      finding({ kind: 'gap', actor: 'homeowner', entityIds: [homeowner.id] }),
      finding({ kind: 'quality', state: 'dismissed', entityIds: [fine.id] }),
    ]
    const tone = (id: string) => {
      const m = buildHouseModel([risk, conflict, decided, homeowner, fine, proposed], fs)
      return [...m.markers, ...(m.overflowed ?? [])].find((x) => x.id === id)!
    }
    expect(tone(risk.id).tone).toBe('coral')
    expect(tone(conflict.id).tone).toBe('sun')
    expect(tone(decided.id).tone).toBe('sun')
    expect(tone(homeowner.id).tone).toBe('sky')
    expect(tone(fine.id).tone).toBe('leaf')
    expect(tone(proposed.id)).toMatchObject({ tone: 'leaf', proposed: true, status: 'proposed' })
  })

  it('only states storeys when an assertion does', () => {
    expect(buildHouseModel([entity({ type: 'other', zone: 'living' })])).toMatchObject({ storeys: 1, storeysStated: false })
    const b = entity({ type: 'other', zone: 'living', assertions: [said('storeys', 'Storeys', '3')] })
    expect(buildHouseModel([b])).toMatchObject({ storeys: 3, storeysStated: true })
  })

  it('renders the Lindenweg fixture', () => {
    const m = buildHouseModel(demoSnapshot.entities, demoSnapshot.findings)
    expect(m.empty).toBe(false)
    expect(m.roofs.map((r) => [r.label, r.shape, r.covering, r.panels])).toEqual([
      ['Main tiled roof', 'pitched', 'tiles', false],
      ['Lower corrugated roof', 'unknown', 'corrugated', false],
    ])
    expect(m.basement).toBe(true)
    const byLabel = Object.fromEntries([...m.markers, ...(m.overflowed ?? []), ...m.unplaced].map((x) => [x.label, x]))
    expect(byLabel['Lower corrugated roof'].tone).toBe('coral')
    expect(byLabel['Meter cabinet']).toMatchObject({ tone: 'sun', status: 'conflict', n: 3 })
    expect(byLabel['Proposed outdoor heat pump']).toMatchObject({ tone: 'sky', proposed: true })
    expect(m.overflow.basement).toBe(2) // meter, boiler, tank drawn; battery and inverter behind "+2"
    expect(m.unplaced.map((x) => x.label)).toEqual(['Proposed wall penetration'])
    const scene = buildScene(m, { aspect: 1.6 })
    expect(scene.placed).toHaveLength(m.markers.length)
    expect(scene.chips).toEqual([expect.objectContaining({ zone: 'basement', count: 2 })])
    for (const p of scene.placed) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
  })
})
