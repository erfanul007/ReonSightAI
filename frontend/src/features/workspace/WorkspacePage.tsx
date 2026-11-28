import { InstallerProfile } from '@/features/auth/InstallerProfile'
import { useCallback, useRef, useState, type ComponentType } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  Loader2,
  PanelRightOpen,
  Play,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react'
import { api } from '@/api'
import { keys, useRunEvents, useSnapshot } from '@/api/hooks'
import type { AreaId, RunEvent, SiteSnapshot } from '@/api/types'
import { ChecklistView } from '@/features/checklist/ChecklistView'
import { EvidenceTray } from '@/features/evidence/EvidenceTray'
import { HandoverView } from '@/features/handover/HandoverView'
import { Inspector } from '@/features/inspector/Inspector'
import { PropertyExplorer } from '@/features/property/PropertyExplorer'
import { ReviewQueue } from '@/features/review/ReviewQueue'
import { useWorkspaceState, type View } from '@/lib/selection'
import { cn } from '@/lib/utils'
import { AREAS, formatRunStage } from './areaMeta'

// Mock mode replays recorded events: never call it "Live" (http mode is the real backend).
const IS_MOCK = import.meta.env.VITE_API_MODE !== 'http'

const CENTER_VIEWS: Record<View, ComponentType<{ snapshot: SiteSnapshot }>> = {
  property: PropertyExplorer,
  checklist: ChecklistView,
  review: ReviewQueue,
  handover: HandoverView,
}

const VIEWS: { id: View; label: string }[] = [
  { id: 'property', label: 'Property' },
  { id: 'checklist', label: 'Checklist' },
  { id: 'review', label: 'Review' },
  { id: 'handover', label: 'Handover' },
]

function summarizeEvent(event: RunEvent): string | null {
  switch (event.kind) {
    case 'analysis.started':
      return 'Analysis started.'
    case 'evidence.processed':
      return event.payload.evidenceId ? `Processed ${event.payload.evidenceId}.` : 'Evidence processed.'
    case 'finding.proposed':
      return 'New finding raised for review.'
    case 'answer.published':
      return 'Checklist answers updated.'
    case 'clarification.required':
      return 'Clarification question added.'
    case 'analysis.completed':
      return 'Analysis finished.'
    case 'analysis.failed':
      return event.payload.message ? `Analysis failed: ${event.payload.message}` : 'Analysis failed.'
    default:
      return null
  }
}

