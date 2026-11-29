// One isometric renderer of a HouseModel for every surface (desktop, report hero, homeowner, phone). Geometry from
// ui-ux/canvas/house-model.html (variant B); the layout rules live in houseLayout.ts. Status colours only via Daylight
// token classes (fill-leaf…): Tailwind emits a token's CSS variable only when a class uses it.
import { useId, type KeyboardEvent } from 'react'
import { motion } from 'motion/react'
import { answerRipple, completedSettle, useReduced } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { TONE_LABEL, ZONE_LABEL, type HouseMarker, type HouseModel, type MarkerTone } from './buildHouseModel'
import { houseLayout, lot, P, type Block } from './houseLayout'

export type IsoHouseProps = {
  model: HouseModel
  compact?: boolean // no text labels or captions beside the drawing except the schematic caption (thumbnails, phone)
  className?: string // sizing; the svg fills the figure's width, the unplaced tray sits below it
  onMarkerClick?: (markerId: string) => void
  highlightId?: string
  extraMarkers?: HouseMarker[] // e.g. the homeowner's own task markers; drawn after the zone's markers
  nameFor?: (m: HouseMarker) => string // accessible name; default adds the professional status wording
  reveal?: number // M3 analysis.completed: a new non-zero value settles the house and pops the markers in turn
  ringIds?: ReadonlySet<string> // M3 answer.published: markers whose data changed fill and ring ×3
  ringKey?: number // bumps per change so a ring restarts (and a superseded one is cancelled)
}

const TONE: Record<MarkerTone, { fill: string; text: string }> = {
  risk: { fill: 'fill-coral', text: 'fill-surface' },
  waiting: { fill: 'fill-sky', text: 'fill-surface' },
  conflict: { fill: 'fill-sun', text: 'fill-ink' },
  proposed: { fill: 'fill-surface', text: 'fill-ink' },
  fine: { fill: 'fill-leaf', text: 'fill-surface' },
}
const CAP = 'fill-muted text-[11px] font-semibold'
// Board 13 B material colours (walls, tiles, cut basement): drawing-only shades with no Daylight token, so literal.
const C = { wall: '#FFFDF7', side: '#EFE8DA', roof: '#F0A88E', roofBack: '#D98E74', sheet: '#C9C2B6', sheetSide: '#B7AFA2',
  cut: '#EDE4D3', cutSide: '#E2D7C2', unknown: '#9AA59F', ground: '#C9D8C9' }

export const markerName = (m: HouseMarker) =>
  `${m.label}: ${TONE_LABEL[m.tone]}${m.proposed && m.tone !== 'proposed' ? ', proposed' : ''}`

const pts = (ps: [number, number, number][]) => ps.map((p) => P(...p).map((n) => n.toFixed(1)).join(',')).join(' ')

function Block({ b, dashed }: { b: Block; dashed: boolean }) {
  const { x0, x1, y0, y1, h, ridge: r } = b
  const ym = (y0 + y1) / 2
  const unk = b.shape === 'unknown'
  const wall = dashed ? { stroke: C.unknown, strokeDasharray: '4 3' } : {}
  const roof = unk ? { stroke: C.unknown, strokeDasharray: '4 3', fill: '#fff', fillOpacity: 0.35 } : {}
  return (
    <g data-block={b.id}>
      <polygon points={pts([[x0, y1, 0], [x1, y1, 0], [x1, y1, h], [x0, y1, h]])} fill={dashed ? '#fff' : C.wall} {...wall} />
      <polygon points={pts([[x1, y0, 0], [x1, y1, 0], [x1, y1, h], [x1, y0, h]])} fill={dashed ? '#F6F6F4' : C.side} {...wall} />
      {b.shape === 'flat' && <polygon points={pts([[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]])} fill={C.sheet} />}
      {b.shape === 'shed' && (
        <>
          <polygon points={pts([[x0, y0, h + 0.6], [x1, y0, h + 0.6], [x1, y1, h], [x0, y1, h]])} fill={C.sheet} />
          <polygon points={pts([[x1, y0, h], [x1, y1, h], [x1, y0, h + 0.6]])} fill={C.sheetSide} />
        </>
      )}
      {(b.shape === 'gable' || unk) && (
        <g data-roof={b.shape} strokeDasharray={unk ? '4 3' : undefined} {...roof}>
          <polygon points={pts([[x0, y0, h], [x1, y0, h], [x1, ym, h + r], [x0, ym, h + r]])} fill={unk ? undefined : C.roofBack} />
          <polygon points={pts([[x0, y1, h], [x1, y1, h], [x1, ym, h + r], [x0, ym, h + r]])} fill={unk ? undefined : C.roof} />
          <polygon points={pts([[x1, y0, h], [x1, y1, h], [x1, ym, h + r]])} fill={unk ? undefined : C.wall} />
        </g>
      )}
    </g>
  )
}

