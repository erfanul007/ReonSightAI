import { Tag } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { HouseMarker, HouseModel, MarkerTone } from './types'
import { MARKER_GHOST, MARKER_SOLID, ZONE_LABEL, capitalise, markerName, markerStatus } from './labels'

export type ComponentListProps = {
  model: HouseModel
  selectedId?: string | null
  onSelect?: (markerId: string) => void
  className?: string
  /** Optional heading; omit to render the list alone. */
  title?: string
}

const TAG_TONE: Record<MarkerTone, 'leaf' | 'coral' | 'sun' | 'sky' | 'stone'> = { leaf: 'leaf', coral: 'coral', sun: 'sun', sky: 'sky', stone: 'stone' }

/** Everything the house shows, as a list: drawn markers, the ones behind "+n", and the unplaced tray. */
export function allComponents(model: HouseModel): { marker: HouseMarker; where: string; onHouse: boolean }[] {
  const unplaced = new Set(model.unplaced.map((m) => m.id))
  const hidden = new Set((model.overflowed ?? []).map((m) => m.id))
  return [...model.markers, ...(model.overflowed ?? []), ...model.unplaced]
    .sort((a, b) => a.n - b.n)
    .map((m) => ({
      marker: m,
      where: unplaced.has(m.id) ? 'Not placed' : ZONE_LABEL[m.zone],
      onHouse: !unplaced.has(m.id) && !hidden.has(m.id),
    }))
}

/** The component list covers everything the house does (UI_UX §7, §8): same numbers, same selection. */
export function ComponentList({ model, selectedId = null, onSelect, className, title }: ComponentListProps) {
  const rows = allComponents(model)
  if (rows.length === 0)
    return <p className={cn('text-[13px] text-muted', className)}>No components yet. They appear as the agents find them.</p>
  return (
    <div className={className}>
      {title && <h3 className="mb-2 font-display text-[17px] font-extrabold tracking-[-0.02em] text-ink">{title}</h3>}
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface" aria-label={title ?? 'Components on the house'}>
        {rows.map(({ marker: m, where, onHouse }) => {
          const selected = selectedId === m.id
          return (
            <li key={m.id}>
              <button
                type="button"
                aria-pressed={selected}
                aria-label={`${markerName(m)} · ${where}${onHouse ? '' : ' (listed only)'}`}
                onClick={() => onSelect?.(m.id)}
                className={cn(
                  'flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-sand',
                  selected && 'bg-sun-soft hover:bg-sun-soft',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-[24px] shrink-0 place-items-center rounded-full border-2 font-display text-[11px] font-extrabold tabular',
                    m.proposed ? cn('border-dashed bg-surface', MARKER_GHOST[m.tone]) : cn('border-ink', MARKER_SOLID[m.tone]),
                    selected && !m.proposed && 'shadow-sticker-sm',
                  )}
                >
                  {m.n}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold leading-snug text-ink">{m.label}</span>
                  <span className="block text-[12px] text-muted">
                    {where}
                    {!onHouse && where !== 'Not placed' && ` · in +${model.overflow[m.zone] ?? ''}`}
                  </span>
                </span>
                <Tag tone={TAG_TONE[m.tone]} className="shrink-0">
                  {capitalise(markerStatus(m))}
                </Tag>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
