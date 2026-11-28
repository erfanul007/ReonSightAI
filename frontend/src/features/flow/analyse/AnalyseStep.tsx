import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { SiteSnapshot } from '@/api/types'
import { Button } from '@/components/Button'
import { FlowLayout } from '../FlowLayout'
import { FooterLink } from '../FooterLink'
import { openFindings, stepPath } from '../steps'
import { HousePanel, canDrawHouse } from './HousePanel'
import { Stages } from './Stages'
import { plainRunError, summarise } from './summary'
import { plainMessage, useStartAnalysis } from './useStartAnalysis'

/** Step 2: watch the real run, then see what it found. Everything shown comes from the snapshot. */
export function AnalyseStep({ snapshot }: { snapshot: SiteSnapshot }) {
  const siteId = snapshot.site.id
  const navigate = useNavigate()
  const start = useStartAnalysis(siteId)
  const [house, setHouse] = useState(canDrawHouse)
  const { run } = snapshot
  const hasEvidence = snapshot.evidence.length > 0
  const housePanel = <HousePanel snapshot={snapshot} showSchematic={house} onFail={() => setHouse(false)} />

  const go = (step: Parameters<typeof stepPath>[1]) => () => navigate(stepPath(siteId, step))
  const begin = () => start.mutate()
  const back = <FooterLink to={stepPath(siteId, 'collect')}>← Back to collect</FooterLink>
  const startError = start.isError && (
    <p role="alert" className="mt-6 text-sm text-warning">
      The analysis could not start. {plainMessage(start.error)}
    </p>
  )

  const withHouse = (left: ReactNode) =>
    house ? (
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>{left}</div>
        {housePanel}
      </div>
    ) : (
      <div className="max-w-3xl space-y-5">{left}{housePanel}</div>
    )

  if (run.status === 'running') {
    return (
      <FlowLayout
        snapshot={snapshot}
        step="analyse"
        title="Reading the evidence"
        lead="The copilot is going through everything you added. You can stay on this page."
        wide
        back={back}
        primary={
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">Available when the analysis finishes.</span>
            <Button variant="primary" size="lg" disabled>
              Review findings →
            </Button>
          </div>
        }
      >
        {withHouse(<Stages run={run} evidence={snapshot.evidence} />)}
      </FlowLayout>
    )
  }

  if (run.status === 'completed' || run.status === 'partial') {
    const open = openFindings(snapshot).length
    return (
      <FlowLayout
        snapshot={snapshot}
        step="analyse"
        title="Reading the evidence"
        lead={summarise(snapshot)}
        wide
        back={back}
        primary={
          open > 0 ? (
            <Button variant="primary" size="lg" onClick={go('review')}>
              Review findings →
            </Button>
          ) : (
            <Button variant="primary" size="lg" onClick={go('checklist')}>
              Go to checklist →
            </Button>
          )
        }
      >
        {run.status === 'partial' && (
          <p className="mb-6 text-sm text-muted-foreground">
            Some sources could not be read, so this picture may be incomplete.
          </p>
        )}
        {housePanel}
      </FlowLayout>
    )
  }

  if (run.status === 'failed') {
    const reason = plainRunError(run.error)
    return (
      <FlowLayout
        snapshot={snapshot}
        step="analyse"
        title="Reading the evidence"
        lead="The analysis stopped before it finished."
        back={back}
        primary={
          <Button variant="primary" size="lg" onClick={begin} disabled={start.isPending}>
            {start.isPending ? 'Starting…' : 'Try again'}
          </Button>
        }
      >
        <p role="alert" className="text-[15px] text-foreground">
          {reason ?? 'Something went wrong while reading the evidence.'} Nothing you added was lost.
        </p>
        {startError}
      </FlowLayout>
    )
  }

  // idle (never run) or stale (evidence changed since the last run)
  const stale = run.status === 'stale'
  return (
    <FlowLayout
      snapshot={snapshot}
      step="analyse"
      title="Reading the evidence"
      lead={
        !hasEvidence
          ? 'There is nothing to read yet.'
          : stale
            ? 'The evidence changed since the last analysis. Run it again to include the new items.'
            : 'The copilot will read every photo, clip and note you added and list what it found.'
      }
      back={back}
      primary={
        hasEvidence ? (
          <Button variant="primary" size="lg" onClick={begin} disabled={start.isPending}>
            {start.isPending ? 'Starting…' : 'Start analysis'}
          </Button>
        ) : (
          <Button variant="primary" size="lg" onClick={go('collect')}>
            Add evidence
          </Button>
        )
      }
    >
      {startError}
    </FlowLayout>
  )
}
