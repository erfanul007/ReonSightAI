// Owned by task H1 (layout, top bar, area nav). Keep the slots: center views come from other features.
import { useParams } from 'react-router'
import { useSnapshot } from '@/api/hooks'
import { useWorkspaceState, type View } from '@/lib/selection'
import { cn } from '@/lib/utils'
import { PropertyExplorer } from '@/features/property/PropertyExplorer'
import { ChecklistView } from '@/features/checklist/ChecklistView'
import { ReviewQueue } from '@/features/review/ReviewQueue'
import { HandoverView } from '@/features/handover/HandoverView'
import { EvidenceTray } from '@/features/evidence/EvidenceTray'
import { Inspector } from '@/features/inspector/Inspector'

const VIEWS: { id: View; label: string }[] = [
  { id: 'property', label: 'Property' },
  { id: 'checklist', label: 'Checklist' },
  { id: 'review', label: 'Review' },
  { id: 'handover', label: 'Handover' },
]

export function WorkspacePage() {
  const { siteId = '' } = useParams()
  const { data: snapshot, error } = useSnapshot(siteId)
  const { view, setView } = useWorkspaceState()
  if (error) return <p className="p-6 text-danger">{String(error)}</p>
  if (!snapshot) return <p className="p-6 text-muted-foreground">Loading site…</p>
  const Center = { property: PropertyExplorer, checklist: ChecklistView, review: ReviewQueue, handover: HandoverView }[view]
  return (
    <div className="grid h-full grid-rows-[auto_1fr_auto]">
      <header className="flex items-center gap-4 border-b border-border bg-surface px-4 py-2">
        <span className="font-semibold">ReonSight</span>
        <span className="text-muted-foreground">{snapshot.site.name}</span>
        <nav className="ml-auto flex gap-1">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              className={cn('rounded-md px-3 py-1 text-sm', view === v.id ? 'bg-primary text-white' : 'hover:bg-background')}
            >
              {v.label}
            </button>
          ))}
        </nav>
      </header>
      <div className="grid min-h-0 grid-cols-[1fr_340px]">
        <main className="min-h-0 overflow-auto">
          <Center snapshot={snapshot} />
        </main>
        <aside className="min-h-0 overflow-auto border-l border-border bg-surface">
          <Inspector snapshot={snapshot} />
        </aside>
      </div>
      <EvidenceTray snapshot={snapshot} />
    </div>
  )
}
