import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'
import { buildScene, type Scene, type Shape } from './scene'
import type { IsoHouseProps } from './props'
import type { HouseMarker } from './types'
import { MARKER_GHOST, MARKER_SOLID, RING, TONE_DOT, ZONE_PHRASE, markerName } from './labels'

type Size = NonNullable<IsoHouseProps['size']>

const SIZE: Record<Size, { aspect: number; stroke: number; dash: string; marker: number; font: number }> = {
  hero: { aspect: 1.62, stroke: 1.6, dash: '5 4', marker: 30, font: 13 },
  card: { aspect: 1.36, stroke: 1.3, dash: '4 3', marker: 24, font: 11 },
  mini: { aspect: 96 / 72, stroke: 0.75, dash: '2 1.6', marker: 7, font: 0 },
}

const SETTLE = [0.16, 1, 0.3, 1] as const
const STEP_S = 0.12 // per painter group
const MARKERS_AT_S = 0.95 // markers start once the roof has landed
const STAGGER_S = 0.11

/** Daylight sky: warm paper rising into a pale sky, one sun disc with a soft glow in the corner. */
export function Daylight({ size, className }: { size: Size; className?: string }) {
  const sun = size === 'hero' ? 46 : size === 'card' ? 30 : 12
  const inset = size === 'hero' ? 34 : size === 'card' ? 20 : 8
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #E3ECFA 0%, #F3F2EE 52%, #FFF8EC 100%)' }} />
      <div
        className="absolute rounded-full"
        style={{
          width: sun * 7,
          height: sun * 7,
          right: inset + sun / 2 - (sun * 7) / 2,
          top: inset + sun / 2 - (sun * 7) / 2,
          background: 'radial-gradient(closest-side, rgb(255 176 32 / 26%), rgb(255 176 32 / 9%) 45%, transparent 100%)',
        }}
      />
      <div
        className="absolute rounded-full bg-sun"
        style={{ width: sun, height: sun, right: inset, top: inset, boxShadow: '0 0 0 6px rgb(255 176 32 / 16%), 0 0 0 14px rgb(255 176 32 / 7%)' }}
      />
    </div>
  )
}

