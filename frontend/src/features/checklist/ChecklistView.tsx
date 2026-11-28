import { useCallback, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { Finding, SiteSnapshot } from '@/api/types'
import { type ChecklistFilter, useWorkspaceState } from '@/lib/selection'
import { cn } from '@/lib/utils'
import { ChecklistItemRow } from './ChecklistItemRow'
import {
  AREA_LABELS,
  buildItemLookup,
  getItemVisibility,
  isAnswerableItem,
  isItemAnswered,
  matchesFilter,
  needsAttention,
  segmentArea,
} from './checklistHelpers'

const FILTERS: { id: ChecklistFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'attention', label: 'Needs attention' },
  { id: 'missing', label: 'Missing' },
  { id: 'conflict', label: 'Conflict' },
]

export function ChecklistView({ snapshot }: { snapshot: SiteSnapshot }) {
  const { area, setArea, filter, setFilter: setFilterParam, selection, select } = useWorkspaceState()
  const selectedItemId = selection?.kind === 'item' ? selection.id : null
  const scrollToSelected = useCallback((row: HTMLDivElement | null) => {
    if (selectedItemId) row?.scrollIntoView?.({ block: 'nearest' })
  }, [selectedItemId])
  // Rows the user just acted on stay visible under the active filter, so a correction is confirmed in place
  // instead of the row vanishing because it no longer "needs attention".
  const [pinnedIds, setPinnedIds] = useState<ReadonlySet<string>>(() => new Set())
  const setFilter = (next: ChecklistFilter) => {
    setFilterParam(next)
    setPinnedIds(new Set())
  }
  const pinItem = (itemId: string) => setPinnedIds((prev) => (prev.has(itemId) ? prev : new Set(prev).add(itemId)))
  // Never animate revision highlights on initial hydration (UI_UX §6).
  const [initialRevision] = useState(() => snapshot.revision)

  // Track user-toggled collapse state for blocks and segments; default expanded so all content is discoverable.
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<number, boolean>>({})
  const [collapsedSegments, setCollapsedSegments] = useState<Record<string, boolean>>({})

  const evidenceById = useMemo(
    () => new Map(snapshot.evidence.map((e) => [e.id, e])),
    [snapshot.evidence],
  )

  const openFindingsByItemId = useMemo(() => {
    const map = new Map<string, Finding[]>()
    for (const f of snapshot.findings) {
      if (f.state !== 'open') continue
      for (const itemId of f.itemIds) {
        const list = map.get(itemId) ?? []
        list.push(f)
        map.set(itemId, list)
      }
    }
    return map
  }, [snapshot.findings])

  const itemLookup = useMemo(() => buildItemLookup(snapshot.checklist), [snapshot.checklist])
  const filterCounts = { all: 0, attention: 0, missing: 0, conflict: 0 }
  const blocks = snapshot.checklist.blocks.map((block) => block.segments
    .map((segment, segmentIndex) => {
      const inArea = area === 'overview' || segmentArea(block.name, segment.name) === area
      const hasSelectedItem = segment.items.some((item) => item.id === selectedItemId)
      const rows = segment.items.map((item) => {
        const visibility = getItemVisibility(item, segment, block, snapshot.answers)
        const answer = snapshot.answers[item.id]
        if (inArea) {
          for (const { id } of FILTERS) {
            if (matchesFilter(item, answer, id, visibility.applicability)) filterCounts[id]++
          }
        }
        return { item, answer, ...visibility }
      })
      const visibleRows = rows.filter(({ item, answer, applicability }) =>
        item.id === selectedItemId ||
        (inArea && (pinnedIds.has(item.id) || matchesFilter(item, answer, filter, applicability))),
      )
      return { segment, segmentIndex, rows, visibleRows, inArea, hasSelectedItem }
    })
    .filter(({ inArea, visibleRows }) => (inArea && filter === 'all') || visibleRows.length > 0))

  const activeAreaLabel = AREA_LABELS[area]

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-foreground">
            {snapshot.checklist.name ?? 'Site visit checklist'}
          </h1>
          <p className="text-xs text-muted-foreground tabular">
            {snapshot.readiness.answered} of {snapshot.readiness.applicable} applicable items answered ·{' '}
            {snapshot.checklist.blocks.length} blocks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter checklist items">
          {FILTERS.map((f) => {
            const active = filter === f.id
            const count = filterCounts[f.id]
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary text-white'
                    : 'border-border bg-surface text-foreground hover:bg-background',
                )}
              >
                <span>{f.label}</span>
                <span
                  className={cn(
                    'tabular rounded-full px-1.5 py-0.2 text-[11px]',
                    active ? 'bg-white/20 text-white' : 'bg-background text-muted-foreground',
                  )}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {area !== 'overview' && (
        <div className="flex items-center justify-between rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs">
          <span className="font-medium text-foreground">
            Showing area: <span className="text-primary">{activeAreaLabel}</span>
          </span>
          <button
            type="button"
            onClick={() => setArea('overview')}
            className="font-medium text-primary hover:underline"
          >
            Show all areas
          </button>
        </div>
      )}

      <div className="space-y-4">
        {snapshot.checklist.blocks.map((block, blockIndex) => {
          const matchingSegments = blocks[blockIndex]
          if (matchingSegments.length === 0 && (area !== 'overview' || filter !== 'all')) return null

          const hasSelectedItem = matchingSegments.some((segment) => segment.hasSelectedItem)
          const isBlockOpen = hasSelectedItem || !collapsedBlocks[blockIndex]

          return (
            <section
              key={blockIndex}
              className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs"
            >
              <button
                type="button"
                aria-expanded={isBlockOpen}
                onClick={() => {
                  if (hasSelectedItem) select(null)
                  setCollapsedBlocks((prev) => ({ ...prev, [blockIndex]: isBlockOpen }))
                }}
                className="relative flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-background/60"
              >
                <span
                  className="absolute inset-y-0 left-0 w-1.5"
                  style={{ backgroundColor: block.backgroundColor }}
                  aria-hidden
                />
                <div className="flex items-center gap-2 pl-2">
                  {isBlockOpen ? (
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  ) : (
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                  <h2 className="text-sm font-semibold text-foreground">{block.name}</h2>
                </div>
                <span className="tabular text-xs text-muted-foreground">
                  {matchingSegments.length} {matchingSegments.length === 1 ? 'segment' : 'segments'}
                </span>
              </button>

              {isBlockOpen && (
                <div className="space-y-3 border-t border-border bg-background/40 p-3">
                  {matchingSegments.map(({ segment, segmentIndex, rows, visibleRows, hasSelectedItem }) => {
                    const segKey = `${blockIndex}-${segmentIndex}`
                    const isSegOpen = hasSelectedItem || !collapsedSegments[segKey]

                    let applicableCount = 0
                    let answeredCount = 0
                    const issueKeys = new Set<string>()

                    for (const { item, answer, applicability } of rows) {
                      const findingsForItem = openFindingsByItemId.get(item.id) ?? []
                      for (const f of findingsForItem) issueKeys.add(`finding:${f.id}`)

                      if (isAnswerableItem(item) && applicability === 'shown') {
                        applicableCount += 1
                        if (isItemAnswered(answer)) answeredCount += 1
                        if (needsAttention(answer) && findingsForItem.length === 0) {
                          issueKeys.add(`item:${item.id}`)
                        }
                      }
                    }

                    const openIssueCount = issueKeys.size

                    return (
                      <div key={segKey} className="overflow-hidden rounded-lg border border-border bg-surface">
                        <button
                          type="button"
                          aria-expanded={isSegOpen}
                          onClick={() => {
                            if (hasSelectedItem) select(null)
                            setCollapsedSegments((prev) => ({ ...prev, [segKey]: isSegOpen }))
                          }}
                          className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-background/50"
                        >
                          <div className="flex items-center gap-2">
                            {isSegOpen ? (
                              <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                            ) : (
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                            )}
                            <h3 className="text-sm font-medium text-foreground">{segment.name}</h3>
                          </div>

                          <div className="flex items-center gap-2 text-xs tabular">
                            <span className="rounded-full bg-background px-2 py-0.5 text-muted-foreground">
                              {answeredCount}/{applicableCount} answered
                            </span>
                            {openIssueCount > 0 && (
                              <span className="rounded-full bg-warning/10 px-2 py-0.5 font-medium text-warning">
                                {openIssueCount} {openIssueCount === 1 ? 'open issue' : 'open issues'}
                              </span>
                            )}
                          </div>
                        </button>

                        {isSegOpen && (
                          <div className="space-y-2.5 border-t border-border/70 p-3">
                            {visibleRows.map(({ item, answer, applicability, dependsOn }) => {
                              const controller = dependsOn ? itemLookup.get(dependsOn)?.item : undefined
                              const controllerLabel = controller && 'title' in controller ? controller.title : dependsOn
                              return (
                                <div key={item.id} ref={item.id === selectedItemId ? scrollToSelected : undefined}>
                                  <ChecklistItemRow
                                    siteId={snapshot.site.id}
                                    item={item}
                                    answer={answer}
                                    applicability={applicability}
                                    dependsOn={controllerLabel}
                                    evidenceById={evidenceById}
                                    openFindings={openFindingsByItemId.get(item.id) ?? []}
                                    highlightChanged={snapshot.revision > initialRevision && answer?.changedInRevision === snapshot.revision}
                                    revision={snapshot.revision}
                                    onActed={pinItem}
                                  />
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )
        })}

        {filter !== 'all' && blocks.every((segments) => segments.length === 0) && (
          <div className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted-foreground">
            No checklist items match the current filter.
          </div>
        )}
      </div>
    </div>
  )
}
