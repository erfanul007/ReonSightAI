import { Component, Suspense, lazy, useState, type ReactNode } from 'react'
import { Box, List, RotateCcw } from 'lucide-react'
import type { Entity, SiteSnapshot } from '@/api/types'
import { SeverityBadge } from '@/components/SeverityBadge'
import { useWorkspaceState } from '@/lib/selection'
import { cn } from '@/lib/utils'
import { PropertyListView } from './PropertyListView'
import { ENTITY_META, detectWebGLSupport, getEntityOpenFindings } from './propertyMeta'

const HouseScene3D = lazy(() => import('./HouseScene3D'))

interface ErrorBoundaryState {
  hasError: boolean
}

class SceneErrorBoundary extends Component<{ children: ReactNode; onError: () => void }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch() {
    this.props.onError()
  }

  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}

function UnplacedPanel({
  unplaced,
  snapshot,
  selectedEntityId,
  onSelectEntity,
}: {
  unplaced: Entity[]
  snapshot: SiteSnapshot
  selectedEntityId: string | null
  onSelectEntity: (id: string) => void
}) {
  return (
    <aside
      aria-label="Unplaced components"
      className="flex flex-col rounded-2xl border border-border bg-surface p-3.5 lg:w-72 lg:shrink-0"
    >
      <div className="flex items-center justify-between border-b border-border pb-2.5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Unplaced</h3>
          <p className="text-xs text-muted-foreground">Location not yet confirmed on site</p>
        </div>
        <span className="rounded-full bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground tabular">
          {unplaced.length}
        </span>
      </div>

      {unplaced.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">
          {snapshot.entities.length === 0
            ? 'No components found yet. Run analysis after adding evidence.'
            : 'All discovered components have a location on the house.'}
        </p>
      ) : (
        <ul className="mt-2.5 space-y-2 overflow-y-auto">
          {unplaced.map((entity) => {
            const { Icon } = ENTITY_META[entity.type]
            const { openFindings } = getEntityOpenFindings(entity, snapshot.findings)
            const selected = selectedEntityId === entity.id
            return (
              <li key={entity.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectEntity(entity.id)}
                  className={cn(
                    'flex w-full flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-colors',
                    selected
                      ? 'border-primary bg-primary/5 ring-1 ring-primary/25'
                      : 'border-border bg-background/50 hover:border-slate-300',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                      {entity.label}
                    </span>
                    {!entity.existing && (
                      <span className="shrink-0 rounded-full border border-dashed border-primary/50 bg-primary/5 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        Candidate
                      </span>
                    )}
                  </div>
                  {openFindings.length > 0 && (
                    <div className="space-y-1 pl-6">
                      {openFindings.map((f) => (
                        <div key={f.id} className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                          <SeverityBadge severity={f.severity} className="shrink-0" />
                          <span className="min-w-0 flex-1 leading-snug">{f.title}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}

export function PropertyExplorer({ snapshot }: { snapshot: SiteSnapshot }) {
  const { mode, setMode, selection, select } = useWorkspaceState()
  const [webglSupported] = useState<boolean>(() => detectWebGLSupport())
  const [sceneFailed, setSceneFailed] = useState(false)
  const [resetSignal, setResetSignal] = useState(0)

  const selectedEntityId = selection?.kind === 'entity' ? selection.id : null
  const unplaced = snapshot.entities.filter((e) => e.zone === 'unplaced')
  const show3D = mode === '3d' && webglSupported && !sceneFailed

  const fallbackNote =
    mode === '3d' && (!webglSupported || sceneFailed)
      ? '3D view is unavailable in this browser — showing the component list instead.'
      : null

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold text-foreground">Property</h2>
          <span className="text-xs text-muted-foreground tabular">
            {snapshot.entities.length} {snapshot.entities.length === 1 ? 'component' : 'components'}
            {unplaced.length > 0 ? ` · ${unplaced.length} unplaced` : ''}
          </span>
        </div>

        <div
          role="group"
          aria-label="Property view mode"
          className="inline-flex rounded-lg border border-border bg-surface p-0.5"
        >
          <button
            type="button"
            aria-pressed={mode === '3d'}
            onClick={() => setMode('3d')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              mode === '3d' ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Box className="size-3.5" aria-hidden />
            3D house
          </button>
          <button
            type="button"
            aria-pressed={mode === 'list'}
            onClick={() => setMode('list')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
              mode === 'list' ? 'bg-primary text-white' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <List className="size-3.5" aria-hidden />
            List
          </button>
        </div>
      </div>

      {show3D ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
          <div className="relative min-h-[380px] flex-1 overflow-hidden rounded-[18px] border border-canvas-muted bg-canvas">
            <SceneErrorBoundary onError={() => setSceneFailed(true)}>
              <Suspense
                fallback={
                  <div className="flex size-full items-center justify-center text-xs text-slate-300">
                    Loading schematic 3D house…
                  </div>
                }
              >
                <HouseScene3D
                  entities={snapshot.entities}
                  findings={snapshot.findings}
                  evidence={snapshot.evidence}
                  run={snapshot.run}
                  selectedEntityId={selectedEntityId}
                  resetSignal={resetSignal}
                  onSelectEntity={(id) => select({ kind: 'entity', id })}
                />
              </Suspense>
            </SceneErrorBoundary>

            {/* Always visible schematic disclaimer + live processing status */}
            <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-slate-700/80 bg-canvas/85 px-2.5 py-1 text-[11px] font-medium text-slate-200 backdrop-blur-xs">
                Schematic · not to scale
              </span>
              {snapshot.run.status === 'running' && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-discovery/40 bg-canvas/90 px-2.5 py-1 text-[11px] font-medium text-discovery tabular">
                  <span className="size-1.5 rounded-full bg-discovery" aria-hidden />
                  Analysing {snapshot.run.processedSources}/{snapshot.run.totalSources}
                </span>
              )}
            </div>

            <div className="absolute top-3 right-3">
              <button
                type="button"
                onClick={() => setResetSignal((n) => n + 1)}
                title="Reset camera view"
                aria-label="Reset camera view"
                className="inline-flex items-center gap-1 rounded-full border border-slate-700/80 bg-canvas/85 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800/90"
              >
                <RotateCcw className="size-3" aria-hidden />
                Reset view
              </button>
            </div>

            {snapshot.entities.length === 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center px-4">
                <div className="rounded-xl border border-slate-700/80 bg-canvas/90 px-4 py-2.5 text-center backdrop-blur-xs">
                  <p className="text-xs font-medium text-slate-100">Add site evidence</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Upload photos, video, or transcripts to place property components.
                  </p>
                </div>
              </div>
            )}
          </div>

          <UnplacedPanel
            unplaced={unplaced}
            snapshot={snapshot}
            selectedEntityId={selectedEntityId}
            onSelectEntity={(id) => select({ kind: 'entity', id })}
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PropertyListView
            entities={snapshot.entities}
            findings={snapshot.findings}
            evidence={snapshot.evidence}
            selectedEntityId={selectedEntityId}
            fallbackNote={fallbackNote}
            onSelectEntity={(id) => select({ kind: 'entity', id })}
            onSelectEvidence={(id) => select({ kind: 'evidence', id })}
          />
        </div>
      )}
    </div>
  )
}
