import { useState } from 'react'
import { useNavigate } from 'react-router'
import type { SiteSnapshot } from '@/api/types'
import { Button } from '@/components/Button'
import { FlowLayout } from '../FlowLayout'
import { FooterLink } from '../FooterLink'
import { openFindings, stepPath } from '../steps'
import { plainMessage, useStartAnalysis } from '../analyse/useStartAnalysis'
import { Dropzone } from './Dropzone'
import { EvidenceList, visibleEvidence } from './EvidenceList'
import { TextEvidenceForm } from './TextEvidenceForm'
import { useUploads } from './useUploads'

/** Step 1: put in what was seen on site, then hand it to the copilot. */
export function CollectStep({ snapshot }: { snapshot: SiteSnapshot }) {
  const siteId = snapshot.site.id
  const navigate = useNavigate()
  const uploads = useUploads(siteId)
  const start = useStartAnalysis(siteId)
  const [textOpen, setTextOpen] = useState(false)

  const evidence = visibleEvidence(snapshot.evidence)
  const status = snapshot.run.status
  const analysed = status === 'completed' || status === 'partial'
  const nothingNew = analysed && !evidence.some((item) => item.processing === 'uploaded')

  const analyse = () =>
    start.mutate(undefined, { onSuccess: () => navigate(stepPath(siteId, 'analyse')) })

  let primary
  if (status === 'running') {
    primary = (
      <Button variant="primary" size="lg" onClick={() => navigate(stepPath(siteId, 'analyse'))}>
        See progress →
      </Button>
    )
  } else if (evidence.length === 0 || uploads.busy) {
    primary = (
      <div className="flex items-center gap-4">
        <span className="text-sm text-muted-foreground">
          {uploads.busy ? 'Waiting for uploads to finish.' : 'Add a photo, clip, transcript or note to continue.'}
        </span>
        <Button variant="primary" size="lg" disabled>
          Analyse visit →
        </Button>
      </div>
    )
  } else if (nothingNew) {
    const next = openFindings(snapshot).length > 0 ? 'review' : 'checklist'
    primary = (
      <div className="flex items-center gap-5">
        <Button variant="link" className="text-muted-foreground" onClick={analyse} disabled={start.isPending}>
          Analyse again
        </Button>
        <Button variant="primary" size="lg" onClick={() => navigate(stepPath(siteId, next))}>
          Continue →
        </Button>
      </div>
    )
  } else {
    primary = (
      <Button variant="primary" size="lg" onClick={analyse} disabled={start.isPending}>
        {start.isPending ? 'Starting…' : 'Analyse visit →'}
      </Button>
    )
  }

  return (
    <FlowLayout
      snapshot={snapshot}
      step="collect"
      title="What did you see on site?"
      lead="Add the photos and clips from the visit. The copilot reads them together in the next step."
      back={<FooterLink to="/">← All sites</FooterLink>}
      primary={primary}
    >
      <Dropzone onFiles={(files) => uploads.add(files)} />

      <div className="mt-4">
        {!textOpen && (
          <Button variant="link" onClick={() => setTextOpen(true)}>
            Add a transcript or note instead
          </Button>
        )}
        {textOpen && (
          <TextEvidenceForm
            onCancel={() => setTextOpen(false)}
            onSubmit={(input) => {
              uploads.add([input])
              setTextOpen(false)
            }}
          />
        )}
      </div>

      <EvidenceList evidence={snapshot.evidence} pending={uploads.items} onRetry={uploads.retry} onSkip={uploads.skip} />

      {start.isError && (
        <p role="alert" className="mt-6 text-sm text-warning">
          The analysis could not start. {plainMessage(start.error)}
        </p>
      )}
    </FlowLayout>
  )
}
