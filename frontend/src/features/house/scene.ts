// Isometric scene for a HouseModel: pure geometry, no React. Model units are roughly metres-shaped boxes
// (X along the long facade, Y into depth, Z up); `project` maps them to SVG user units.
import type { HouseMarker, HouseModel, PlacedZone, RoofFace } from './types'

export type V3 = [number, number, number]
export type V2 = [number, number]

const S = 38 // SVG units per model unit
const COS = Math.cos(Math.PI / 6)
export const project = ([x, y, z]: V3): V2 => [(x - y) * COS * S, (x + y) * 0.5 * S - z * S]

/** Illustration colours. Tokens where one exists; the roof, glass and soil hues are illustration-only. */
export const INK = '#10241C'
export const PAINT = {
  ink: INK,
  muted: '#5D6B63',
  stone: '#B9AE98',
  wallLit: '#FFFDF8',
  wallShade: '#F4EADA',
  gable: '#FBF4E6',
  roofTile: '#EE9C7E',
  roofTileBack: '#D9846A',
  roofTileLine: '#C4664C',
  roofPlain: '#DDD3C3',
  roofSheet: '#CFCAC0',
  roofSheetSide: '#BDB7AB',
  roofSheetLine: '#9F998D',
  fascia: '#FBF4E6',
  pv: '#24406F',
  pvLine: '#7E9BD1',
  glass: '#DCE8FF',
  door: '#24403A',
  lawn: '#E6F1E2',
  lawnEdge: '#CFE1CB',
  soil: '#EFE2C8',
  soilShade: '#E4D3B2',
  soilLine: '#C9B48D',
  cellar: '#F6EEDD',
  ghost: '#FFFFFF',
  box: '#ECE6DA',
} as const

export type Paint = { fill?: string; stroke?: string; dash?: boolean; width?: number; opacity?: number; fillOpacity?: number; blur?: boolean }

export type Shape =
  | ({ kind: 'poly'; pts: V2[] } & Paint)
  | ({ kind: 'line'; pts: [V2, V2] } & Paint)
  | ({ kind: 'hatch'; clip: V2[]; lines: [V2, V2][] } & Paint)

/** Painter-ordered groups; `step` is the reveal order (0 first). */
export type Group = { key: string; step: number; shapes: Shape[] }

export type Placed = { marker: HouseMarker; x: number; y: number }
export type Chip = { zone: PlacedZone; count: number; x: number; y: number }
export type Caption = { text: string; x: number; y: number; align?: 'start' | 'middle' | 'end' }

export type Scene = {
  viewBox: { x: number; y: number; w: number; h: number }
  groups: Group[]
  placed: Placed[]
  chips: Chip[]
  captions: Caption[]
}

// ---------- tiny geometry helpers

const P = (pts: V3[]): V2[] => pts.map(project)
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
/** Point on a planar quad a→b (u) and a→d (v). */
const onQuad = (q: [V3, V3, V3, V3], u: number, v: number): V3 => lerp3(lerp3(q[0], q[1], u), lerp3(q[3], q[2], u), v)
const poly = (pts: V3[], paint: Paint): Shape => ({ kind: 'poly', pts: P(pts), ...paint })
const line = (a: V3, b: V3, paint: Paint): Shape => ({ kind: 'line', pts: [project(a), project(b)], ...paint })
const quadAt = (q: [V3, V3, V3, V3], u0: number, u1: number, v0: number, v1: number): V3[] => [
  onQuad(q, u0, v0), onQuad(q, u1, v0), onQuad(q, u1, v1), onQuad(q, u0, v1),
]

/** Rectangle on a facade plane: Y = y (front) spanning X, or X = x (side) spanning Y. */
const facadeRect = (plane: 'front' | 'side', at: number, a0: number, a1: number, z0: number, z1: number): V3[] =>
  plane === 'front'
    ? [[a0, at, z0], [a1, at, z0], [a1, at, z1], [a0, at, z1]]
    : [[at, a1, z0], [at, a0, z0], [at, a0, z1], [at, a1, z1]]

