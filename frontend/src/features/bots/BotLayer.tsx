// D41/D44: the assistant's crew. Named bots leave the assistant's badge (`data-bot-home`) only for work that is really
// happening, say what they are doing while they stand on it, and return. Never blocks input.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { motion, useAnimationFrame, useSpring } from 'motion/react'
import { useReduced } from '@/lib/motion'
import { Bot } from './Bot'
import { BOT, CREW, spotPoint, type Point, type Spot } from './route'

let spots: Spot[] = []
const listeners = new Set<() => void>()
function set(next: Spot[]) {
  if (!spots.length && !next.length) return
  spots = next
  listeners.forEach((l) => l())
}

/** Send bots to work (a new job replaces the running one), or call them home. */
export const bots = {
  work: (to: Spot[]) => set(to),
  home: () => set([]),
}

const visible = (el: Element | null) => {
  const r = el?.getBoundingClientRect()
  return r && r.width > 0 ? r : null
}

/** Centre of the assistant's badge: where bots come from, return to, and what their tether leads back to. */
function homeEl() {
  for (const el of document.querySelectorAll('[data-bot-home]')) if (visible(el)) return el
  return null
}

function homePoint(): Point | null {
  const r = visible(homeEl())
  return r ? { x: r.left + r.width / 2 - BOT / 2, y: r.top + r.height / 2 - BOT / 2 } : null
}

// D43: what a bot touches answers physically. Added on top of whatever transform the element already has, sized in
// pixels so a small node and a whole panel give by the same amount; transform and opacity only.
const jelly = (px: number, w: number, h: number) => {
  const sx = px / w, sy = px / h
  return [0, 1, -0.6, 0.35, -0.15, 0].map((k) => ({ transform: `scale(${1 + k * sx}, ${1 - k * sy})` }))
}
function react(el: Element, kind: 'land' | 'tap' | 'build') {
  if (!('animate' in el) || !(el instanceof HTMLElement || el instanceof SVGElement)) return
  const { width: w, height: h } = el.getBoundingClientRect()
  if (el instanceof SVGElement) Object.assign(el.style, { transformBox: 'fill-box', transformOrigin: 'center' })
  el.animate(jelly(kind === 'tap' ? 5 : kind === 'land' ? 14 : 22, w, h), { duration: kind === 'tap' ? 380 : 620, easing: 'ease-out', composite: 'add' })
  if (kind === 'build') el.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' })
}
/** The commander's badge kicks when a helper leaves or comes back. */
const kick = () => homeEl()?.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.45) rotate(-12deg)' }, { transform: 'scale(1)' }], { duration: 360, easing: 'ease-out' })

export function BotLayer() {
  const jobs = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => spots)
  if (useReduced()) return null
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 max-md:hidden">
      {CREW.map((name) => <Slot key={name} spot={jobs.find((j) => j.name === name)} />)}
    </div>
  )
}

/** Keeps a bot mounted from its first job until it is back in the badge. */
function Slot({ spot }: { spot?: Spot }) {
  const [on, setOn] = useState(false)
  if (spot && !on) setOn(true)
  return on ? <Sprite spot={spot} onGone={() => setOn(false)} /> : null
}

function Sprite({ spot, onGone }: { spot?: Spot; onGone: () => void }) {
  const el = useRef<HTMLDivElement>(null)
  const [start] = useState(() => homePoint() ?? { x: -99, y: -99 })
  const spring = { stiffness: 320, damping: 27 } // quick and decisive: there in about a third of a second
  const x = useSpring(start.x, spring)
  const y = useSpring(start.y, spring)
  const homeSince = useRef(0)
  const landed = useRef(false)
  const lastTap = useRef(0)
  useEffect(() => (kick(), () => void kick()), [])
  const tether = useRef<SVGLineElement>(null)
  const [last, setLast] = useState(spot)
  if (spot && spot !== last) setLast(spot) // keeps the name on the way home
  const sel = useRef(spot?.sel)

  // Follows the live rectangle every frame, so a bot on a sliding panel travels with it.
  useAnimationFrame((now) => {
    const node = el.current
    if (!node) return
    if (sel.current !== spot?.sel) { sel.current = spot?.sel; landed.current = false } // a new job lands afresh
    const target = spot ? document.querySelector(spot.sel) : null
    const rect = visible(target)
    const work = spot && rect ? spotPoint(rect, spot.at, window.innerHeight) : null
    const home = homePoint() ?? start
    const goal = work ?? home
    x.set(goal.x)
    y.set(goal.y)
    const near = Math.hypot(x.get() - goal.x, y.get() - goal.y) < 9
    const state = !near ? 'moving' : work ? 'working' : 'home'
    node.dataset.state = state
    if (target && state === 'working') {
      // landing shakes (or builds) the target; after that every strike of the arm gives it a small knock
      // once per job: the target's own wobble moves its edge, which must not count as a second landing
      if (!landed.current) { landed.current = true; react(target, spot?.build ? 'build' : 'land'); lastTap.current = now }
      else if (now - lastTap.current > 1400) { react(target, 'tap'); lastTap.current = now }
    }
    node.dataset.side = x.get() > window.innerWidth - 240 ? 'left' : 'right'
    const line = tether.current
    if (line) {
      line.setAttribute('x1', String(home.x + BOT / 2))
      line.setAttribute('y1', String(home.y + BOT / 2))
      line.setAttribute('x2', String(x.get() + BOT / 2))
      line.setAttribute('y2', String(y.get() + BOT / 2))
    }
    const vx = x.getVelocity()
    if (Math.abs(vx) > 30) node.dataset.face = vx < 0 ? 'left' : 'right'
    if (near && !work && !spot) {
      homeSince.current ||= now
      if (now - homeSince.current > 220) onGone() // after the shrink into the badge
    } else homeSince.current = 0
  })

  return (
    <>
      {/* the tether back to the assistant: these are its helpers, not free agents */}
      <svg className="bot-tether absolute inset-0 size-full"><line ref={tether} /></svg>
      <motion.div ref={el} data-testid="bot" data-state="home" className="bot absolute top-0 left-0" style={{ x, y }}>
        <Bot />
        {/* the dialogue window: only while standing on the work, and re-popped whenever the line changes */}
        {last && <span className="bot-say" key={last.say}><b>{last.name}</b>{last.say}</span>}
      </motion.div>
    </>
  )
}
