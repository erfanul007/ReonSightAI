import { motion, useReducedMotion } from 'motion/react'
import type { RunStage, SiteSnapshot } from '@/api/types'
import { cn } from '@/lib/utils'
import { needsYou } from '@/lib/domain'

const TEAM = [
  { id: 'planner', name: 'Planner', job: 'Picks what to check for this scope', stages: ['planning'] },
  { id: 'investigator', name: 'Investigator', job: 'Reads every photo, clip and sentence', stages: ['extracting', 'linking'] },
  { id: 'analyst', name: 'Analyst', job: 'Fills the checklist, each answer cited', stages: ['analysing', 'publishing'] },
  { id: 'skeptic', name: 'Skeptic', job: 'Second opinion on every answer', stages: ['verifying'] },
] as const

const ORDER: RunStage[] = ['planning', 'extracting', 'linking', 'analysing', 'verifying', 'publishing']

type State = 'done' | 'working' | 'waiting'

function stateOf(stages: readonly RunStage[], s: SiteSnapshot): State {
  if (s.run.status === 'completed' || s.run.status === 'partial') return 'done'
  if (s.run.status !== 'running' || !s.run.stage) return 'waiting'
  const now = ORDER.indexOf(s.run.stage)
  if (stages.includes(s.run.stage)) return 'working'
  // The Analyst publishes after the Skeptic: done only when every one of its stages is behind us.
  return stages.every((st) => ORDER.indexOf(st) < now) ? 'done' : 'waiting'
}

/** "The team working on your visit": business roles, never "agent 3 running" (UI_UX §1.7). */
export function TeamTiles({ snapshot, className, vertical }: { snapshot: SiteSnapshot; className?: string; vertical?: boolean }) {
  const reduce = useReducedMotion()
  const yours = needsYou(snapshot).length
  const progress = snapshot.run.totalSources ? snapshot.run.processedSources / snapshot.run.totalSources : 0
  return (
    <ol className={cn('grid gap-2', vertical ? 'grid-cols-1' : 'grid-cols-5', className)} aria-label="The team working on your visit">
      {TEAM.map((t) => {
        const st = stateOf(t.stages, snapshot)
        return (
          <li
            key={t.id}
            className={cn(
              'flex flex-col rounded-[14px] border p-3 transition-colors duration-500', vertical ? 'min-h-0' : 'min-h-[112px]',
              st === 'working' && 'border-sun bg-sun',
              st === 'done' && 'border-transparent bg-mint',
              st === 'waiting' && 'border-line bg-sand',
            )}
          >
            <b className="font-display text-[14px] font-extrabold">{t.name}</b>
            <span className={cn('mt-0.5 text-[11.5px] leading-snug', st === 'working' ? 'text-ink/80' : 'text-muted', vertical && st !== 'working' && 'sr-only')}>{t.job}</span>
            <span className={cn('mt-auto text-[11.5px] font-bold', vertical ? 'pt-1' : 'pt-2')}>
              {st === 'done' ? <span className="text-leaf">Done</span> : st === 'working' ? 'Working' : <span className="text-muted">Waiting</span>}
            </span>
            {st === 'working' && t.id === 'investigator' && (
              <span className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink/15" aria-hidden>
                <motion.span
                  className="block h-full rounded-full bg-ink"
                  initial={false}
                  animate={{ width: `${Math.round(progress * 100)}%` }}
                  transition={reduce ? { duration: 0 } : { duration: 0.4 }}
                />
              </span>
            )}
          </li>
        )
      })}
      <li
        className={cn(
          'flex flex-col rounded-[14px] border p-3', vertical ? 'min-h-0' : 'min-h-[112px]',
          yours > 0 && snapshot.run.status !== 'running' ? 'border-ink bg-ink text-white shadow-sticker' : 'border-line bg-sand',
        )}
      >
        <b className="font-display text-[14px] font-extrabold">You</b>
        <span className={cn('mt-0.5 text-[11.5px] leading-snug', yours > 0 && snapshot.run.status !== 'running' ? 'text-sage' : 'text-muted', vertical && 'sr-only')}>
          Decide what only a person can
        </span>
        <span className={cn('mt-auto text-[11.5px] font-bold', vertical ? 'pt-1' : 'pt-2')}>
          {snapshot.run.status === 'running' ? (
            <span className="text-muted">Waiting</span>
          ) : yours > 0 ? (
            <span className="text-sun">{yours === 1 ? '1 thing for you' : `${yours} things for you`}</span>
          ) : (
            <span className="text-leaf">Nothing open</span>
          )}
        </span>
      </li>
    </ol>
  )
}
