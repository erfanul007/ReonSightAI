// Checklist block drill-down: lets the professional browse every shown checklist item by block/segment and jump to WhyTrail to review/correct it.
import { useMemo, useState } from 'react'
import { ChevronRight, X } from 'lucide-react'
import type { ItemAnswer, SiteSnapshot } from '@/api/types'
import { Eyebrow, IconButton, StatusChip, Tile } from '@/components/ui'
import { cn } from '@/lib/utils'
import { answerText, shownItems } from './reportModel'

type Filter = 'all' | 'open' | 'filled'

const REVIEW_BADGE: Record<Exclude<ItemAnswer['review'], 'unreviewed'>, string> = {
  accepted: 'Accepted',
  corrected: 'Corrected',
  rejected: 'Rejected',
  reopened: 'Reopened',
}

export function ChecklistBlockDrawer({
  snapshot,
  blockIndex,
  onSelectItem,
  onClose,
}: {
  snapshot: SiteSnapshot
  /** Zero-based index into `snapshot.checklist.blocks`, or `'all'` for every shown item. */
  blockIndex: number | 'all'
  onSelectItem: (itemId: string) => void
  onClose: () => void
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const block = blockIndex === 'all' ? null : snapshot.checklist.blocks[blockIndex]

  const rows = useMemo(() => {
    const all = shownItems(snapshot)
    return block ? all.filter((r) => r.block === block) : all
  }, [snapshot, block])

  const counts = useMemo(() => {
    const filled = rows.filter((r) => r.answer?.status === 'filled').length
    return { all: rows.length, filled, open: rows.length - filled }
  }, [rows])

  const visible = useMemo(
    () =>
      rows.filter((r) => {
        if (filter === 'filled') return r.answer?.status === 'filled'
        if (filter === 'open') return r.answer?.status !== 'filled'
        return true
      }),
    [rows, filter],
  )

  // Group by block + segment name so repeated item titles stay clear.
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: typeof visible }[] = []
    const byKey = new Map<string, (typeof out)[number]>()
    for (const r of visible) {
      const label = block ? r.segment : `${r.block.name} · ${r.segment}`
      const key = `${snapshot.checklist.blocks.indexOf(r.block)}:${r.segment}`
      let g = byKey.get(key)
      if (!g) {
        g = { key, label, items: [] }
        byKey.set(key, g)
        out.push(g)
      }
      g.items.push(r)
    }
    return out
  }, [visible, block, snapshot.checklist.blocks])

  const title = block ? block.name : 'Full checklist'

  return (
    <Tile role="region" aria-label={`Checklist: ${title}`} className="grid gap-3.5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Eyebrow as="p">Checklist drill-down · click any item to review or correct</Eyebrow>
          <h3 className="mt-1 font-display text-2xl leading-tight">{title}</h3>
          <p className="mt-0.5 text-xs text-muted tabular">
            {counts.filled} of {counts.all} filled
          </p>
        </div>
        <IconButton label="Close checklist" icon={X} onClick={onClose} className="-mt-1 -mr-1.5" />
      </header>

      <div role="group" aria-label="Filter items" className="flex flex-wrap gap-1.5">
        {(
          [
            ['all', `All (${counts.all})`],
            ['open', `Needs attention (${counts.open})`],
            ['filled', `Filled (${counts.filled})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={cn(
              'min-h-8 rounded-full px-3 py-1 text-xs font-bold transition',
              filter === k ? 'bg-ink text-white' : 'bg-sand text-ink hover:bg-sun-soft',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <p className="rounded-card bg-sand px-3.5 py-3 text-sm text-muted">No items match this filter.</p>
      ) : (
        <div className="grid max-h-[420px] gap-4 overflow-y-auto pr-1">
          {groups.map((g) => (
            <section key={g.key} className="grid gap-1">
              <Eyebrow as="h4" caps={false} className="px-2">{g.label}</Eyebrow>
              <ul className="grid divide-y divide-line">
                {g.items.map(({ item, answer }) => {
                  const status = !answer ? 'missing' : answer.applicability === 'pending' ? 'pending' : answer.status
                  const text = answerText(snapshot, item.id)
                  const reviewed = answer && answer.review !== 'unreviewed' ? REVIEW_BADGE[answer.review] : null
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onSelectItem(item.id)}
                        className="group grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-sand"
                      >
                        <span className="min-w-0">
                          <span className="block text-[13.5px] font-semibold text-ink">{item.title}</span>
                          <span className="block truncate text-xs text-muted">
                            {text}
                            {reviewed && <span className="ml-1.5 font-semibold text-leaf">· {reviewed}</span>}
                          </span>
                        </span>
                        <StatusChip status={status} />
                        <ChevronRight aria-hidden className="size-4 text-stone transition group-hover:text-ink" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Tile>
  )
}
