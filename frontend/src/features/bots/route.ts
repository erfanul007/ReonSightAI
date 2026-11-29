// Where a bot stands on its target. Pure, so the layer only reads rectangles and this decides the point.
export type Edge = 'left' | 'right' | 'top' | 'top-left' | 'top-right'
/** The crew, named for the kind of work each one does (D44). One bot per name, so a name is always in one place. */
export const CREW = ['Sort', 'Scout', 'Lens', 'Echo', 'Link', 'Tick', 'Doubt', 'Rig'] as const
export type BotName = (typeof CREW)[number]
/**
 * One bot's job: `name` stands on `at` of the first element matching `sel` and, once there, says `say`: one short
 * line about the work in front of it, built from what the screen really shows. `build`: the target pops into being
 * when the bot lands.
 */
export type Spot = { name: BotName; sel: string; at: Edge; say: string; build?: boolean }
export type Point = { x: number; y: number }
type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number }

export const BOT = 42 // px, the bot's box

/** Top-left of the bot's box. Side spots stay inside the viewport when the target is taller than the screen. */
export function spotPoint(r: Box, at: Edge, viewportH: number): Point {
  const ride = r.top - BOT + 7 // treads overlap the edge it rides on
  if (at === 'top') return { x: r.left + r.width / 2 - BOT / 2, y: ride }
  if (at === 'top-left') return { x: r.left + 20, y: ride }
  if (at === 'top-right') return { x: r.right - BOT - 20, y: ride }
  const mid = Math.min(Math.max(r.top + r.height / 2, 96), viewportH - 96) - BOT / 2
  return { x: (at === 'left' ? r.left : r.right) - BOT / 2, y: mid }
}
