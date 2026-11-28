import { useState } from 'react'
import { ChevronDown, ChevronUp, Loader2, Plus, TriangleAlert, User } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { EvidenceThumb } from '@/components/EvidenceThumb'
import type { AreaId, Evidence, SiteSnapshot } from '@/api/types'
import { AREAS, formatAreaLabel } from '@/features/workspace/areaMeta'
import { useWorkspaceState } from '@/lib/selection'
import { cn, formatTime } from '@/lib/utils'
import { AddEvidenceDialog } from './AddEvidenceDialog'

type GroupKey = AreaId | 'unassigned'

function groupEvidence(items: Evidence[]): { key: GroupKey; label: string; items: Evidence[] }[] {
  const byArea = new Map<GroupKey, Evidence[]>()
  for (const item of items) {
    const key: GroupKey = item.area ?? 'unassigned'
    const list = byArea.get(key) ?? []
    list.push(item)
    byArea.set(key, list)
  }

  const ordered: { key: GroupKey; label: string; items: Evidence[] }[] = []
  for (const area of AREAS) {
    const group = byArea.get(area.id)
    if (group && group.length > 0) {
      ordered.push({ key: area.id, label: area.label, items: group })
    }
  }
  const unassigned = byArea.get('unassigned')
  if (unassigned && unassigned.length > 0) {
    ordered.push({ key: 'unassigned', label: formatAreaLabel(null), items: unassigned })
  }
  return ordered
}

function ProcessingBadge({ processing }: { processing: Evidence['processing'] }) {
  if (processing === 'processed') return null
  if (processing === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-danger/10 px-1.5 py-0.5 text-[10px] font-medium text-danger">
        <TriangleAlert className="size-2.5" aria-hidden />
        Failed
      </span>
    )
  }
  if (processing === 'processing') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
        <Loader2 className="size-2.5 animate-spin" aria-hidden />
        Analysing
      </span>
    )
  }
  return (
    <span className="inline-flex items-center rounded bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      Uploaded
    </span>
  )
}

export function EvidenceTray({
  snapshot,
  addOpen,
  onAddOpenChange,
}: {
  snapshot: SiteSnapshot
  addOpen?: boolean
  onAddOpenChange?: (open: boolean) => void
}) {
  const { selection, select } = useWorkspaceState()
  const [expanded, setExpanded] = useState(true)
  const [localAddOpen, setLocalAddOpen] = useState(false)

  const dialogOpen = addOpen ?? localAddOpen
  const setDialogOpen = onAddOpenChange ?? setLocalAddOpen

  const groups = groupEvidence(snapshot.evidence)
  const processingCount = snapshot.evidence.filter(
    (e) => e.processing === 'uploaded' || e.processing === 'processing',
  ).length

  return (
    <>
      <section
        aria-label="Evidence tray"
        className="min-w-0 border-t border-border bg-surface"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase hover:text-foreground"
            >
              {expanded ? <ChevronDown className="size-3.5" aria-hidden /> : <ChevronUp className="size-3.5" aria-hidden />}
              <span>Evidence tray</span>
            </button>
            <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular">
              {snapshot.evidence.length} {snapshot.evidence.length === 1 ? 'item' : 'items'}
            </span>
            {processingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary tabular">
                <Loader2 className="size-3 animate-spin" aria-hidden />
                {processingCount} processing
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-input)] border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground hover:border-primary/40 hover:bg-background"
            >
              <Plus className="size-3.5" aria-hidden />
              Add
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="border-t border-border bg-background/50 px-4 py-2.5"
            >
              {groups.length === 0 ? (
                <div className="flex items-center justify-between py-2 text-xs text-muted-foreground">
                  <span>No site evidence uploaded yet.</span>
                  <button
                    type="button"
                    onClick={() => setDialogOpen(true)}
                    className="font-medium text-primary hover:underline"
                  >
                    + Add site evidence
                  </button>
                </div>
              ) : (
                <div className="flex items-stretch gap-4 overflow-x-auto pb-1">
                  {groups.map((group) => (
                    <div key={group.key} className="flex shrink-0 flex-col gap-1.5">
                      <span className="text-[11px] font-semibold text-muted-foreground">{group.label}</span>
                      <div className="flex items-stretch gap-2">
                        {group.items.map((ev) => {
                          const isSelected = selection?.kind === 'evidence' && selection.id === ev.id
                          return (
                            <div
                              key={ev.id}
                              onClick={() => select({ kind: 'evidence', id: ev.id })}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault()
                                  select({ kind: 'evidence', id: ev.id })
                                }
                              }}
                              className={cn(
                                'flex shrink-0 cursor-pointer flex-col gap-1.5 rounded-[var(--radius-input)] border bg-surface p-2 transition-colors duration-150',
                                isSelected
                                  ? 'border-primary ring-2 ring-primary/25'
                                  : 'border-border hover:border-primary/40',
                                ev.kind === 'video' ? 'w-52' : 'w-36',
                              )}
                            >
                              <div className="flex items-start gap-2">
                                <EvidenceThumb
                                  evidence={ev}
                                  size="sm"
                                  onClick={() => select({ kind: 'evidence', id: ev.id })}
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="line-clamp-2 text-xs font-medium text-foreground">{ev.label}</p>
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    <ProcessingBadge processing={ev.processing} />
                                    {ev.contributor === 'homeowner' && (
                                      <span className="inline-flex items-center gap-0.5 rounded bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                                        <User className="size-2.5" aria-hidden />
                                        From homeowner
                                      </span>
                                    )}
                                    {ev.kind === 'transcript' && ev.segments && (
                                      <span className="text-[10px] text-muted-foreground tabular">
                                        {ev.segments.length} segments
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {ev.kind === 'video' && ev.keyframes && ev.keyframes.length > 0 && (
                                <div
                                  className="flex items-center gap-1 overflow-x-auto pt-0.5"
                                  aria-label={`Keyframes for ${ev.label}`}
                                >
                                  {ev.keyframes.map((kf) => (
                                    <button
                                      key={`${kf.evidenceId}-${kf.tSeconds}`}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        select({ kind: 'evidence', id: ev.id, t: kf.tSeconds })
                                      }}
                                      title={`Open video at ${formatTime(kf.tSeconds)}`}
                                      className={cn(
                                        'group relative h-8 w-12 shrink-0 overflow-hidden rounded border transition-colors',
                                        isSelected && selection?.kind === 'evidence' && selection.t === kf.tSeconds
                                          ? 'border-primary ring-1 ring-primary'
                                          : 'border-border hover:border-primary',
                                      )}
                                    >
                                      <img
                                        src={kf.url}
                                        alt={`Keyframe at ${formatTime(kf.tSeconds)}`}
                                        className="size-full object-cover"
                                      />
                                      <span className="absolute right-0 bottom-0 left-0 bg-black/70 text-center text-[9px] font-medium text-white tabular">
                                        {formatTime(kf.tSeconds)}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <AddEvidenceDialog siteId={snapshot.site.id} open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </>
  )
}
