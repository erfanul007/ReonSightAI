// Board 13 B (ui-ux/canvas/house-model.html): the isometric layout of a HouseModel as plain screen geometry. Pure, so the
// rules (blocks per roof, marker slots per zone, labels that never overlap) are tested without rendering.
import type { Zone } from '@/api/types'
import { ZONE_LABEL, type HouseMarker, type HouseModel, type PlacedZone, type RoofShape } from './buildHouseModel'

export const S = 34 // iso unit in px (board: S = 34)
const D = 4 // main block depth; annexes are 3 deep and flush with its front
const H = 2.2 // wall height; storeys are never stated by the data, so no floor lines
const ATTIC = 0.8
const BASE = 1.3
export const MAX_ROOF_BLOCKS = 3 // more roof surfaces than this collapse into the roof zone's "+n", like markers
const STEP = 0.85 // marker spacing along a wall row, in iso units
const VSTEP = 24 // marker spacing in a vertical stack, px

export type Pt = [number, number]
export const P = (x: number, y: number, z: number): Pt => [(x - y) * 0.866 * S, (x + y) * 0.5 * S - z * S]

export type Block = {
  id: string
  label: string
  shape: RoofShape
  x0: number
  x1: number
  y0: number
  y1: number
  h: number // wall top (includes the attic band on the main block)
  ridge: number // roof rise above h
}
export type Anchor = 'start' | 'middle' | 'end'
export type Text = { text: string; x: number; y: number; anchor: Anchor; rotate?: number } // rotate: lies on a wall (±30°)
export type PlacedMarker = { m: HouseMarker; x: number; y: number; label?: Text }
export type MorePill = { zone: PlacedZone; more: number; x: number; y: number }
export type Box = { x: number; y: number; w: number; h: number }

export type HouseLayout = {
  blocks: Block[]
  attic: boolean
  basement: boolean
  grid: boolean // the grid connection box on the rightmost block
  empty: boolean // nothing found yet: the whole block is drawn dashed
  markers: PlacedMarker[]
  pills: MorePill[]
  captions: Text[]
  viewBox: Box
}

export const LABEL_PX = 6.1 // ≈ px per character, Inter 600 10.5 px
export const CAP_PX = 6.3 // Inter 600 11 px
// A horizontal text is one box; a rotated one (start-anchored, along a wall) a chain of small boxes along its line.
export const textBoxes = (t: Text, px: number, size: number): Box[] => {
  const w = t.text.length * px
  if (t.rotate) {
    const [c, sn] = [Math.cos((t.rotate * Math.PI) / 180), Math.sin((t.rotate * Math.PI) / 180)]
    return Array.from({ length: Math.ceil(w / 8) }, (_, i) => ({ x: t.x + c * i * 8, y: t.y + sn * i * 8 - size, w: 8, h: size + 2 }))
  }
  const x = t.anchor === 'start' ? t.x : t.anchor === 'end' ? t.x - w : t.x - w / 2
  return [{ x, y: t.y - size, w, h: size + 3 }]
}
export const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)

type Group = { shown: HouseMarker[]; more: number }

/** Groups the model's zones plus extra markers (e.g. the homeowner's own tasks) by zone. */
export function zoneGroups(model: HouseModel, extra: HouseMarker[] = []) {
  const groups = new Map<PlacedZone, Group>()
  for (const g of model.zones) groups.set(g.zone, { shown: [...g.shown], more: g.more })
  for (const m of extra) {
    if (m.zone === 'unplaced') continue
    const z = m.zone as PlacedZone
    const g = groups.get(z) ?? { shown: [], more: 0 }
    g.shown.push(m)
    groups.set(z, g)
  }
  return groups
}