export function IsoHouse({
  model, compact, className, onMarkerClick, highlightId, extraMarkers = [], nameFor = markerName, reveal = 0, ringIds, ringKey = 0,
}: IsoHouseProps) {
  const reduced = useReduced()
  let order = 0 // pop stagger across zones
  const L = houseLayout(model, extraMarkers, compact)
  const { x: vx, y: vy, w: vw, h: vh } = L.viewBox
  const main = L.blocks[0]
  const last = L.blocks[L.blocks.length - 1]
  const end = last.x1
  const unplaced = [...model.unplaced, ...extraMarkers.filter((m) => m.zone === 'unplaced')]
  const gid = useId()

  const activate = (id: string) => onMarkerClick?.(id)
  const onKey = (id: string) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      activate(id)
    }
  }

  return (
    <figure className={cn('m-0', className)}>
      <motion.svg key={reveal} viewBox={`${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`} role="group" aria-label="House schematic"
        className="block h-auto w-full font-sans"
        initial={reveal && !reduced ? completedSettle.house.initial : false} animate={completedSettle.house.animate} transition={completedSettle.house.transition}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#DCEBFF" />
            <stop offset="1" stopColor="#FFF3DA" />
          </linearGradient>
        </defs>
        <rect data-sky x={vx} y={vy} width={vw} height={vh} rx={16} fill={`url(#${gid})`} />
        <polygon points={lot(end).map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}
          className="fill-leaf" fillOpacity={0.08} stroke={C.ground} />

        <g strokeWidth={1.8} strokeLinejoin="round" className="stroke-ink">
          {L.basement && (
            <g strokeDasharray="4 3">
              <polygon points={pts([[0, main.y1, -1.3], [main.x1, main.y1, -1.3], [main.x1, main.y1, 0], [0, main.y1, 0]])} fill={C.cut} />
              <polygon points={pts([[main.x1, main.y0, -1.3], [main.x1, main.y1, -1.3], [main.x1, main.y1, 0], [main.x1, main.y0, 0]])} fill={C.cutSide} />
            </g>
          )}
          {L.blocks.map((b) => <Block key={b.id} b={b} dashed={L.empty} />)}
          {L.attic && (
            <polyline points={pts([[0, main.y1, 2.2], [main.x1, main.y1, 2.2]])} fill="none" strokeWidth={1} strokeDasharray="2 3" />
          )}
          {L.grid && (
            <polygon points={pts([[end, last.y0 + 0.25, 0.1], [end, last.y0 + 1.25, 0.1], [end, last.y0 + 1.25, 1.05], [end, last.y0 + 0.25, 1.05]])}
              className="fill-sky-soft" />
          )}
        </g>

        {L.captions.map((t) => (
          <text key={t.text} x={t.x} y={t.y} textAnchor={t.anchor} transform={t.rotate ? `rotate(${t.rotate} ${t.x} ${t.y})` : undefined} className={CAP} aria-hidden>{t.text}</text>
        ))}

        {L.markers.map(({ m, x, y, label }) => {
          const t = TONE[m.tone]
          const hi = m.id === highlightId
          const ring = ringIds?.has(m.id) ?? false
          const pop = ring ? answerRipple.fill : completedSettle.marker(order++)
          return (
            <g
              key={m.id}
              role="button"
              tabIndex={0}
              aria-label={nameFor(m)}
              aria-pressed={hi || undefined}
              data-tone={m.tone}
              className="group cursor-pointer outline-none"
              onClick={() => activate(m.id)}
              onKeyDown={onKey(m.id)}
            >
              <circle cx={x} cy={y} r={hi ? 15 : 14} fill="transparent" strokeWidth={3}
                className={cn('group-focus-visible:stroke-sky', hi ? 'stroke-sky' : 'stroke-transparent')} />
              {ring && !reduced && (
                <motion.circle key={`ring-${ringKey}`} cx={x} cy={y} r={9} fill="none" strokeWidth={2} className="stroke-sky"
                  initial={answerRipple.ring.initial} animate={answerRipple.ring.animate} transition={answerRipple.ring.transition} />
              )}
              <motion.g key={ring ? `fill-${ringKey}` : 'marker'} initial={(ring || reveal) && !reduced ? pop.initial : false} animate={pop.animate} transition={pop.transition}>
                <circle cx={x} cy={y} r={9} strokeWidth={2} strokeDasharray={m.proposed ? '3 2' : undefined}
                  className={cn(t.fill, m.proposed ? 'stroke-leaf' : 'stroke-ink')} />
                <text x={x} y={y + 3.5} textAnchor="middle" fontSize={9} fontWeight={800} className={t.text} aria-hidden>
                  {m.n}
                </text>
              </motion.g>
              {label && (
                <text x={label.x} y={label.y} textAnchor={label.anchor} fontSize={10.5} fontWeight={600} className="fill-ink" aria-hidden>
                  {label.text}
                </text>
              )}
            </g>
          )
        })}
        {L.pills.map((p) => (
          <g key={p.zone} role="img" aria-label={`${p.more} more in ${ZONE_LABEL[p.zone].toLowerCase()}`}>
            <rect x={p.x - 13} y={p.y - 9} width={26} height={18} rx={9} className="fill-ink" />
            <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={10.5} fontWeight={800} className="fill-surface" aria-hidden>
              +{p.more}
            </text>
          </g>
        ))}

        <text data-caption x={vx + vw - 12} y={vy + vh - 12} textAnchor="end" className={CAP}>
          Schematic · not to scale
        </text>
      </motion.svg>
      {unplaced.length > 0 && (
        <figcaption className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {ZONE_LABEL.unplaced}:
          {unplaced.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-label={nameFor(m)}
              aria-pressed={m.id === highlightId || undefined}
              onClick={() => activate(m.id)}
              className={cn(
                'min-h-8 rounded-full border border-dashed border-stone bg-sand px-2.5 font-semibold text-ink',
                m.id === highlightId && 'border-solid border-sky',
              )}
            >
              {m.n} · {m.label}
            </button>
          ))}
        </figcaption>
      )}
    </figure>
  )
}
