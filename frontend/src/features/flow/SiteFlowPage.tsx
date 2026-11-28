import { useLayoutEffect, useRef } from 'react'
import { Navigate, useParams } from 'react-router'
import { useRunEvents, useSnapshot } from '@/api/hooks'
import { Button } from '@/components/Button'
import { AnalyseStep } from './analyse/AnalyseStep'
import { ChecklistStep } from './checklist/ChecklistStep'
import { CollectStep } from './collect/CollectStep'
import { HandoverStep } from './handover/HandoverStep'
import { ReviewStep } from './review/ReviewStep'
import { defaultStep, isStepId, stepPath } from './steps'

const STEP_COMPONENTS = {
  collect: CollectStep,
  analyse: AnalyseStep,
  review: ReviewStep,
  checklist: ChecklistStep,
  handover: HandoverStep,
} as const

/** `/sites/:siteId` and `/sites/:siteId/:step`: loads the site once and renders the current step. */
export function SiteFlowPage() {
  const { siteId = '', step } = useParams()
  const { data: snapshot, error, refetch, isFetching } = useSnapshot(siteId)
  useRunEvents(siteId)
  const content = useRef<HTMLDivElement>(null)
  const previousStep = useRef<string | null>(null)
  const path = snapshot && isStepId(step) ? stepPath(siteId, step) : null

  useLayoutEffect(() => {
    if (!path) return
    if (previousStep.current && previousStep.current !== path) {
      content.current?.querySelector('h1')?.focus()
    }
    previousStep.current = path
  }, [path])

  if (!snapshot) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-16 text-sm text-muted-foreground">
        {error ? (
          <div className="space-y-3">
            <p className="text-foreground">This site could not be loaded.</p>
            <p>{String((error as Error).message ?? error)}</p>
            <Button onClick={() => refetch()} disabled={isFetching}>
              Try again
            </Button>
          </div>
        ) : (
          'Loading site…'
        )}
      </div>
    )
  }

  if (!isStepId(step)) return <Navigate to={stepPath(snapshot.site.id, defaultStep(snapshot))} replace />
  const Step = STEP_COMPONENTS[step]
  return <div ref={content} className="contents"><Step snapshot={snapshot} /></div>
}
