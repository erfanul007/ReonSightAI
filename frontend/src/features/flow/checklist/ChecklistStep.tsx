// STUB — owned by task D3 (docs/spec/2026-11-28-frontend-flow.md). Replace entirely; keep the export and props.
import type { SiteSnapshot } from '@/api/types'
import { FlowLayout } from '../FlowLayout'

export function ChecklistStep({ snapshot }: { snapshot: SiteSnapshot }) {
  return (
    <FlowLayout snapshot={snapshot} step="checklist" title="ChecklistStep">
      <p className="text-sm text-muted-foreground">Coming in task D3.</p>
    </FlowLayout>
  )
}