/** Circle on a facade plane, as a polygon. */
function facadeCircle(plane: 'front' | 'side', at: number, ca: number, cz: number, r: number, n = 20): V3[] {
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2
    const a = ca + Math.cos(t) * r
    const z = cz + Math.sin(t) * r
    return plane === 'front' ? [a, at, z] : [at, a, z]
  })
}

function boxShapes(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, front: Paint, side: Paint, top: Paint): Shape[] {
  return [
    poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], front),
    poly([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], side),
    poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], top),
  ]
}

/** A window on a facade: glass, frame, mullion, sill, a soft reflection. */
function windowShapes(plane: 'front' | 'side', at: number, a0: number, a1: number, z0: number, z1: number): Shape[] {
  const am = (a0 + a1) / 2
  const zm = z0 + (z1 - z0) * 0.55
  const pt = (a: number, z: number): V3 => (plane === 'front' ? [a, at, z] : [at, a, z])
  const out = (d: number): V3 => (plane === 'front' ? [0, d, 0] : [d, 0, 0])
  const sill = 0.07
  return [
    poly(facadeRect(plane, at, a0, a1, z0, z1), { fill: PAINT.glass, stroke: INK }),
    line(pt(a0 + (a1 - a0) * 0.18, z1 - 0.12), pt(a0 + (a1 - a0) * 0.45, z0 + (z1 - z0) * 0.45), { stroke: '#FFFFFF', width: 0.9, opacity: 0.9 }),
    line(pt(am, z0), pt(am, z1), { stroke: INK, width: 0.55 }),
    line(pt(a0, zm), pt(a1, zm), { stroke: INK, width: 0.55 }),
    poly(
      [pt(a0 - 0.08, z0), pt(a1 + 0.08, z0), add(pt(a1 + 0.08, z0 - 0.0), out(sill)), add(pt(a0 - 0.08, z0), out(sill))],
      { fill: PAINT.fascia, stroke: INK, width: 0.7 },
    ),
  ]
}
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/** Courses parallel to the eave (a→b) and staggered joints: a tiled roof. */
function tileHatch(q: [V3, V3, V3, V3], courses: number, joints: number): [V2, V2][] {
  const lines: [V2, V2][] = []
  for (let k = 1; k < courses; k++) lines.push([project(onQuad(q, 0, k / courses)), project(onQuad(q, 1, k / courses))])
  for (let k = 0; k < courses; k++)
    for (let j = 0; j <= joints; j++) {
      const u = (j + (k % 2 ? 0.5 : 0)) / joints
      if (u <= 0.01 || u >= 0.99) continue
      lines.push([project(onQuad(q, u, k / courses)), project(onQuad(q, u, (k + 0.55) / courses))])
    }
  return lines
}

/** Ridges running down the slope: corrugated sheets. */
function corrugatedHatch(q: [V3, V3, V3, V3], ridges: number): [V2, V2][] {
  return Array.from({ length: ridges - 1 }, (_, i) => {
    const u = (i + 1) / ridges
    return [project(onQuad(q, u, 0)), project(onQuad(q, u, 1))] as [V2, V2]
  })
}

function coveringShapes(face: [V3, V3, V3, V3], roof: RoofFace | undefined, base: Paint, scaleU = 1): Shape[] {
  const pts = P(face)
  if (!roof || roof.covering === 'unknown') return []
  if (roof.covering === 'tiles')
    return [{ kind: 'hatch', clip: pts, lines: tileHatch(face, 8, Math.round(14 * scaleU)), stroke: PAINT.roofTileLine, width: 0.7, opacity: base.dash ? 0.4 : 0.55 }]
  return [{ kind: 'hatch', clip: pts, lines: corrugatedHatch(face, Math.round(22 * scaleU)), stroke: PAINT.roofSheetLine, width: 0.75, opacity: 0.75 }]
}