export function WorkspacePage() {
  const { siteId = '' } = useParams()
  const qc = useQueryClient()
  const { data: snapshot, error, refetch, isRefetching } = useSnapshot(siteId)
  const { view, area, selection, setView, setArea } = useWorkspaceState()

  const [addEvidenceOpen, setAddEvidenceOpen] = useState(false)
  const [runActionError, setRunActionError] = useState<string | null>(null)
  const [startingRun, setStartingRun] = useState(false)
  const selectionKey = selection
    ? `${selection.kind}:${selection.id}:${selection.kind === 'evidence' ? `${selection.t ?? ''}:${selection.seg ?? ''}` : ''}`
    : null
  const [trackedSelectionKey, setTrackedSelectionKey] = useState<string | null>(selectionKey)
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(Boolean(selectionKey))
  if (selectionKey !== trackedSelectionKey) {
    setTrackedSelectionKey(selectionKey)
    setMobileInspectorOpen(Boolean(selectionKey))
  }
  const [liveAnnouncement, setLiveAnnouncement] = useState('')
  const lastCursorRef = useRef(-1)

  const handleRunEvent = useCallback((event: RunEvent) => {
    if (event.cursor <= lastCursorRef.current) return
    lastCursorRef.current = event.cursor
    const summary = summarizeEvent(event)
    if (summary) setLiveAnnouncement(summary)
  }, [])

  useRunEvents(siteId, handleRunEvent)

  const handleStartRun = async () => {
    setRunActionError(null)
    try {
      setStartingRun(true)
      await api.startRun(siteId)
      await qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
    } catch (err) {
      setRunActionError(err instanceof Error ? err.message : String(err))
    } finally {
      setStartingRun(false)
    }
  }

  // Full-page error only when there is nothing to show; with a cached snapshot the workspace stays mounted.
  if (error && !snapshot) {
    return (
      <div className="flex min-h-full items-center justify-center bg-background p-6">
        <div className="max-w-md rounded-[var(--radius-card)] border border-danger/30 bg-surface p-5 text-sm">
          <div className="flex items-center gap-2 font-semibold text-danger">
            <AlertCircle className="size-4" aria-hidden />
            <span>Could not load site</span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-input)] bg-primary px-3 py-1.5 text-xs font-medium text-white"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Retry
            </button>
            <Link to="/" className="text-xs font-medium text-muted-foreground hover:text-foreground">
              Back to sites
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (!snapshot) {
    return (
      <div className="flex min-h-full items-center justify-center bg-background p-6 text-sm text-muted-foreground">
        Loading site…
      </div>
    )
  }

  // The URL is user-editable: an unknown view falls back to Property instead of crashing.
  const Center = Object.hasOwn(CENTER_VIEWS, view) ? CENTER_VIEWS[view] : PropertyExplorer

  const openFindings = snapshot.findings.filter((f) => f.state === 'open')
  const openCountByArea = openFindings.reduce<Record<string, number>>((acc, f) => {
    acc[f.area] = (acc[f.area] ?? 0) + 1
    return acc
  }, {})

  const openActionsCount = openFindings.length
  const isRunning = snapshot.run.status === 'running' || startingRun
  const readinessText = snapshot.readiness.ready ? 'Ready for review' : 'Not ready for planning'

  const statusLineParts = [
    `${snapshot.readiness.answered} of ${snapshot.readiness.applicable} applicable items answered`,
    `${openActionsCount} ${openActionsCount === 1 ? 'action' : 'actions'} open`,
  ]
  if (snapshot.run.status === 'running') {
    const progress =
      snapshot.run.totalSources > 0 ? ` ${snapshot.run.processedSources}/${snapshot.run.totalSources} sources` : ''
    statusLineParts.push(`Analysing · ${formatRunStage(snapshot.run.stage)}${progress}`)
  }

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-background text-foreground">
      {/* Top bar + status line */}
      <header className="border-b border-border bg-surface">
        <div className="flex flex-wrap items-center gap-3 px-4 py-2">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
            <Link to="/" className="font-semibold text-foreground hover:text-primary">
              ReonSight
            </Link>
            <span className="text-border" aria-hidden>
              /
            </span>
            <Link to="/" className="text-muted-foreground hover:text-foreground">
              Sites
            </Link>
            <span className="text-border" aria-hidden>
              /
            </span>
            <span className="truncate font-medium text-foreground">{snapshot.site.name}</span>
          </nav>

          <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {snapshot.site.visitLabel}
          </span>

          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
            title={IS_MOCK ? 'Recorded demo events, not a live connection' : 'Live site updates active'}
          >
            <span
              className={cn(
                'size-1.5 rounded-full',
                isRunning ? 'animate-pulse bg-discovery' : 'bg-supported',
              )}
              aria-hidden
            />
            {`${IS_MOCK ? 'Demo replay' : 'Live'}${isRunning ? ' · analysing' : ''}`}
          </span>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <InstallerProfile />
            <nav aria-label="Workspace views" className="flex items-center gap-1 rounded-[var(--radius-input)] bg-background p-0.5">
              {VIEWS.map((v) => {
                const isActive = view === v.id
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setView(v.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150',
                      isActive
                        ? 'bg-surface text-foreground shadow-xs ring-1 ring-border'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span>{v.label}</span>
                    {v.id === 'review' && openActionsCount > 0 && (
                      <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-warning/15 px-1.5 py-0.2 text-[10px] font-semibold text-warning tabular">
                        {openActionsCount}
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>

            <button
              type="button"
              onClick={() => setAddEvidenceOpen(true)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-input)] border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-background"
            >
              <Plus className="size-3.5" aria-hidden />
              Add evidence
            </button>

            <button
              type="button"
              onClick={() => void handleStartRun()}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-input)] bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60"
            >
              {isRunning ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
              {isRunning ? 'Analysing…' : 'Run analysis'}
            </button>

            <button
              type="button"
              onClick={() => setMobileInspectorOpen(true)}
              aria-label="Open inspector"
              className="inline-flex items-center gap-1 rounded-[var(--radius-input)] border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-background lg:hidden"
            >
              <PanelRightOpen className="size-3.5" aria-hidden />
              Inspector
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-background/50 px-4 py-1.5 text-xs">
          <p className="text-muted-foreground tabular">{statusLineParts.join(' · ')}</p>

          <div className="flex items-center gap-2">
            {error && (
              <span role="alert" className="inline-flex items-center gap-1.5 font-medium text-danger">
                <AlertCircle className="size-3.5" aria-hidden />
                Couldn&rsquo;t refresh
                <span aria-hidden>·</span>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  disabled={isRefetching}
                  className="underline underline-offset-2 hover:no-underline disabled:opacity-60"
                >
                  Retry
                </button>
              </span>
            )}
            {snapshot.run.status === 'stale' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">
                New evidence not yet analysed
              </span>
            )}
            <span
              className={cn(
                'inline-flex items-center gap-1 font-medium',
                snapshot.readiness.ready ? 'text-supported' : 'text-warning',
              )}
            >
              {snapshot.readiness.ready ? (
                <CheckCircle2 className="size-3.5" aria-hidden />
              ) : (
                <CircleDashed className="size-3.5" aria-hidden />
              )}
              {readinessText}
            </span>
          </div>
        </div>

        {(runActionError || snapshot.run.status === 'failed') && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 border-t border-danger/25 bg-danger/5 px-4 py-1.5 text-xs text-danger"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="size-3.5 shrink-0" aria-hidden />
              <span>{runActionError ?? snapshot.run.error ?? 'Analysis could not complete.'}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleStartRun()}
                disabled={isRunning}
                className="inline-flex items-center gap-1 rounded border border-danger/30 bg-surface px-2 py-0.5 text-[11px] font-medium text-danger hover:bg-danger/10"
              >
                <RefreshCw className="size-3" aria-hidden />
                Retry
              </button>
              {runActionError && (
                <button
                  type="button"
                  onClick={() => setRunActionError(null)}
                  aria-label="Dismiss error"
                  className="text-danger/80 hover:text-danger"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="sr-only" aria-live="polite">
          {liveAnnouncement}
        </div>
      </header>

      {/* Main 3-zone workspace */}
      <div className="relative flex min-h-0 flex-col lg:grid lg:grid-cols-[208px_minmax(0,1fr)_340px]">
        {/* Area navigation: compact strip on tablet, 208px column on desktop */}
        <aside
          aria-label="Site areas"
          className="flex items-center gap-1 overflow-x-auto border-b border-border bg-surface px-3 py-2 lg:flex-col lg:items-stretch lg:overflow-y-auto lg:border-r lg:border-b-0 lg:px-2.5 lg:py-3"
        >
          <p className="hidden px-2 pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase lg:block">
            Site areas
          </p>
          {AREAS.map(({ id, label, Icon }) => {
            const count = id === 'overview' ? openActionsCount : (openCountByArea[id] ?? 0)
            const isActive = area === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setArea(id as AreaId)}
                aria-current={isActive ? 'location' : undefined}
                className={cn(
                  'inline-flex shrink-0 items-center justify-between gap-2 rounded-[var(--radius-input)] px-2.5 py-1.5 text-xs font-medium transition-colors duration-150',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-background hover:text-foreground',
                )}
              >
                <span className="flex items-center gap-2">
                  <Icon className="size-3.5 shrink-0" aria-hidden />
                  <span>{label}</span>
                </span>
                {count > 0 && (
                  <span
                    className={cn(
                      'inline-flex min-w-4 items-center justify-center rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular',
                      isActive ? 'bg-primary/15 text-primary' : 'bg-warning/15 text-warning',
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </aside>

        {/* Center view */}
        <main className="min-h-0 min-w-0 flex-1 overflow-auto">
          <Center snapshot={snapshot} />
        </main>

        {/* Desktop right inspector */}
        <aside
          aria-label="Evidence inspector"
          className="hidden min-h-0 overflow-hidden border-l border-border bg-surface lg:block"
        >
          <Inspector snapshot={snapshot} />
        </aside>

        {/* Tablet/mobile inspector sheet */}
        {mobileInspectorOpen && (
          <div className="fixed inset-0 z-40 flex justify-end bg-canvas/40 lg:hidden" onClick={() => setMobileInspectorOpen(false)}>
            <aside
              aria-label="Evidence inspector sheet"
              onClick={(e) => e.stopPropagation()}
              className="h-full w-full max-w-[360px] border-l border-border bg-surface shadow-xl"
            >
              <Inspector snapshot={snapshot} onClose={() => setMobileInspectorOpen(false)} />
            </aside>
          </div>
        )}
      </div>

      {/* Bottom evidence tray */}
      <EvidenceTray snapshot={snapshot} addOpen={addEvidenceOpen} onAddOpenChange={setAddEvidenceOpen} />
    </div>
  )
}
