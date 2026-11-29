import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { entities, findings } from '@/test/seedSnapshot'
import { buildHouseModel, ComponentList, houseLayout, IsoHouse, MAX_ROOF_BLOCKS, type HouseEntity } from '.'
import { CAP_PX, hits, LABEL_PX, textBoxes, type Box } from './houseLayout'

afterEach(cleanup)

const at = (type: HouseEntity['type'], zone: HouseEntity['zone'], existing = true): HouseEntity => ({ type, zone, existing })

describe('buildHouseModel (D35)', () => {
  it('draws one roof per roof surface', () => {
    const m = buildHouseModel([at('roof', 'roof'), at('roof', 'roof'), at('meter_cabinet', 'living')])
    expect(m.roofs).toHaveLength(2)
    expect(m.roofs.map((r) => r.id)).toEqual(['roof-0', 'roof-1'])
  })

  it('draws a roof dashed ("unknown") unless a shape is stated', () => {
    const stated: HouseEntity = {
      ...at('roof', 'roof'),
      assertions: [{ key: 'shape', label: 'Roof shape', value: 'Gable roof', sourceKind: 'said', confidence: 0.8, evidence: [] }],
    }
    const m = buildHouseModel([at('roof', 'roof'), stated])
    expect(m.roofs.map((r) => r.shape)).toEqual(['unknown', 'gable'])
    const { container } = render(<IsoHouse model={buildHouseModel([at('roof', 'roof')])} />)
    expect(container.querySelector('[data-roof="unknown"]')?.getAttribute('stroke-dasharray')).toBe('4 3')
    expect(screen.getByText('roof shape unknown')).toBeTruthy()
  })

  it('draws the basement only when an entity is zoned there', () => {
    expect(buildHouseModel([at('meter_cabinet', 'utility_room')]).basement).toBe(false)
    expect(buildHouseModel([at('meter_cabinet', 'basement')]).basement).toBe(true)
    expect(buildHouseModel([at('meter_cabinet', 'utility_room')]).attic).toBe(false)
  })

  it('shows 3 markers plus "+n" when a zone has more than 3', () => {
    const m = buildHouseModel(Array.from({ length: 5 }, () => at('hot_water_tank', 'basement')))
    const g = m.zones.find((z) => z.zone === 'basement')!
    expect(g.shown).toHaveLength(3)
    expect(g.more).toBe(2)
    render(<IsoHouse model={m} />)
    expect(screen.getByText('+2')).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(3)
  })

  it('puts unplaced entities in the tray, never in a zone', () => {
    const m = buildHouseModel([at('wall_opening', 'unplaced', false), at('roof', 'roof')])
    expect(m.unplaced.map((u) => u.label)).toEqual(['Wall opening'])
    expect(m.zones.map((z) => z.zone)).toEqual(['roof'])
    render(<ComponentList model={m} />)
    expect(screen.getByText('Not placed yet')).toBeTruthy()
  })

  it('colours by state: risk > waiting > conflict > proposed > fine', () => {
    const m = buildHouseModel(entities, { findings, waiting: new Set(['ent-hp-location']) })
    const tone = Object.fromEntries([...m.zones.flatMap((z) => z.markers), ...m.unplaced].map((x) => [x.id, x.tone]))
    expect(tone).toEqual({ 'ent-roof': 'risk', 'ent-meter': 'risk', 'ent-hp-location': 'waiting' })
    const plain = buildHouseModel([at('heating_system', 'basement'), at('battery_location', 'basement', false)])
    expect(plain.zones[0].markers.map((x) => [x.tone, x.proposed])).toEqual([
      ['fine', false],
      ['proposed', true],
    ])
  })
})