/** Solar array on a slope: only drawn when stated. */
function panelShapes(face: [V3, V3, V3, V3]): Shape[] {
  const out: Shape[] = []
  const cols = 4
  const rows = 2
  const u0 = 0.1
  const u1 = 0.58
  const v0 = 0.2
  const v1 = 0.82
  const gap = 0.012
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      const a = u0 + ((u1 - u0) / cols) * c + gap
      const b = u0 + ((u1 - u0) / cols) * (c + 1) - gap
      const d = v0 + ((v1 - v0) / rows) * r + gap * 2
      const e = v0 + ((v1 - v0) / rows) * (r + 1) - gap * 2
      const cell = quadAt(face, a, b, d, e)
      out.push(poly(cell, { fill: PAINT.pv, stroke: INK, width: 0.8 }))
      out.push(line(onQuad(face, (a + b) / 2, d), onQuad(face, (a + b) / 2, e), { stroke: PAINT.pvLine, width: 0.45, opacity: 0.8 }))
      out.push(line(onQuad(face, a, (d + e) / 2), onQuad(face, b, (d + e) / 2), { stroke: PAINT.pvLine, width: 0.45, opacity: 0.8 }))
    }
  return out
}

// ---------- the scene

export type SceneOptions = { aspect: number; padding?: number }

const MAIN = { W: 5.6, D: 4.2 }
const ANNEX = { W: 2.9, y0: 0.9, front: 0.55, H: 1.3, rise: 0.5 }
const CELLAR = 0.95

