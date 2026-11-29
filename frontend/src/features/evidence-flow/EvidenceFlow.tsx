import { useReducedMotion, animate } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { SiteSnapshot } from '@/api/types'
import { cn } from '@/lib/utils'
import { flowCounts } from './flowCounts'

// Token hexes; inside SVG we paint with values, not classes.
const C = {
  ink: '#10241C', line: '#F0E3CC', sand: '#FBF4E6', muted: '#5D6B63', sage: '#9FB5AA',
  sun: '#FFB020', leaf: '#1F8A5B', coral: '#E5533D', sky: '#2D6CDF', stone: '#B9AE98',
} as const

type Node = { id: string; x: number; y: number; w: number; h: number; label: string; value: number; sub?: string; color: string; dark?: boolean; dashed?: boolean }
type Link = { from: string; to: string; value: number; color: string; fromY?: number; toY?: number }

const W = 1000
const H = 400

/** Counts tick up to their real value instead of jumping (still the real number at rest). */
function useTicker(value: number) {
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    if (reduce) {
      from.current = value
      return
    }
    const controls = animate(from.current, value, {
      duration: 0.6,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    })
    from.current = value
    return () => controls.stop()
  }, [value, reduce])
  return reduce ? value : shown
}

function NodeBox({ n }: { n: Node }) {
  const v = useTicker(n.value)
  const muted = n.value === 0
  return (
    <g>
      <rect
        x={n.x}
        y={n.y}
        width={n.w}
        height={n.h}
        rx={14}
        fill={n.dark ? C.ink : '#fff'}
        stroke={n.dashed ? C.stone : n.dark ? C.ink : n.color}
        strokeWidth={n.dashed ? 1.6 : 2}
        strokeDasharray={n.dashed ? '6 5' : undefined}
        opacity={muted && !n.dark ? 0.75 : 1}
      />
      <text
        x={n.x + 14}
        y={n.y + 34}
        fontFamily="'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif"
        fontWeight={800}
        fontSize={28}
        letterSpacing={-0.8}
        fill={n.dark ? C.sun : muted ? C.stone : C.ink}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {v}
        {n.sub && (
          <tspan fontSize={14} fontWeight={700} fill={n.dark ? C.sage : C.muted} dx={3}>
            {n.sub}
          </tspan>
        )}
      </text>
      <text x={n.x + 14} y={n.y + 54} fontFamily="'Inter Variable', Inter, sans-serif" fontWeight={600} fontSize={12.5} fill={n.dark ? C.sage : C.muted}>
        {n.label}
      </text>
    </g>
  )
}

function ribbon(a: Node, b: Node, l: Link, thick: number) {
  const x1 = a.x + a.w
  const x2 = b.x
  const y1 = l.fromY ?? a.y + a.h / 2
  const y2 = l.toY ?? b.y + b.h / 2
  const mx = (x1 + x2) / 2
  return { d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`, thick }
}

/**
 * E2: one living flow from "what we got" to "what we answered". Ribbons are as thick as the real counts;
 * particles move only while the run is live (events arriving), never as decoration.
 */
export function EvidenceFlow({ snapshot, className, compact }: { snapshot: SiteSnapshot; className?: string; compact?: boolean }) {
  const reduce = useReducedMotion()
  const k = flowCounts(snapshot)
  const live = snapshot.run.status === 'running'

  const nodes: Node[] = [
    { id: 'photos', x: 8, y: 20, w: 136, h: 120, label: 'photos', value: k.photos, sub: k.photosTotal > k.photos ? `/${k.photosTotal}` : undefined, color: C.sun },
    { id: 'stills', x: 8, y: 160, w: 136, h: 76, label: 'clip stills', value: k.stills, color: C.stone },
    { id: 'said', x: 8, y: 256, w: 136, h: 124, label: 'statements', value: k.statements, color: C.sky },
    { id: 'facts', x: 222, y: 20, w: 136, h: 360, label: 'things noticed', value: k.facts, color: C.ink, dark: true },
    { id: 'parts', x: 436, y: 40, w: 140, h: 170, label: 'components', value: k.components, color: C.leaf },
    { id: 'unplaced', x: 436, y: 236, w: 140, h: 84, label: 'not placed', value: k.unplaced, color: C.stone },
    { id: 'answered', x: 654, y: 20, w: 140, h: 170, label: 'answered', value: k.answered, color: C.leaf },
    { id: 'open', x: 654, y: 214, w: 140, h: 166, label: 'still open', value: k.open, color: C.coral },
    { id: 'checked', x: 862, y: 40, w: 130, h: 150, label: 'double-checked', value: k.checked, color: C.ink, dashed: k.checked === 0 },
  ]
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const links: Link[] = [
    { from: 'photos', to: 'facts', value: k.photos, color: C.sun, toY: 80 },
    { from: 'stills', to: 'facts', value: k.stills, color: C.stone, toY: 200 },
    { from: 'said', to: 'facts', value: k.statements, color: C.sky, toY: 318 },
    { from: 'facts', to: 'parts', value: k.components, color: C.leaf, fromY: 125 },
    { from: 'facts', to: 'unplaced', value: k.unplaced, color: C.stone, fromY: 278 },
    { from: 'parts', to: 'answered', value: k.answered, color: C.leaf, fromY: 100 },
    { from: 'parts', to: 'open', value: k.open, color: C.coral, fromY: 160 },
    { from: 'answered', to: 'checked', value: k.checked, color: C.ink },
  ]
  const max = Math.max(1, ...links.map((l) => l.value))

  return (
    <figure className={cn('relative', className)} aria-label="How the evidence became answers">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto max-h-[clamp(170px,calc(100dvh-630px),360px)] w-full" role="img" aria-hidden>
        {links.map((l) => {
          const r = ribbon(byId[l.from], byId[l.to], l, l.value === 0 ? 2 : 6 + (34 * l.value) / max)
          return (
            <g key={`${l.from}-${l.to}`}>
              <path d={r.d} stroke={l.color} strokeOpacity={l.value === 0 ? 0.18 : 0.22} strokeWidth={r.thick} fill="none" strokeLinecap="round" />
              <path d={r.d} stroke={l.color} strokeOpacity={l.value === 0 ? 0.25 : 0.55} strokeWidth={1.2} fill="none" strokeDasharray={l.value === 0 ? '4 6' : undefined} />
              {live && !reduce && l.value > 0 &&
                [0, 1, 2].map((i) => (
                  <circle key={i} r={2.6} fill={l.color === C.ink ? C.sun : l.color}>
                    <animateMotion dur={`${2.2 + i * 0.35}s`} begin={`${i * 0.7}s`} repeatCount="indefinite" path={r.d} />
                  </circle>
                ))}
            </g>
          )
        })}
        {nodes.map((n) => (
          <NodeBox key={n.id} n={n} />
        ))}
      </svg>
      {!compact && (
        <figcaption className="mt-3 grid grid-cols-5 gap-3 text-[12px] leading-snug [@media(max-height:940px)]:hidden">
          {[
            ['What we got', 'Your photos, clips and the conversation'],
            ['What we noticed', 'Investigator: each fact with its source'],
            ["What's in the house", 'Facts grouped into components'],
            ['What we answered', 'Analyst: checklist items with sources'],
            ['Second opinion', 'Skeptic: re-checks each answer'],
          ].map(([t, d]) => (
            <span key={t}>
              <b className="block font-semibold text-ink">{t}</b>
              <span className="text-muted">{d}</span>
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  )
}
