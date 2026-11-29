import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Tag } from '@/components/ui'
import { cn } from '@/lib/utils'
import { Daylight, HouseFooter, IsoHouseView } from './IsoHouseView'
import { buildScene } from './scene'
import type { Callout, HouseWithCalloutsProps } from './props'
import type { HouseMarker } from './types'

type Card = { marker: HouseMarker; callout: Callout }
type Leader = { id: string; d: string; end: [number, number] }

const WIDE_PX = 900 // below this the cards stack under the house

/** Left column gets the markers left of centre; each column runs top to bottom so leaders never cross. */
function splitColumns(cards: Card[], xOf: (id: string) => number): [Card[], Card[]] {
  const byX = [...cards].sort((a, b) => xOf(a.marker.id) - xOf(b.marker.id))
  const half = Math.ceil(byX.length / 2)
  return [byX.slice(0, half), byX.slice(half)]
}

function CalloutCard({
  card,
  side,
  selected,
  onSelect,
  onHover,
}: {
  card: Card
  side: 'left' | 'right' | 'stack'
  selected: boolean
  onSelect?: (id: string) => void
  onHover: (id: string | null) => void
}) {
  const { marker: m, callout: c } = card
  return (
    <button
      type="button"
      data-callout-id={m.id}
      data-side={side}
      aria-pressed={selected}
      onClick={() => onSelect?.(m.id)}
      onMouseEnter={() => onHover(m.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(m.id)}
      onBlur={() => onHover(null)}
      className={cn(
        'group relative w-full rounded-card border bg-surface px-4 py-3 text-left transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(.16,1,.3,1)]',
        selected ? 'border-2 border-ink px-[15px] py-[11px] shadow-sticker' : 'border-line hover:-translate-y-0.5 hover:border-ink/40',
      )}
    >
      <span className="block font-display text-[15px] font-extrabold leading-tight tracking-[-0.015em] text-ink">
        <span className="tabular">{m.n}</span> · {c.title}
      </span>
      {c.detail && <span className="mt-1 block text-[12.5px] leading-snug text-muted">{c.detail}</span>}
      {c.tag && <Tag tone={c.tag.tone} className="mt-2.5">{c.tag.text}</Tag>}
    </button>
  )
}

export function HouseWithCallouts({ describe, maxCallouts = 6, className, selectedId = null, onSelect, ...house }: HouseWithCalloutsProps) {
  const { model } = house
  const root = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [layout, setLayout] = useState<{ wide: boolean; w: number; h: number; leaders: Leader[] }>({ wide: true, w: 0, h: 0, leaders: [] })

  // Cards for drawn markers only (a leader needs a marker to land on), in number order.
  const scene = useMemo(() => buildScene(model, { aspect: 1.62 }), [model])
  const cards = useMemo(() => {
    const out: Card[] = []
    for (const p of [...scene.placed].sort((a, b) => a.marker.n - b.marker.n)) {
      const callout = describe(p.marker)
      if (callout) out.push({ marker: p.marker, callout })
      if (out.length >= maxCallouts) break
    }
    return out
  }, [scene, describe, maxCallouts])
  const [left, right] = useMemo(() => {
    const xOf = (id: string) => scene.placed.find((p) => p.marker.id === id)?.x ?? 0
    const yOf = (id: string) => scene.placed.find((p) => p.marker.id === id)?.y ?? 0
    const [l, r] = splitColumns(cards, xOf)
    const byY = (a: Card, b: Card) => yOf(a.marker.id) - yOf(b.marker.id)
    return [l.sort(byY), r.sort(byY)]
  }, [cards, scene])

  // Measure cards and markers after layout; redraw leaders on resize.
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const measure = () => {
      const box = el.getBoundingClientRect()
      const wide = box.width >= WIDE_PX
      const leaders: Leader[] = []
      if (wide)
        for (const card of el.querySelectorAll<HTMLElement>('[data-callout-id]')) {
          const id = card.dataset.calloutId!
          const marker = el.querySelector<HTMLElement>(`[data-marker-id="${CSS.escape(id)}"]`)
          if (!marker) continue
          const c = card.getBoundingClientRect()
          const m = marker.getBoundingClientRect()
          const fromLeft = card.dataset.side === 'left'
          const sx = (fromLeft ? c.right : c.left) - box.left
          const sy = c.top + Math.min(30, c.height / 2) - box.top
          const ex = m.left + m.width / 2 - box.left
          const ey = m.top + m.height / 2 - box.top
          const r = 17 // stop at the marker's rim
          const ang = Math.atan2(ey - sy, ex - sx)
          const tx = ex - Math.cos(ang) * r
          const ty = ey - Math.sin(ang) * r
          const k = Math.abs(tx - sx) * 0.45
          const d = `M${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + (fromLeft ? k : -k)).toFixed(1)} ${sy.toFixed(1)}, ${(tx + (fromLeft ? -k * 0.35 : k * 0.35)).toFixed(1)} ${ty.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`
          leaders.push({ id, d, end: [sx, sy] })
        }
      setLayout({ wide, w: box.width, h: box.height, leaders })
    }
    // The observer fires once on observe, so the first measure also happens off the effect body.
    // Older engines and jsdom have no ResizeObserver: fall back to window resizes.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(el)
    if (!ro) window.addEventListener('resize', measure)
    // Markers pop in during the reveal; re-measure once they have settled.
    const t = window.setTimeout(measure, ro ? 2600 : 0)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
      window.clearTimeout(t)
    }
  }, [left, right, selectedId])

  const active = hover ?? selectedId
  const sides = layout.wide && cards.length > 0
  const column = (list: Card[], side: 'left' | 'right') => (
    <div className={cn('flex flex-col gap-3', sides ? 'relative z-20 justify-center' : 'contents')}>
      {list.map((card) => (
        <CalloutCard
          key={card.marker.id}
          card={card}
          side={sides ? side : 'stack'}
          selected={selectedId === card.marker.id}
          onSelect={onSelect}
          onHover={setHover}
        />
      ))}
    </div>
  )

  return (
    <div
      ref={root}
      className={cn('relative isolate overflow-hidden rounded-tile border border-line', house.dimmed && 'grayscale opacity-55', className)}
    >
      <Daylight size="hero" />
      <div className="relative flex justify-center pt-4">
        <span className="rounded-full border border-line bg-surface/85 px-3 py-1 text-[12px] font-semibold text-muted">
          Schematic · not to scale{onSelect ? ' · select a component' : ''}
        </span>
      </div>
      <div
        className={cn(
          'relative grid gap-4 p-5',
          sides ? 'grid-cols-[minmax(220px,260px)_minmax(0,1fr)_minmax(220px,260px)] items-center' : 'grid-cols-1 sm:grid-cols-2',
        )}
      >
        {sides && column(left, 'left')}
        {/* Wide: the lawn may run under the cards, so the house itself gets the room. */}
        <div className={cn('relative min-w-0', sides && '-mx-20', !sides && 'sm:col-span-2', !sides && layout.wide && 'mx-auto w-full max-w-[760px]')}>
          <IsoHouseView {...house} dimmed={false} size="hero" selectedId={selectedId} onSelect={onSelect} hoveredId={active} backdrop={false} footer={false} />
        </div>
        {sides ? column(right, 'right') : column([...left, ...right].sort((a, b) => a.marker.n - b.marker.n), 'left')}
      </div>
      <HouseFooter model={model} size="hero" selectedId={selectedId} onSelect={onSelect} legend caption={false} />
      {layout.wide && layout.leaders.length > 0 && (
        <svg aria-hidden className="pointer-events-none absolute inset-0 z-[5]" width={layout.w} height={layout.h}>
          {layout.leaders.map((l) => {
            const on = l.id === active
            return (
              <g key={l.id}>
                <path
                  d={l.d}
                  fill="none"
                  stroke="#10241C"
                  strokeWidth={on ? 1.6 : 1.25}
                  strokeDasharray={on ? undefined : '4 4'}
                  strokeOpacity={on ? 0.9 : 0.42}
                  strokeLinecap="round"
                  className="transition-[stroke-opacity] duration-200"
                />
                <circle cx={l.end[0]} cy={l.end[1]} r={3} fill="#FFFFFF" stroke="#10241C" strokeWidth={1.5} strokeOpacity={on ? 1 : 0.6} />
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}
