import { useId, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { api } from '@/api'
import type { SiteSnapshot } from '@/api/types'
import { Button } from '@/components/Button'
import { cn } from '@/lib/utils'
import { buildItemLookup, cleanTemplateText } from '../checklist/checklistHelpers'
import { FlowLayout } from '../FlowLayout'
import { FooterLink } from '../FooterLink'
import { stepPath } from '../steps'

const linkClass = 'text-primary underline-offset-4 hover:underline'

export function HandoverStep({ snapshot }: { snapshot: SiteSnapshot }) {
  return <SiteHandover key={snapshot.site.id} snapshot={snapshot} />
}

function SiteHandover({ snapshot }: { snapshot: SiteSnapshot }) {
  const { site, readiness } = snapshot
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
      const payload = JSON.parse(await blob.text()) as { draft?: boolean; revision?: number; manifest?: { revision: number } }
      const revision = payload.revision ?? payload.manifest?.revision
      if (typeof revision !== 'number') throw new Error('The export did not include a revision.')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `${site.id}-rev-${revision}-handover${payload.draft ? '-draft' : ''}.json`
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
      back={<FooterLink to={stepPath(site.id, 'checklist')}>← Back to checklist</FooterLink>}
      primary={
        <Button variant="primary" disabled={exporting} onClick={() => void download()}>
          {exporting ? 'Exporting…' : ready ? 'Export' : 'Export draft'}
        </Button>
      }
    >
      {hasBlockers && (
        <ul aria-label="Planning blockers" className="divide-y divide-border border-y border-border">
          {readiness.blockers.length > 0 && (
            <BlockerLine
              summary={`${readiness.blockers.length} ${readiness.blockers.length === 1 ? 'finding' : 'findings'} still block${readiness.blockers.length === 1 ? 's' : ''} planning`}
              action="Go to review"
              to={stepPath(site.id, 'review')}
            >
              {readiness.blockers.map((id) => (
                <li key={id}>
                  <Link className={linkClass} to={`${stepPath(site.id, 'review')}?f=${encodeURIComponent(id)}`}>
                    {findingsById.get(id)?.title ?? 'Blocking finding'}
                  </Link>
                </li>
              ))}
            </BlockerLine>
          )}
          {readiness.missingRequired.length > 0 && (
            <BlockerLine
              summary={`${readiness.missingRequired.length} required checklist ${readiness.missingRequired.length === 1 ? 'item is' : 'items are'} missing`}
              action="Go to checklist"
              to={stepPath(site.id, 'checklist')}
            >
              {readiness.missingRequired.map((id) => (
                <li key={id}>
                  <Link className={linkClass} to={stepPath(site.id, 'checklist')}>
                    {cleanTemplateText(itemsById.get(id)?.item.title ?? 'Required answer')}
                  </Link>
                </li>
              ))}
            </BlockerLine>
          )}
        </ul>
      )}
      {exportError && (
        <div role="alert" className="mt-4 flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground">
          <p>Couldn’t export the handover.</p>
          <Button variant="link" disabled={exporting} onClick={() => void download()}>Retry</Button>
        </div>
      )}
      <p className={cn('text-sm text-muted-foreground', (hasBlockers || exportError) && 'mt-4')}>
        Export uses an approval for this revision when available. Otherwise, it downloads a draft.
      </p>
    </FlowLayout>
  )
}

/** One plain line ("3 findings still block planning") with one link to where it is fixed; the list is one click away. */
function BlockerLine({ summary, action, to, children }: { summary: string; action: string; to: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex items-center gap-1.5 rounded-md text-left text-[15px] text-foreground"
        >
          <ChevronRight aria-hidden className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
          {summary}
        </button>
        <Link className={`shrink-0 text-sm ${linkClass}`} to={to}>
          {action}
        </Link>
      </div>
      {open && (
        <ul id={listId} className="mt-2 space-y-1.5 pl-[22px] text-sm">
          {children}
        </ul>
      )}
    </li>
  )
}