describe('IsoHouse', () => {
  it('renders the Lindenweg fixture with markers, the tray and the caption', () => {
    const onMarkerClick = vi.fn()
    const model = buildHouseModel(entities, { findings })
    render(<IsoHouse model={model} onMarkerClick={onMarkerClick} />)
    expect(screen.getByText('Schematic · not to scale')).toBeTruthy()
    const roof = screen.getByRole('button', { name: 'Main roof: Blocker or risk' })
    expect(screen.getByRole('button', { name: 'Meter cabinet: Blocker or risk' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Possible heat pump location: Proposed, not installed' })).toBeTruthy()
    fireEvent.keyDown(roof, { key: 'Enter' })
    expect(onMarkerClick).toHaveBeenCalledWith('ent-roof')
  })
})

describe('backend ontology types', () => {
  it('draws a roof per roof surface and never a marker for the building itself', async () => {
    const { mapHouse } = await import('@/api/http/mappers')
    const model = buildHouseModel(mapHouse([
      { type: 'roof_surface', zone: 'roof', existing: true },
      { type: 'roof_surface', zone: 'roof', existing: true },
      { type: 'building', zone: 'outside', existing: true },
      { type: 'customer_requirement', zone: 'unplaced', existing: true },
    ]))
    expect(model.roofs).toHaveLength(2)
    expect(model.zones.flatMap((z) => z.markers).some((m) => m.zone === 'outside')).toBe(false)
    expect(model.unplaced).toHaveLength(0)
  })
})

describe('houseLayout (board 13 B)', () => {
  const ZONES = ['attic', 'living', 'utility_room', 'basement', 'outside', 'grid_connection', 'unplaced'] as const
  // ~30 entities over every zone, 7 of them roof surfaces (the dense live case that used to pile up).
  const dense: HouseEntity[] = [
    ...Array.from({ length: 7 }, (_, i): HouseEntity => ({ ...at('roof', 'roof'), id: `r${i}`, label: `Roof surface ${i + 1}` })),
    ...Array.from({ length: 23 }, (_, i): HouseEntity => ({ ...at('meter_cabinet', ZONES[i % 7], i % 3 > 0), id: `e${i}`, label: `Component ${i}` })),
  ]
  const sites = { seed: buildHouseModel(entities, { findings }), empty: buildHouseModel([]), dense: buildHouseModel(dense) }

  it('draws at most 3 roof blocks; further roof surfaces collapse into the roof "+n"', () => {
    const l = houseLayout(sites.dense)
    expect(MAX_ROOF_BLOCKS).toBe(3)
    expect(l.blocks.map((b) => b.id)).toEqual(['r0', 'r1', 'r2'])
    expect(l.pills.find((p) => p.zone === 'roof')?.more).toBe(4)
    // a wing's own roof marker sits on that wing's roof, apart from the main roof's
    const wing = l.markers.find((p) => p.m.id === 'r2')!
    const main = l.markers.find((p) => p.m.id === 'r0')!
    expect(Math.hypot(wing.x - main.x, wing.y - main.y)).toBeGreaterThan(60)
  })

  it('an empty site is one dashed block with an unknown roof and nothing else', () => {
    const l = houseLayout(sites.empty)
    expect(l.empty).toBe(true)
    expect(l.blocks).toHaveLength(1)
    expect(l.markers).toHaveLength(0)
    expect(l.captions.map((c) => c.text)).toEqual(['roof shape unknown'])
  })

  it.each(Object.entries(sites))('%s: markers and pills never overlap; text never covers a marker or other text', (_, model) => {
    for (const compact of [false, true]) {
      const l = houseLayout(model, [], compact)
      const dots: Box[] = [
        ...l.markers.map((p) => ({ x: p.x - 10, y: p.y - 10, w: 20, h: 20 })),
        ...l.pills.map((p) => ({ x: p.x - 13, y: p.y - 9, w: 26, h: 18 })),
      ]
      dots.forEach((a, i) => dots.slice(i + 1).forEach((b) => expect(hits(a, b)).toBe(false)))
      const texts = [
        ...l.captions.map((t) => textBoxes(t, CAP_PX, 11)),
        ...l.markers.flatMap((p) => (p.label ? [textBoxes(p.label, LABEL_PX, 10.5)] : [])),
      ]
      if (compact) expect(texts).toHaveLength(0)
      texts.forEach((t, i) => {
        for (const b of t) {
          expect(dots.some((d) => hits(d, b))).toBe(false)
          texts.slice(i + 1).forEach((u) => expect(u.some((c) => hits(c, b))).toBe(false))
        }
      })
      const v = l.viewBox // everything sits inside the view
      for (const d of dots) expect(d.x >= v.x && d.y >= v.y && d.x + d.w <= v.x + v.w && d.y + d.h <= v.y + v.h).toBe(true)
    }
  })

  it('keeps zone order for the markers (tab order), whatever slot they get', () => {
    const l = houseLayout(sites.seed)
    expect(l.markers.map((p) => p.m.n)).toEqual(sites.seed.zones.flatMap((z) => z.shown.map((m) => m.n)))
  })
})
