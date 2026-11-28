import { Check, Loader2 } from 'lucide-react'
import type { Run, RunStage } from '@/api/types'
import { cn } from '@/lib/utils'

const STAGES: { id: RunStage; label: string }[] = [
  { id: 'planning', label: 'Planning the pass' },
  { id: 'extracting', label: 'Reading photos, clips and notes' },
  { id: 'linking', label: 'Linking what belongs together' },
  { id: 'analysing', label: 'Working out what is there' },
  { id: 'verifying', label: 'Checking it against the evidence' },
  { id: 'publishing', label: 'Filling in the checklist' },
]

/** The real stages of the run, driven only by `run.stage`. */
export function Stages({ run }: { run: Run }) {
  const current = STAGES.findIndex((stage) => stage.id === run.stage)
  return (
    <div>
      <ol aria-label="Analysis stages" className="space-y-3">
        {STAGES.map((stage, index) => {
          const state = index < current ? 'done' : index === current ? 'current' : 'upcoming'
          return (
            <li
              key={stage.id}
              aria-current={state === 'current' ? 'step' : undefined}
              className={cn(
                'flex items-center gap-3 text-[15px]',
                state === 'current' ? 'font-medium text-foreground' : 'text-muted-foreground',
                state === 'upcoming' && 'opacity-70',
              )}
            >
              <span aria-hidden className="flex size-5 items-center justify-center">
                {state === 'done' && <Check className="size-4" />}
                {state === 'current' && <Loader2 className="size-4 animate-spin text-primary motion-reduce:animate-none" />}
                {state === 'upcoming' && <span className="size-1.5 rounded-full bg-border" />}
              </span>
              <span>
                {stage.label}
                <span className="sr-only">{state === 'done' ? ' (done)' : state === 'current' ? ' (in progress)' : ''}</span>
              </span>
            </li>
          )
        })}
      </ol>
      {run.totalSources > 0 && (
        <p role="status" className="mt-5 text-sm text-muted-foreground tabular">
          {run.processedSources} of {run.totalSources} sources read
        </p>
      )}
    </div>
  )
}
