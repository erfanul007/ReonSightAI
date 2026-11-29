// M3 motion presets (UI_UX §6), one per event; features import these and define no durations or springs of their own.
// Rules: transform and opacity only, finite repeats, data is never hidden for choreography, superseded animations are
// cancelled, reduced motion shows end states at once, and nothing replays on reload: only items flagged `live` or
// mounted after the page's first data render animate.
import { createContext, createElement, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useReducedMotionConfig, type HTMLMotionProps, type Transition } from 'motion/react'

const easeOut = [0.16, 1, 0.3, 1] as const
const spring800 = { type: 'spring', duration: 0.8, bounce: 0.15 } as const

type Pose = { opacity?: number; x?: number; y?: number; scale?: number; scaleX?: number; scaleY?: number }
export type EnterPreset = { initial: Pose; animate: Pose; transition: Transition }

/** Run started: the chat moves (shared `layoutId`) and the canvas slides in, 800 ms spring. */
export const runStarted = {
  transition: spring800,
  canvas: { initial: { opacity: 0, x: 48 }, animate: { opacity: 1, x: 0 }, transition: spring800 },
} satisfies { transition: Transition; canvas: EnterPreset }

/** A new assistant message or card enters the thread (also the completion summary rising), 320 ms. */
export const messageIn: EnterPreset = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.32, ease: easeOut } }

/** The canvas changes phase (flow → question → report) or a trail opens: the new view rises in, 450 ms. Never a hard cut. */
export const phaseIn: EnterPreset = { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, ease: easeOut } }

/** D41/D43: the canvas is stretched open from its top-left corner and overshoots; the bot on its far corner is dragged along with the edge. */
export const botBuild: EnterPreset = { initial: { opacity: 0, y: 30, scaleX: 0.55, scaleY: 0.85 }, animate: { opacity: 1, y: 0, scaleX: 1, scaleY: 1 }, transition: { type: 'spring', duration: 0.95, bounce: 0.45 } }

/** `finding.proposed`: the card slides into "up next", 320 ms. */
export const findingIn: EnterPreset = { initial: { opacity: 0, x: 20 }, animate: { opacity: 1, x: 0 }, transition: { duration: 0.32, ease: easeOut } }

/** `clarification.required`: the stage expands (650 ms), then the tray rises (500 ms; transform only, so it stays readable). */
export const questionStage = {
  stage: { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.65, ease: easeOut } },
  tray: { initial: { y: 24 }, animate: { y: 0 }, transition: { duration: 0.5, delay: 0.65, ease: easeOut } },
} satisfies Record<string, EnterPreset>

/** `answer.published`: the changed marker fills and rings ×3, ~1.6 s in total. */
export const answerRipple = {
  fill: { initial: { scale: 0.6 }, animate: { scale: 1 }, transition: { type: 'spring', duration: 0.5, bounce: 0.4 } },
  ring: { initial: { scale: 1, opacity: 0.7 }, animate: { scale: 2.6, opacity: 0 }, transition: { duration: 0.53, repeat: 2, ease: 'easeOut' } },
} satisfies Record<string, EnterPreset>

/** `analysis.completed`: camera settles, markers pop with a 110 ms stagger, 900–1200 ms in total (scale only). */
export const completedSettle = {
  house: { initial: { scale: 1.08 }, animate: { scale: 1 }, transition: { duration: 1, ease: easeOut } },
  marker: (i: number): EnterPreset => ({
    initial: { scale: 0.4 }, animate: { scale: 1 }, transition: { duration: 0.4, delay: Math.min(i, 6) * 0.11, ease: easeOut },
  }),
}

/** `evidence.processed`: particles along the ribbons; only rendered while the run is running, so the loop ends with it. */
export const flowParticles: Transition = { duration: 2.2, ease: 'linear', repeat: Infinity }

/** Counters tick; a new value cancels the running tick and starts from where it is (batches bursts). */
export const counterTick: Transition = { duration: 0.3, ease: 'easeOut' }

/** `analysis.failed` / stale: the canvas greys (no spinner). */
export const failedGrey: Transition = { duration: 0.3 }

/** True when motion should show end states: the OS setting under `MotionConfig reducedMotion="user"`, or "always". */
export const useReduced = () => useReducedMotionConfig() ?? false

// ---------- live vs restored

type Settled = { mark: () => void; done: () => boolean }
const LiveContext = createContext<Settled | null>(null)

/** Wraps a page's data view: anything mounting inside it after its first commit is live (a real event this session). */
export function LiveScope({ children }: { children: ReactNode }) {
  const [settled] = useState<Settled>(() => {
    let done = false
    return { mark: () => void (done = true), done: () => done }
  })
  useEffect(() => settled.mark(), [settled])
  return createElement(LiveContext.Provider, { value: settled }, children)
}

/** Whether this component mounted live, fixed at mount. `explicit` (a thread message's `live`) wins. */
export function useLive(explicit?: boolean) {
  const scope = useContext(LiveContext)
  const [mountedLive] = useState(() => scope?.done() ?? false)
  return explicit ?? mountedLive
}

/** Motion props for an entrance: the preset when live and motion is allowed, else the end state at once. */
export function useEnter(preset: EnterPreset, explicit?: boolean) {
  const live = useLive(explicit)
  const reduced = useReduced()
  return { initial: live && !reduced ? preset.initial : (false as const), animate: preset.animate, transition: preset.transition }
}

type EnterProps = Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'transition'> & { preset: EnterPreset; live?: boolean; as?: 'div' | 'li' | 'aside' }

/** An element that plays `preset` once if it arrived live; restored ones render in their end state. */
export function Enter({ preset, live, as = 'div', ...rest }: EnterProps) {
  const props = useEnter(preset, live)
  return createElement(motion[as] as typeof motion.div, { ...rest, ...props })
}

// ---------- snapshot diffs and counters

/**
 * Ids whose signature differs from the previous snapshot's (new ids included); `n` bumps per change so a ring can
 * restart. The first render reports nothing, so a reload never replays a change.
 */
export function useChangedIds(sigs: Record<string, string>) {
  const fp = JSON.stringify(sigs)
  const [s, setS] = useState({ fp, sigs, ids: new Set<string>() as ReadonlySet<string>, n: 0 })
  if (s.fp !== fp) {
    // React's "store info from previous renders" pattern: adjust state while rendering, no effect.
    setS({ fp, sigs, ids: new Set(Object.keys(sigs).filter((id) => s.sigs[id] !== sigs[id])), n: s.n + 1 })
  }
  return s
}

/** A counter that ticks from its last shown value to `value`; mounts at `value` (no replay), jumps under reduced motion. */
export function Tick({ value }: { value: number }) {
  const reduced = useReduced()
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    if (reduced) {
      from.current = value
      return
    }
    const run = animate(from.current, value, {
      ...counterTick,
      onUpdate: (v) => {
        from.current = v
        setShown(Math.round(v))
      },
    })
    return () => run.stop()
  }, [value, reduced])
  return reduced ? value : shown
}
