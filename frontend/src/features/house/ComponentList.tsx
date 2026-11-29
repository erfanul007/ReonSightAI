// FR-22 list fallback: everything the house shows, grouped by zone, tones as icon + text (never colour alone).
import { CircleCheck, CircleDashed, Clock, GitCompare, TriangleAlert, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { TONE_LABEL, ZONE_LABEL, type HouseMarker, type HouseModel, type MarkerTone } from './buildHouseModel'

export type ComponentListProps = {
  model: HouseModel
  onMarkerClick?: (markerId: string) => void
  highlightId?: string
  className?: string
}

const TONE: Record<MarkerTone, { icon: LucideIcon; tone: string }> = {
  risk: { icon: TriangleAlert, tone: 'text-coral-text' },
  waiting: { icon: Clock, tone: 'text-sky' },
  conflict: { icon: GitCompare, tone: 'text-sun-text' },
  proposed: { icon: CircleDashed, tone: 'text-leaf' },
  fine: { icon: CircleCheck, tone: 'text-leaf' },
}

function Row({ m, onMarkerClick, highlightId }: { m: HouseMarker } & Pick<ComponentListProps, 'onMarkerClick' | 'highlightId'>) {
  const { icon: Icon, tone } = TONE[m.tone]
  const body = (
    <>
      <span className="w-5 text-right text-xs font-bold text-muted tabular">{m.n}</span>
      <span className="flex-1 font-semibold">{m.label}</span>
      <span className={cn('inline-flex items-center gap-1 text-xs font-semibold', tone)}>
        <Icon aria-hidden className="size-4" />
        {TONE_LABEL[m.tone]}
        {m.proposed && m.tone !== 'proposed' && ' · proposed'}
      </span>
    </>
  )
  const cls = cn(
    'flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm',
    m.id === highlightId && 'bg-sky-soft',
  )
  return (
    <li>
      {onMarkerClick ? (
        <button
          type="button"
          className={cn(cls, 'min-h-11 hover:bg-sand')}
          aria-pressed={m.id === highlightId}
          onClick={() => onMarkerClick(m.id)}
        >
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  )
}

export function ComponentList({ model, onMarkerClick, highlightId, className }: ComponentListProps) {
  const groups = [
    ...model.zones.map((z) => ({ zone: z.zone, markers: z.markers })),
    { zone: 'unplaced' as const, markers: model.unplaced },
  ]
  return (
    <div className={cn('grid gap-3', className)}>
      {groups
        .filter((g) => g.markers.length)
        .map((g) => (
          <section key={g.zone} aria-labelledby={`house-zone-${g.zone}`}>
            <h3 id={`house-zone-${g.zone}`} className="text-xs font-bold tracking-wide text-muted uppercase">
              {ZONE_LABEL[g.zone]}
            </h3>
            <ul className="mt-1 grid gap-0.5">
              {g.markers.map((m) => (
                <Row key={m.id} m={m} onMarkerClick={onMarkerClick} highlightId={highlightId} />
              ))}
            </ul>
          </section>
        ))}
      {!model.zones.length && !model.unplaced.length && <p className="text-sm text-muted">No components found yet.</p>}
    </div>
  )
}