function ShapeEl({ s, stroke, dash, clipId, blurId }: { s: Shape; stroke: number; dash: string; clipId: string; blurId: string }) {
  const common = {
    stroke: s.stroke ?? 'none',
    strokeWidth: (s.width ?? 1) * stroke,
    strokeDasharray: s.dash ? dash : undefined,
    strokeOpacity: s.opacity,
    vectorEffect: 'non-scaling-stroke' as const,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
  }
  if (s.kind === 'line') {
    const [[x1, y1], [x2, y2]] = s.pts
    return <line x1={x1} y1={y1} x2={x2} y2={y2} {...common} />
  }
  if (s.kind === 'hatch')
    return (
      <g clipPath={`url(#${clipId})`}>
        <clipPath id={clipId}>
          <polygon points={s.clip.map((p) => p.join(',')).join(' ')} />
        </clipPath>
        <path d={s.lines.map(([a, b]) => `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`).join('')} fill="none" {...common} />
      </g>
    )
  return (
    <polygon
      points={s.pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')}
      fill={s.fill ?? 'none'}
      fillOpacity={s.fillOpacity}
      filter={s.blur ? `url(#${blurId})` : undefined}
      {...common}
    />
  )
}

function SceneSvg({ scene, size, animate }: { scene: Scene; size: Size; animate: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const { stroke, dash } = SIZE[size]
  const { x, y, w, h } = scene.viewBox
  return (
    <svg aria-hidden viewBox={`${x} ${y} ${w} ${h}`} className="absolute inset-0 size-full overflow-visible" focusable="false">
      <defs>
        <filter id={`${uid}-blur`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={w / 90} />
        </filter>
      </defs>
      {scene.groups.map((g) => (
        <motion.g
          key={g.key}
          initial={animate ? { opacity: 0, y: g.step === 0 ? 0 : 14 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: g.step * STEP_S, ease: SETTLE }}
        >
          {g.shapes.map((s, i) => (
            <ShapeEl key={i} s={s} stroke={stroke} dash={dash} clipId={`${uid}-${g.key}-${i}`} blurId={`${uid}-blur`} />
          ))}
        </motion.g>
      ))}
    </svg>
  )
}

const pct = (v: number, origin: number, span: number) => `${(((v - origin) / span) * 100).toFixed(3)}%`

type MarkerProps = {
  marker: HouseMarker
  style: CSSProperties
  size: Size
  selected: boolean
  hovered: boolean
  highlighted: boolean
  showLabel: boolean
  interactive: boolean
  onSelect?: (id: string) => void
  delay: number | null // null: no entrance animation
  reduced: boolean
  ringKey: string
}

function Marker({ marker: m, style, size, selected, hovered, highlighted, showLabel, interactive, onSelect, delay, reduced, ringKey }: MarkerProps) {
  const { marker: px, font } = SIZE[size]
  const face = cn(
    'relative grid place-items-center rounded-full border-2 font-display font-extrabold leading-none tabular',
    m.proposed ? cn('border-dashed bg-surface', MARKER_GHOST[m.tone]) : cn('border-ink shadow-sticker-sm', MARKER_SOLID[m.tone]),
  )
  const entrance = delay === null
    ? { initial: false as const }
    : { initial: { scale: 0, opacity: 0 }, transition: { type: 'spring' as const, stiffness: 520, damping: 22, delay } }
  return (
    <motion.div
      className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
      style={style}
      data-marker-id={m.id}
      {...entrance}
      animate={{ scale: 1, opacity: 1 }}
    >
      <button
        type="button"
        aria-label={markerName(m)}
        aria-pressed={selected}
        tabIndex={interactive ? 0 : -1}
        onClick={() => onSelect?.(m.id)}
        className={cn(
          'group relative block cursor-pointer rounded-full outline-none transition-transform duration-200 ease-[cubic-bezier(.16,1,.3,1)]',
          'hover:-translate-y-0.5 focus-visible:-translate-y-0.5 active:translate-y-px',
          hovered && '-translate-y-0.5',
          !interactive && 'pointer-events-none',
        )}
      >
        {highlighted &&
          (reduced ? (
            <span aria-hidden className={cn('absolute -inset-2 rounded-full border-2 opacity-70', RING[m.tone])} />
          ) : (
            <motion.span
              key={ringKey}
              aria-hidden
              className={cn('absolute inset-0 rounded-full border-[2.5px]', RING[m.tone])}
              initial={{ scale: 1, opacity: 0.85 }}
              animate={{ scale: 2.4, opacity: 0 }}
              transition={{ duration: 1.4, repeat: 2, ease: 'easeOut', delay: (delay ?? 0) + 0.2 }}
            />
          ))}
        {selected && <span aria-hidden className="absolute -inset-[5px] rounded-full border-2 border-ink bg-surface/0" />}
        <span className={face} style={{ width: px, height: px, fontSize: font }}>
          {m.n}
        </span>
        {/* Focus ring sits outside the sticker so it never hides the number. */}
        <span aria-hidden className="pointer-events-none absolute -inset-[7px] rounded-full ring-sky ring-[3px] opacity-0 group-focus-visible:opacity-100" />
        {showLabel ? (
          <span
            aria-hidden
            className="absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap rounded-[9px] bg-ink px-2 py-[3px] text-[11.5px] font-semibold text-white"
          >
            {m.label}
          </span>
        ) : (
          <span
            aria-hidden
            className={cn(
              'pointer-events-none absolute bottom-full left-1/2 mb-2.5 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-[9px] bg-ink px-2.5 py-1 text-[12px] font-semibold text-white opacity-0 transition duration-150',
              'group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100',
              hovered && 'translate-y-0 opacity-100',
            )}
          >
            <span className="tabular text-sun">{m.n}</span> · {m.label}
          </span>
        )}
      </button>
    </motion.div>
  )
}

/** Fires once after the reveal has had time to play, so later markers pop without the intro stagger. */
function useIntro(active: boolean) {
  const [intro, setIntro] = useState(true)
  useEffect(() => {
    if (!active) return
    const t = window.setTimeout(() => setIntro(false), 3000)
    return () => window.clearTimeout(t)
  }, [active])
  return intro
}

export function IsoHouseView({
  model,
  size = 'hero',
  selectedId = null,
  onSelect,
  highlightIds = [],
  dimmed = false,
  reveal = false,
  className,
  hoveredId = null,
  showLabels = false,
  backdrop = true,
  footer,
}: IsoHouseProps) {
  const reduced = useReducedMotion() ?? false
  const scene = useMemo(() => buildScene(model, { aspect: SIZE[size].aspect }), [model, size])
  const intro = useIntro(!model.empty)
  const animate = reveal && !reduced
  const mini = size === 'mini'
  const showFooter = footer ?? !mini
  const { x: vx, y: vy, w: vw, h: vh } = scene.viewBox
  const order = [...scene.placed].sort((a, b) => a.marker.n - b.marker.n).map((p) => p.marker.id)
  const highlight = new Set(highlightIds)
  const ringKey = highlightIds.join('|')
  // Permanent labels only where a marker stands alone; stacked markers keep their tooltips.
  const perZone = new Map<string, number>()
  for (const p of scene.placed) perZone.set(p.marker.zone, (perZone.get(p.marker.zone) ?? 0) + 1)
  const count = model.markers.length + (model.overflowed?.length ?? 0) + model.unplaced.length

  const drawing = (
    <div className={cn('relative w-full', mini && 'h-full')} style={mini ? undefined : { aspectRatio: `${vw} / ${vh}` }}>
      {/* Keyed on emptiness: the reveal plays when data first arrives, not on every update. */}
      <SceneSvg key={model.empty ? 'empty' : 'house'} scene={scene} size={size} animate={animate && !model.empty} />
      {!mini &&
        scene.captions.map((c) => (
          <motion.span
            key={c.text}
            aria-hidden
            initial={animate && !model.empty ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ delay: MARKERS_AT_S - 0.2, duration: 0.4 }}
            className={cn(
              'pointer-events-none absolute -translate-y-1/2 whitespace-nowrap rounded-[6px] bg-bg/85 px-1.5 py-px text-[10px] font-bold uppercase tracking-[0.09em] text-muted',
              c.align === 'middle' && '-translate-x-1/2',
              c.align === 'end' && '-translate-x-full',
            )}
            style={{ left: pct(c.x, vx, vw), top: pct(c.y, vy, vh) }}
          >
            {c.text}
          </motion.span>
        ))}
      {mini
        ? scene.placed.map((p) => (
            <span
              key={p.marker.id}
              aria-hidden
              className={cn(
                'absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-[1.5px] ring-ink',
                p.marker.proposed ? 'bg-surface' : TONE_DOT[p.marker.tone],
              )}
              style={{ left: pct(p.x, vx, vw), top: pct(p.y, vy, vh) }}
            />
          ))
        : [...scene.placed].sort((a, b) => a.marker.n - b.marker.n).map((p) => {
            const i = order.indexOf(p.marker.id)
            return (
              <Marker
                key={p.marker.id}
                marker={p.marker}
                style={{ left: pct(p.x, vx, vw), top: pct(p.y, vy, vh) }}
                size={size}
                selected={selectedId === p.marker.id}
                hovered={hoveredId === p.marker.id}
                highlighted={highlight.has(p.marker.id)}
                showLabel={showLabels && perZone.get(p.marker.zone) === 1 && !scene.chips.some((c) => c.zone === p.marker.zone)}
                interactive
                onSelect={onSelect}
                delay={animate ? (intro ? MARKERS_AT_S + i * STAGGER_S : 0) : null}
                reduced={reduced}
                ringKey={ringKey}
              />
            )
          })}
      {!mini &&
        scene.chips.map((c) => (
          <motion.span
            key={c.zone}
            role="note"
            aria-label={`${c.count} more ${ZONE_PHRASE[c.zone]}, listed in the component list`}
            title={`${c.count} more ${ZONE_PHRASE[c.zone]}`}
            className={cn(
              'absolute z-10 -translate-y-1/2 rounded-full border-2 border-ink bg-surface px-1.5 font-display font-extrabold leading-none text-ink tabular',
              size === 'hero' ? 'ml-1 py-[5px] text-[12px]' : 'py-[3px] text-[10px]',
            )}
            style={{ left: pct(c.x, vx, vw), top: pct(c.y, vy, vh) }}
            initial={animate && intro ? { opacity: 0, scale: 0.6 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: MARKERS_AT_S + order.length * STAGGER_S, duration: 0.3 }}
          >
            +{c.count}
          </motion.span>
        ))}
      {model.empty && !mini && (
        <p className="absolute inset-x-0 bottom-[6%] flex justify-center">
          <span className="rounded-full border border-line bg-surface/90 px-3.5 py-1.5 text-[13px] font-semibold text-muted">
            The house appears here as the agents find things
          </span>
        </p>
      )}
    </div>
  )

  if (mini)
    return (
      <div
        role="img"
        aria-label={model.empty ? 'Schematic house, nothing found yet' : `Schematic house, ${count} components`}
        className={cn('relative h-[72px] w-[96px] shrink-0 overflow-hidden rounded-[12px] border border-line', dimmed && 'grayscale opacity-60', className)}
      >
        {backdrop && <Daylight size="mini" />}
        <div className="absolute inset-[3px]">{drawing}</div>
      </div>
    )

  return (
    <div
      role="group"
      aria-label="Schematic house, not to scale"
      className={cn(
        'relative isolate w-full transition-[filter,opacity] duration-500',
        backdrop && (size === 'hero' ? 'overflow-hidden rounded-tile border border-line' : 'overflow-hidden rounded-card border border-line'),
        dimmed && 'grayscale opacity-55',
        className,
      )}
    >
      {backdrop && <Daylight size={size} />}
      <div className={cn('relative', backdrop && (size === 'hero' ? 'px-6 pt-6' : 'px-3 pt-3'))}>{drawing}</div>
      {showFooter && (
        <HouseFooter model={model} size={size} selectedId={selectedId} onSelect={onSelect} padded={backdrop} />
      )}
    </div>
  )
}

/** The unplaced tray and the honesty line under the drawing. */
export function HouseFooter({
  model,
  size,
  selectedId,
  onSelect,
  padded = true,
  legend = true,
  caption = true,
}: {
  model: IsoHouseProps['model']
  size: Size
  selectedId: string | null
  onSelect?: (id: string) => void
  padded?: boolean
  legend?: boolean
  caption?: boolean
}) {
  const hero = size === 'hero'
  return (
    <div className={cn('relative flex flex-wrap items-center gap-x-4 gap-y-2', padded && (hero ? 'px-6 pb-5 pt-1' : 'px-3 pb-3'))}>
      {model.unplaced.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-semibold text-muted">Not placed on the house</span>
          {model.unplaced.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-label={markerName(m)}
              aria-pressed={selectedId === m.id}
              data-marker-id={m.id}
              onClick={() => onSelect?.(m.id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border border-dashed border-stone bg-surface/80 py-0.5 pl-0.5 pr-2.5 text-[12px] font-semibold text-ink transition-colors hover:border-ink',
                selectedId === m.id && 'border-solid border-ink shadow-sticker-sm',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'grid size-[20px] place-items-center rounded-full border-[1.5px] font-display text-[10.5px] font-extrabold tabular',
                  m.proposed ? cn('border-dashed bg-surface', MARKER_GHOST[m.tone]) : cn('border-ink', MARKER_SOLID[m.tone]),
                )}
              >
                {m.n}
              </span>
              {m.label}
            </button>
          ))}
        </div>
      )}
      <div className="ml-auto flex items-center gap-3 text-[11.5px] font-semibold text-muted">
        {hero && legend && !model.empty && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="inline-block size-3 rounded-full border-[1.5px] border-dashed border-muted" />
            dashed = proposed
          </span>
        )}
        {caption && <span>Schematic · not to scale</span>}
      </div>
    </div>
  )
}