export function houseLayout(model: HouseModel, extra: HouseMarker[] = [], compact = false): HouseLayout {
  const groups = zoneGroups(model, extra)
  const has = (z: Zone) => groups.has(z as PlacedZone)
  const top = H + (model.attic ? ATTIC : 0)

  // One block per roof surface: the first is the main house, the next ones lower wings to its right (board: annex).
  const roofs = model.roofs.length ? model.roofs.slice(0, MAX_ROOF_BLOCKS) : [{ id: 'roof-unknown', label: 'Roof', shape: 'unknown' as const }]
  const blocks: Block[] = []
  let x = 0
  roofs.forEach((r, k) => {
    const main = k === 0
    const w = main ? 5 : 2.4
    blocks.push({ id: r.id, label: r.label, shape: r.shape, x0: x, x1: x + w, y0: main ? 0 : 1, y1: D, h: main ? top : 1.4, ridge: main ? 1.6 : 1 })
    x += w
  })
  const mainB = blocks[0]
  const last = blocks[blocks.length - 1]
  const W = mainB.x1

  const markers: PlacedMarker[] = []
  const pills: MorePill[] = []
  const rows: { zone: PlacedZone; names: string[]; z: number }[] = []
  const wants = new Map<PlacedMarker, Anchor[]>() // label sides to try, in order

  const put = (m: HouseMarker, [px, py]: Pt, sides: Anchor[]) => {
    const pm = { m, x: px, y: py }
    markers.push(pm)
    wants.set(pm, sides)
  }

  // A row of markers along the main block's front face (attic, living, utility room, basement).
  const row = (zone: PlacedZone, z: number) => {
    const g = groups.get(zone)
    if (!g) return
    const solo = g.shown.length === 1 && !g.more
    g.shown.forEach((m, i) => put(m, P(0.7 + i * STEP, D, z), solo ? ['start'] : []))
    if (g.more) {
      const [px, py] = P(0.7 + g.shown.length * STEP + 0.1, D, z)
      pills.push({ zone, more: g.more, x: px, y: py })
    }
    if (!solo) rows.push({ zone, names: g.shown.map((m) => m.label), z })
  }
  // Two ground-level rows share the wall when both exist; one sits in the middle.
  const both = has('living') && has('utility_room')
  if (model.attic) row('attic', H + ATTIC / 2)
  row('living', both ? H * 0.68 : H / 2)
  row('utility_room', both ? H * 0.24 : H / 2)
  if (model.basement) row('basement', -BASE / 2)

  // Roof: a marker naming a drawn roof sits on that roof; the rest share the main roof in a row.
  const roofG = groups.get('roof')
  if (roofG) {
    const onMain: HouseMarker[] = []
    for (const m of roofG.shown) {
      const b = blocks.find((bl) => bl.id === m.id && bl !== mainB)
      if (b) put(m, roofSpot(b), ['start', 'end'])
      else onMain.push(m)
    }
    const n = onMain.length + (roofG.more ? 1 : 0)
    const z = roofZ(mainB)
    const at = (i: number) => P(W / 2 + (i - (n - 1) / 2) * 1.1, D * 0.75, z)
    onMain.forEach((m, i) => put(m, at(i), onMain.length === 1 ? ['start', 'end'] : []))
    if (roofG.more) {
      const [px, py] = at(n - 1)
      pills.push({ zone: 'roof', more: roofG.more, x: px, y: py })
    }
  }

  // Vertical stacks: outside to the front left on the ground, grid connection beside its box on the rightmost block.
  const stack = (zone: PlacedZone, [sx, sy]: Pt, sides: Anchor[]) => {
    const g = groups.get(zone)
    if (!g) return
    g.shown.forEach((m, i) => put(m, [sx, sy + i * VSTEP], sides))
    if (g.more) pills.push({ zone, more: g.more, x: sx, y: sy + g.shown.length * VSTEP })
  }
  stack('outside', P(-1.2, D + 1.3, 0), ['end', 'start'])
  stack('grid_connection', P(last.x1 + 0.35, last.y0 + 0.75, 0.55), ['start', 'end'])

  // Text: "roof shape unknown", then marker labels, then the other captions (storeys on the wall or the ground in front,
  // basement, names under a row). Anything that would overlap a marker, a pill or earlier text moves to its next
  // position or is left out; the component list beside the house names everything.
  const taken: Box[] = [
    ...markers.map((p) => ({ x: p.x - 12, y: p.y - 12, w: 24, h: 24 })),
    ...pills.map((p) => ({ x: p.x - 14, y: p.y - 10, w: 28, h: 20 })),
  ]
  const captions: Text[] = []
  const tryText = (options: Text[], px: number, size: number) => {
    for (const t of options) {
      const bs = textBoxes(t, px, size)
      if (bs.some((b) => taken.some((o) => hits(o, b)))) continue
      taken.push(...bs)
      return t
    }
  }
  const cap = (options: Text[]) => {
    const t = tryText(options, CAP_PX, 11)
    if (t) captions.push(t)
  }
  const T = (text: string, [tx, ty]: Pt, anchor: Anchor, rotate?: number): Text => ({ text, x: tx, y: ty, anchor, rotate })

  if (!compact) {
    const unk = blocks.find((b) => b.shape === 'unknown')
    if (unk) cap([T('roof shape unknown', P((unk.x0 + unk.x1) / 2, (unk.y0 + unk.y1) / 2, unk.h + unk.ridge + 0.45), 'middle')])
    for (const p of markers) {
      for (const side of wants.get(p) ?? []) {
        const t = tryText([{ text: clip(p.m.label, 28), x: side === 'end' ? p.x - 14 : p.x + 14, y: p.y + 4, anchor: side }], LABEL_PX, 10.5)
        if (t) {
          p.label = t
          break
        }
      }
    }
    // Board: one caption per block, the roof's when its shape is unknown, otherwise the storeys'.
    // On the wall under the eave: the front, else the side when no wing covers it, else the ground in front.
    if (!unk) cap([T('storeys not known', P(0.3, D, top - 0.42), 'start', 30),
      ...(blocks.length === 1 ? [T('storeys not known', P(W, D - 0.3, top - 0.42), 'start', -30)] : []),
      ...(model.basement ? [] : [T('storeys not known', P(0.3, D + 0.9, 0), 'start', 30)])])
    if (model.basement)
      cap([T('basement', P(W - 1.75, D, -BASE + 0.3), 'start', 30), T('basement', P(0.3, D, -BASE + 0.3), 'start', 30)])
    for (const r of rows) cap([T(clip(r.names.join(' · '), 46), P(0.45, D, r.z - 0.62), 'start', 30)])
  }

  // DOM (and tab) order stays zone order, then the order within the zone, whatever order the slots were filled in.
  const rank = new Map([...groups.values()].flatMap((g) => g.shown).map((m, i) => [m, i]))
  markers.sort((a, b) => rank.get(a.m)! - rank.get(b.m)!)

  // Fit the view to everything drawn, with a minimum size so few-marker houses keep the same scale.
  const pts: Pt[] = []
  for (const b of blocks)
    for (const [bx, by] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]])
      pts.push(P(bx, by, 0), P(bx, by, b.h + b.ridge))
  if (model.basement) pts.push(P(0, D, -BASE), P(W, D, -BASE))
  pts.push(...lot(x))
  const boxes: Box[] = [
    ...pts.map(([px, py]) => ({ x: px, y: py, w: 0, h: 0 })),
    ...markers.map((p) => ({ x: p.x - 12, y: p.y - 12, w: 24, h: 24 })),
    ...pills.map((p) => ({ x: p.x - 14, y: p.y - 10, w: 28, h: 20 })),
    ...captions.flatMap((t) => textBoxes(t, CAP_PX, 11)),
    ...markers.flatMap((p) => (p.label ? textBoxes(p.label, LABEL_PX, 10.5) : [])),
  ]
  const x0 = Math.min(...boxes.map((b) => b.x)) - 18
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + 18
  const y0 = Math.min(...boxes.map((b) => b.y)) - 18
  const y1 = Math.max(...boxes.map((b) => b.y + b.h)) + 30 // room for "Schematic · not to scale"
  const w = Math.max(x1 - x0, compact ? 480 : 600) // board viewBox 600 × 300; compact has no text to make room for
  const h = Math.max(y1 - y0, compact ? 260 : 300)
  const viewBox = { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h }

  return {
    blocks,
    attic: model.attic,
    basement: model.basement,
    grid: has('grid_connection'),
    empty: !groups.size && !model.unplaced.length && !extra.length,
    markers,
    pills,
    captions,
    viewBox,
  }
}

/** Where a roof's own marker sits: the middle of its front plane. */
function roofSpot(b: Block): Pt {
  return P((b.x0 + b.x1) / 2, b.y0 + (b.y1 - b.y0) * 0.75, roofZ(b))
}
const roofZ = (b: Block) => (b.shape === 'flat' ? b.h : b.shape === 'shed' ? b.h + 0.15 : b.h + b.ridge * 0.5)

/** The plot the house stands on: a margin of ground around the blocks, inside the view (board: green ground). */
export const lot = (end: number): Pt[] => [P(-2, -1.4, 0), P(end + 2.2, -1.4, 0), P(end + 2.2, D + 2.4, 0), P(-2, D + 2.4, 0)]

export const zoneName = (z: Zone) => ZONE_LABEL[z].toLowerCase()
