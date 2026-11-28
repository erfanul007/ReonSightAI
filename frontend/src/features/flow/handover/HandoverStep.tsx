import { useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { api } from '@/api'
import type { SiteSnapshot } from '@/api/types'
import { Button } from '@/components/Button'
import { cn } from '@/lib/utils'
import { buildItemLookup, cleanTemplateText } from '@/features/checklist/checklistHelpers'
import { FlowLayout } from '../FlowLayout'
import { stepPath } from '../steps'

const linkClass = 'text-primary underline-offset-4 hover:underline'

export function HandoverStep({ snapshot }: { snapshot: SiteSnapshot }) {
  return <SiteHandover key={snapshot.site.id} snapshot={snapshot} />
}

function SiteHandover({ snapshot }: { snapshot: SiteSnapshot }) {
  const { site, readiness, revision } = snapshot
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  const itemsById = buildItemLookup(snapshot.checklist)
  const findingsById = new Map(snapshot.findings.map((finding) => [finding.id, finding]))
  const parts = [
    readiness.blockers.length > 0
      && `${readiness.blockers.length} ${readiness.blockers.length === 1 ? 'finding' : 'findings'}`,
    readiness.missingRequired.length > 0
      && `${readiness.missingRequired.length} checklist ${readiness.missingRequired.length === 1 ? 'item' : 'items'}`,
  ].filter(Boolean)
  const blockerCount = readiness.blockers.length + readiness.missingRequired.length
  const hasBlockers = blockerCount > 0
  const ready = readiness.ready && !hasBlockers
  const status = ready
    ? 'Ready for planning.'
    : hasBlockers
      ? `Not ready: ${parts.join(' and ')} ${blockerCount === 1 ? 'blocks' : 'block'} planning.`
      : 'Not ready for planning yet.'

  const download = async () => {
    if (exporting) return
    setExporting(true)
    setExportError(false)
    try {
      const blob = await api.exportHandover(site.id)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${site.id}-rev-${revision}-handover${ready ? '' : '-draft'}.json`
      document.body.appendChild(link)
      try {
        link.click()
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch {
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <FlowLayout
      snapshot={snapshot}
      step="handover"
      title="Hand over for planning"
      lead={status}
      back={<Link className={`text-sm ${linkClass}`} to={stepPath(site.id, 'checklist')}>Back to checklist</Link>}
      primary={
        <Button variant="primary" disabled={exporting} onClick={() => void download()}>
          {exporting ? 'Exporting…' : ready ? 'Export' : 'Export draft'}
        </Button>
      }
    >
      {hasBlockers && (
        <ul aria-label="Planning blockers" className="divide-y divide-border border-y border-border">
          {readiness.blockers.map((id) => {
            const finding = findingsById.get(id)
            return (
              <li key={`finding-${id}`} className="flex items-start gap-3 py-3">
                <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
                <div className="min-w-0">
                  <Link className={`text-sm font-medium ${linkClass}`} to={`${stepPath(site.id, 'review')}?f=${encodeURIComponent(id)}`}>
                    {finding?.title ?? 'Review blocking finding'}
                  </Link>
                  {finding?.nextStep && <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{finding.nextStep}</p>}
                </div>
              </li>
            )
          })}
          {readiness.missingRequired.map((id) => {
            const entry = itemsById.get(id)
            return (
              <li key={`item-${id}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-3">
                <CircleAlert aria-hidden className="size-4 shrink-0 self-center text-danger" />
                <Link className={`text-sm font-medium ${linkClass}`} to={stepPath(site.id, 'checklist')}>
                  {cleanTemplateText(entry?.item.title ?? 'Check required answer')}
                </Link>
                {entry && <span className="text-xs text-muted-foreground">{entry.segmentName}</span>}
              </li>
            )
          })}
        </ul>
      )}
      {exportError && (
        <div role="alert" className="mt-4 flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground">
          <p>Couldn’t export the handover.</p>
          <Button variant="link" disabled={exporting} onClick={() => void download()}>Retry</Button>
        </div>
      )}
      <p className={cn('text-sm text-muted-foreground', (hasBlockers || exportError) && 'mt-4')}>
        Approval needs the backend · coming soon
      </p>
    </FlowLayout>
  )
}