export function buildScene(model: HouseModel, opts: SceneOptions): Scene {
  const { W, D } = MAIN
  const main = model.roofs[0]
  const annex = model.roofs[1]
  const empty = model.empty
  const H = model.storeysStated ? model.storeys * 1.25 : 1.95
  const R = 1.8 // ridge rise for a pitched (or unknown, dashed) main roof
  const OV = 0.28 // eave overhang

  const outline: Paint = empty ? { stroke: PAINT.stone, dash: true, fill: PAINT.ghost, fillOpacity: 0.35 } : { stroke: INK }
  const groups: Group[] = []
  const captions: Caption[] = []

  // Ground: a lawn slab with soil sides, larger than everything placed on it.
  const hasHp = model.markers.some((m) => m.zone === 'outside')
  const gx0 = hasHp ? -2.5 : -1.3
  const gx1 = W + (annex ? ANNEX.W : 0) + 1.1
  const gy0 = -0.7
  const gy1 = D + (model.basement ? 2.15 : 1.5)
  const slab = 0.36
  const ground: Shape[] = [
    poly([[gx0, gy0, 0], [gx1, gy0, 0], [gx1, gy1, 0], [gx0, gy1, 0]], empty
      ? { fill: PAINT.ghost, fillOpacity: 0.4, stroke: PAINT.stone, dash: true }
      : { fill: PAINT.lawn, stroke: INK }),
  ]
  if (!empty) {
    const front: V3[] = [[gx0, gy1, -slab], [gx1, gy1, -slab], [gx1, gy1, 0], [gx0, gy1, 0]]
    const side: V3[] = [[gx1, gy0, -slab], [gx1, gy1, -slab], [gx1, gy1, 0], [gx1, gy0, 0]]
    ground.push(poly(front, { fill: PAINT.soil, stroke: INK }), poly(side, { fill: PAINT.soilShade, stroke: INK }))
    // Soil hatch: short diagonal strokes along both cut faces.
    const hatch = (face: V3[], along: 'x' | 'y'): Shape => {
      const lines: [V2, V2][] = []
      const [a0, a1] = along === 'x' ? [gx0, gx1] : [gy0, gy1]
      for (let a = a0 + 0.2; a < a1; a += 0.34) {
        const p0: V3 = along === 'x' ? [a, gy1, -slab] : [gx1, a, -slab]
        const p1: V3 = along === 'x' ? [a + 0.3, gy1, 0] : [gx1, a + 0.3, 0]
        lines.push([project(p0), project(p1)])
      }
      return { kind: 'hatch', clip: P(face), lines, stroke: PAINT.soilLine, width: 0.7, opacity: 0.9 }
    }
    ground.push(hatch(front, 'x'), hatch(side, 'y'))
    // Contact shade: a thin band where the walls meet the lawn.
    const ao = 0.32
    const xEnd = W + (annex ? ANNEX.W : 0)
    ground.push(poly([[0, D, 0], [W, D, 0], [W + ao, D + ao, 0], [ao * 0.2, D + ao, 0]], { fill: INK, fillOpacity: 0.07 }))
    ground.push(poly([[W, 0, 0], [W + ao, ao * 0.2, 0], [W + ao, D + ao, 0], [W, D, 0]], { fill: INK, fillOpacity: 0.05 }))
    if (annex) {
      const ay1 = D - ANNEX.front
      ground.push(poly([[W, ay1, 0], [xEnd, ay1, 0], [xEnd + ao, ay1 + ao, 0], [W, ay1 + ao, 0]], { fill: INK, fillOpacity: 0.07 }))
      ground.push(poly([[xEnd, ANNEX.y0, 0], [xEnd + ao, ANNEX.y0 + ao * 0.2, 0], [xEnd + ao, ay1 + ao, 0], [xEnd, ay1, 0]], { fill: INK, fillOpacity: 0.05 }))
    }
  }
  groups.push({ key: 'ground', step: 0, shapes: ground })
  if (!empty) groups.unshift({ key: 'float', step: 0, shapes: [{ kind: 'poly', pts: P([[gx0 + 0.3, gy0 + 0.6, -slab - 0.35], [gx1 + 0.2, gy0 + 0.6, -slab - 0.35], [gx1 + 0.2, gy1 + 0.25, -slab - 0.35], [gx0 + 0.3, gy1 + 0.25, -slab - 0.35]]), fill: INK, fillOpacity: 0.1, blur: true }] })

  // Basement: x-rayed through the ground, dashed, only when an entity sits there.
  if (model.basement) {
    const z0 = -CELLAR
    const dashed: Paint = { stroke: INK, dash: true, width: 1, opacity: 0.85 }
    const shapes: Shape[] = [
      poly([[0, D, z0], [W, D, z0], [W, D, 0], [0, D, 0]], { ...dashed, fill: PAINT.cellar, fillOpacity: 0.95 }),
      poly([[W, 0, z0], [W, D, z0], [W, D, 0], [W, 0, 0]], { ...dashed, fill: PAINT.soilShade, fillOpacity: 0.7 }),
    ]
    // A light section hatch says "below ground".
    const band: V3[] = [[0, D, z0], [W, D, z0], [W, D, 0], [0, D, 0]]
    const lines: [V2, V2][] = []
    for (let a = -0.6; a < W; a += 0.26) lines.push([project([a, D, z0]), project([a + 0.9, D, 0])])
    shapes.push({ kind: 'hatch', clip: P(band), lines, stroke: PAINT.soilLine, width: 0.6, opacity: 0.45 })
    groups.push({ key: 'basement', step: 1, shapes })
    captions.push({ text: 'Basement', ...pt2(project([W - 0.25, D, z0 + 0.3])), align: 'end' })
  }

  // Outside: a ghost (proposed) or solid outdoor unit, only for a stated heat pump location. Drawn before the
  // house: it stands on the far side of the left wall, so the house may cover it, never the reverse.
  const outsideMarkers = model.markers.filter((m) => m.zone === 'outside')
  const hp = outsideMarkers.find((m) => m.entity?.type === 'heat_pump_location')
  const unit = { x0: -2.15, x1: -1.1, y0: D - 0.35, y1: D + 0.27, h: 0.95 }
  if (hp) {
    const ghost: Paint = hp.proposed ? { fill: PAINT.ghost, fillOpacity: 0.7, stroke: PAINT.muted, dash: true, width: 1.1 } : { fill: PAINT.box, stroke: INK }
    const shapes = boxShapes(unit.x0, unit.x1, unit.y0, unit.y1, 0, unit.h, ghost, { ...ghost, fill: hp.proposed ? PAINT.ghost : PAINT.wallShade }, ghost)
    const fan = facadeCircle('front', unit.y1, (unit.x0 + unit.x1) / 2 - 0.08, unit.h * 0.5, 0.3, 24)
    shapes.push(poly(fan, { fill: 'none', stroke: hp.proposed ? PAINT.muted : INK, dash: hp.proposed, width: 0.9 }))
    shapes.push(poly(facadeCircle('front', unit.y1, (unit.x0 + unit.x1) / 2 - 0.08, unit.h * 0.5, 0.07, 12), { fill: hp.proposed ? 'none' : INK, stroke: hp.proposed ? PAINT.muted : INK, width: 0.8 }))
    groups.push({ key: 'outside', step: 6, shapes })
  }

  // Main body: two visible facades, windows, a door.
  const body: Shape[] = [
    poly([[0, D, 0], [W, D, 0], [W, D, H], [0, D, H]], { ...outline, fill: empty ? outline.fill : PAINT.wallShade }),
    poly([[W, 0, 0], [W, D, 0], [W, D, H], [W, 0, H]], { ...outline, fill: empty ? outline.fill : PAINT.wallLit }),
  ]
  const pitchedLike = !main || main.shape !== 'flat'
  if (pitchedLike) body.push(poly([[W, 0, H], [W, D, H], [W, D / 2, H + R]], { ...outline, fill: empty ? outline.fill : PAINT.gable }))
  if (!empty) {
    const floors = model.storeysStated ? model.storeys : 1
    const fh = H / floors
    for (let f = 0; f < floors; f++) {
      const z0 = f * fh + fh * 0.36
      const z1 = f * fh + fh * 0.78
      const winZ1 = Math.min(z1, z0 + 0.8)
      body.push(...windowShapes('front', D, 0.65, 1.55, z0, winZ1))
      body.push(...windowShapes('front', D, 3.7, 4.55, z0, winZ1))
      if (f > 0) body.push(...windowShapes('front', D, 2.3, 3.2, z0, winZ1))
      body.push(...windowShapes('side', W, 1.55, 2.65, z0, winZ1))
      if (f > 0) body.push(line([0, D, f * fh], [W, D, f * fh], { stroke: INK, width: 0.6, dash: true, opacity: 0.55 }))
    }
    // Door with a step.
    const d0 = 2.35
    const d1 = 3.15
    body.push(poly(facadeRect('front', D, d0, d1, 0, Math.min(1.5, fh * 0.8)), { fill: PAINT.door, stroke: INK }))
    body.push(poly(facadeCircle('front', D, d1 - 0.14, 0.72, 0.045, 10), { fill: '#FFB020', stroke: INK, width: 0.5 }))
    body.push(...boxShapes(d0 - 0.15, d1 + 0.15, D, D + 0.35, 0, 0.1, { fill: PAINT.fascia, stroke: INK, width: 0.8 }, { fill: PAINT.wallShade, stroke: INK, width: 0.8 }, { fill: PAINT.wallLit, stroke: INK, width: 0.8 }))
    if (pitchedLike) body.push(poly(facadeCircle('side', W, D / 2, H + R * 0.36, 0.26), { fill: PAINT.glass, stroke: INK, width: 1 }))
    // House connection box on the facade, only when one was found.
    if (model.markers.some((m) => m.zone === 'grid_connection') || model.overflow.grid_connection) {
      body.push(poly(facadeRect('front', D + 0.01, W - 0.75, W - 0.25, 0.3, 0.92), { fill: PAINT.box, stroke: INK, width: 1 }))
      body.push(line([W - 0.68, D + 0.01, 0.8], [W - 0.32, D + 0.01, 0.8], { stroke: INK, width: 0.6 }))
    }
  }
  groups.push({ key: 'body', step: 2, shapes: body })

  // Annex: a lower block with a lean-to roof (the second stated roof surface).
  let annexFace: [V3, V3, V3, V3] | null = null
  if (annex) {
    const ax0 = W
    const ax1 = W + ANNEX.W
    const ay0 = ANNEX.y0
    const ay1 = D - ANNEX.front
    const h = ANNEX.H
    const high = h + ANNEX.rise
    const known = annex.shape !== 'unknown'
    const roofPaint: Paint = known ? { stroke: INK } : { stroke: INK, dash: true }
    const shapes: Shape[] = [
      poly([[ax0, ay1, 0], [ax1, ay1, 0], [ax1, ay1, h], [ax0, ay1, high]], { stroke: INK, fill: PAINT.wallShade }),
      poly([[ax1, ay0, 0], [ax1, ay1, 0], [ax1, ay1, h], [ax1, ay0, h]], { stroke: INK, fill: PAINT.wallLit }),
      ...windowShapes('front', ay1, ax0 + 0.75, ax0 + 1.75, 0.45, 1.05),
    ]
    groups.push({ key: 'annex', step: 3, shapes })
    const ov = 0.2
    annexFace = [[ax1 + ov, ay1 + ov, h - 0.05], [ax1 + ov, ay0 - ov, h - 0.05], [ax0, ay0 - ov, high + 0.02], [ax0, ay1 + ov, high + 0.02]]
    const fill = annex.covering === 'corrugated' ? PAINT.roofSheet : annex.covering === 'tiles' ? PAINT.roofTile : PAINT.roofPlain
    const thick = 0.09
    const roof: Shape[] = [
      // eave thickness, then the plane, then its covering
      poly([annexFace[0], annexFace[1], add(annexFace[1], [0, 0, -thick]), add(annexFace[0], [0, 0, -thick])], { fill: PAINT.roofSheetSide, stroke: INK, width: 1 }),
      poly([annexFace[0], annexFace[3], add(annexFace[3], [0, 0, -thick]), add(annexFace[0], [0, 0, -thick])], { fill: PAINT.roofSheetSide, stroke: INK, width: 1 }),
      poly(annexFace, { ...roofPaint, fill }),
      ...coveringShapes(annexFace, annex, roofPaint, 0.8),
    ]
    if (!known) roof.push(poly(annexFace, { ...roofPaint, fill: 'none' }))
    if (annex.panels) roof.push(...panelShapes([annexFace[1], annexFace[0], annexFace[3], annexFace[2]]))
    groups.push({ key: 'annex-roof', step: 4, shapes: roof })
  }

  // Main roof: a gable along X when pitched (dashed and unfilled when the shape is unknown), a slab when flat.
  let mainFace: [V3, V3, V3, V3]
  const roofShapes: Shape[] = []
  if (main?.shape === 'flat') {
    roofShapes.push(...boxShapes(-0.08, W + 0.08, -0.08, D + 0.08, H, H + 0.22, { fill: PAINT.fascia, stroke: INK }, { fill: PAINT.fascia, stroke: INK }, { fill: PAINT.roofPlain, stroke: INK }))
    mainFace = [[0.3, D - 0.3, H + 0.22], [W - 0.3, D - 0.3, H + 0.22], [W - 0.3, 0.3, H + 0.22], [0.3, 0.3, H + 0.22]]
    roofShapes.push(...coveringShapes(mainFace, main, {}))
    if (main.panels) roofShapes.push(...panelShapes(mainFace))
  } else {
    const unknown = empty || !main || main.shape === 'unknown'
    const known = !unknown
    const paint: Paint = unknown
      ? { stroke: empty ? PAINT.stone : INK, dash: true, fill: PAINT.ghost, fillOpacity: empty ? 0.3 : 0.55 }
      : { stroke: INK }
    const tiles = main?.covering === 'tiles'
    const sheet = main?.covering === 'corrugated'
    const front = tiles ? PAINT.roofTile : sheet ? PAINT.roofSheet : PAINT.roofPlain
    const back = tiles ? PAINT.roofTileBack : sheet ? PAINT.roofSheetSide : PAINT.stone
    const ridgeA: V3 = [-OV, D / 2, H + R]
    const ridgeB: V3 = [W + OV, D / 2, H + R]
    const eaveDrop = OV * (R / (D / 2))
    const backFace: V3[] = [[-OV, -OV, H - eaveDrop], [W + OV, -OV, H - eaveDrop], ridgeB, ridgeA]
    mainFace = [[-OV, D + OV, H - eaveDrop], [W + OV, D + OV, H - eaveDrop], ridgeB, ridgeA]
    roofShapes.push(poly(backFace, { ...paint, fill: known ? back : paint.fill }))
    if (known) {
      // Fascia: the roof's thickness along the eave and the verge.
      const t = 0.1
      roofShapes.push(poly([mainFace[0], mainFace[1], add(mainFace[1], [0, 0, -t]), add(mainFace[0], [0, 0, -t])], { fill: PAINT.fascia, stroke: INK, width: 1 }))
      roofShapes.push(poly([mainFace[1], ridgeB, add(ridgeB, [0, 0, -t]), add(mainFace[1], [0, 0, -t])], { fill: PAINT.fascia, stroke: INK, width: 1 }))
      roofShapes.push(poly([backFace[1], ridgeB, add(ridgeB, [0, 0, -t]), add(backFace[1] as V3, [0, 0, -t])], { fill: PAINT.fascia, stroke: INK, width: 1 }))
    }
    roofShapes.push(poly(mainFace, { ...paint, fill: known ? front : paint.fill }))
    if (known) {
      roofShapes.push(...coveringShapes(mainFace, main, paint))
      if (main?.panels) roofShapes.push(...panelShapes(mainFace))
      roofShapes.push(line(ridgeA, ridgeB, { stroke: INK, width: 1.3 }))
    } else if (!empty) {
      captions.push({ text: 'Roof shape unknown', ...pt2(project(add(ridgeA, [W / 2 + OV, 0, 0.42]))), align: 'middle' })
    }
  }
  groups.push({ key: 'roof', step: 5, shapes: roofShapes })

  // ---------- markers: up to 3 per zone, stacked along the facade they sit on.
  const placed: Placed[] = []
  const chips: Chip[] = []
  const anchors = zoneAnchors(model, { W, D, H, R, mainFace, annexFace, hpTop: hp ? [(unit.x0 + unit.x1) / 2, (unit.y0 + unit.y1) / 2, unit.h + 0.55] : null })
  for (const [zone, inZone] of groupByZone(model.markers)) {
    const a = anchors[zone]
    // The heat pump marker stands on its unit; other outside markers queue behind it.
    const list = zone === 'outside' && hp ? [hp, ...inZone.filter((m) => m !== hp)] : inZone
    list.forEach((m, i) => {
      const own = zone === 'roof' ? roofAnchor(model, m, anchors) : null
      const p = project(own ?? add(a.at, scale3(a.step, i)))
      placed.push({ marker: m, x: p[0], y: p[1] })
    })
    const extra = model.overflow[zone]
    if (extra) {
      const p = project(add(a.at, scale3(a.step, list.length - 0.15)))
      chips.push({ zone, count: extra, x: p[0], y: p[1] })
    }
  }
  // Overflow in a zone without drawn markers still gets its chip.
  for (const zone of Object.keys(model.overflow) as PlacedZone[])
    if (!chips.some((c) => c.zone === zone) && model.overflow[zone]) {
      const p = project(anchors[zone].at)
      chips.push({ zone, count: model.overflow[zone]!, x: p[0], y: p[1] })
    }

  // ---------- viewBox: the ground slab and everything placed, padded, expanded to the requested aspect.
  const xs: number[] = []
  const ys: number[] = []
  const take = ([x, y]: V2) => {
    xs.push(x)
    ys.push(y)
  }
  for (const g of groups) for (const s of g.shapes) (s.kind === 'hatch' ? s.clip : s.pts).forEach(take)
  for (const p of placed) take([p.x, p.y])
  const pad = (opts.padding ?? 18) + (empty ? 70 : 0) // the empty outline stays a quiet placeholder
  let x = Math.min(...xs) - pad
  let y = Math.min(...ys) - pad - 10
  let w = Math.max(...xs) + pad - x
  let h = Math.max(...ys) + pad - y
  if (w / h < opts.aspect) {
    const nw = h * opts.aspect
    x -= (nw - w) / 2
    w = nw
  } else {
    const nh = w / opts.aspect
    y -= (nh - h) / 2
    h = nh
  }
  return { viewBox: { x, y, w, h }, groups, placed, chips, captions }
}

