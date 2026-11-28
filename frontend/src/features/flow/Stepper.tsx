import { Check } from 'lucide-react'
import { Link } from 'react-router'
import type { SiteSnapshot } from '@/api/types'
import { cn } from '@/lib/utils'
import { STEPS, stepDone, stepIndex, stepPath, type StepId } from './steps'

/** Plain numbered steps on a thin line. Done and current steps are links; later steps are text. */
export function Stepper({ snapshot, current, wide = false }: { snapshot: SiteSnapshot; current: StepId; wide?: boolean }) {
  const currentIndex = stepIndex(current)
  return (
    <nav aria-label="Steps" className={cn('mx-auto w-full px-6', wide ? 'max-w-5xl' : 'max-w-3xl')}>
      <ol className="flex items-center gap-2 text-sm">
        {STEPS.map((step, index) => {
          const done = stepDone(snapshot, step.id)
          const isCurrent = step.id === current
          const reachable = index <= currentIndex || done || stepDone(snapshot, STEPS[Math.max(0, index - 1)].id)
          const label = (
            <span className="inline-flex items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  'inline-flex size-5 items-center justify-center rounded-full text-[11px] tabular',
                  isCurrent
                    ? 'bg-primary text-white'
                    : done
                      ? 'bg-foreground/80 text-white'
                      : 'border border-border text-muted-foreground',
                )}
              >
                {done && !isCurrent ? <Check className="size-3" /> : index + 1}
              </span>
              <span className={cn(isCurrent ? 'font-medium text-foreground' : 'text-muted-foreground')}>{step.title}</span>
            </span>
          )
          return (
            <li key={step.id} className="flex flex-1 items-center gap-2 last:flex-none">
              {reachable && !isCurrent ? (
                <Link to={stepPath(snapshot.site.id, step.id)} className="inline-flex rounded-md hover:text-foreground">
                  {label}
                </Link>
              ) : (
                <span className="inline-flex" aria-current={isCurrent ? 'step' : undefined}>{label}</span>
              )}
              {index < STEPS.length - 1 && <span aria-hidden className="h-px flex-1 bg-border" />}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