const pt2 = ([x, y]: V2) => ({ x, y })
const scale3 = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k]

function groupByZone(markers: HouseMarker[]): [PlacedZone, HouseMarker[]][] {
  const map = new Map<PlacedZone, HouseMarker[]>()
  for (const m of markers) map.set(m.zone, [...(map.get(m.zone) ?? []), m])
  return [...map.entries()]
}

type Anchor = { at: V3; step: V3 }

function zoneAnchors(
  model: HouseModel,
  g: { W: number; D: number; H: number; R: number; mainFace: [V3, V3, V3, V3] | null; annexFace: [V3, V3, V3, V3] | null; hpTop: V3 | null },
): Record<PlacedZone, Anchor> & { annexRoof: V3 | null } {
  const { W, D, H, R } = g
  const roofAt = g.mainFace ? onQuad(g.mainFace, 0.5, 0.5) : ([W / 2, D * 0.75, H + R / 2] as V3)
  const flat = model.roofs[0]?.shape === 'flat'
  return {
    roof: { at: roofAt, step: [0.95, 0, 0] },
    attic: { at: flat ? [W, D / 2, H - 0.35] : [W, D / 2 - 0.55, H + R * 0.36], step: [0, 0.75, 0] },
    living: { at: [1.1, D, H * 0.42], step: [0.75, 0, 0] },
    utility_room: { at: [model.basement ? 3.4 : 1.1, D, model.basement ? H * 0.2 : H * 0.42], step: [0.75, 0, 0] },
    basement: { at: [0.85, D, -CELLAR * 0.52], step: [0.9, 0, 0] },
    grid_connection: { at: [W - 0.5, D, 1.32], step: [0, 0, 0.62] },
    outside: { at: g.hpTop ?? [-0.9, D - 1.2, 0.35], step: [0, -1.05, 0] },
    annexRoof: g.annexFace ? onQuad(g.annexFace, 0.5, 0.45) : null,
  }
}

/** A roof surface's own marker sits on its own face; other roof-zone markers share the main roof. */
function roofAnchor(model: HouseModel, m: HouseMarker, anchors: ReturnType<typeof zoneAnchors>): V3 | null {
  const idx = model.roofs.findIndex((r) => r.id === m.id)
  if (idx === 0) return anchors.roof.at
  if (idx === 1 && anchors.annexRoof) return anchors.annexRoof
  const shared = model.markers.filter((x) => x.zone === 'roof' && model.roofs.findIndex((r) => r.id === x.id) !== 0 && !(model.roofs[1]?.id === x.id && anchors.annexRoof))
  const k = shared.indexOf(m) + 1
  return add(anchors.roof.at, scale3(anchors.roof.step, k))
}
