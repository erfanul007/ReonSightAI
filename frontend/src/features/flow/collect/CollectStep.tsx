// STUB — owned by task D1 (docs/spec/2026-11-28-frontend-flow.md). Replace entirely; keep the export and props.
import type { SiteSnapshot } from '@/api/types'
import { FlowLayout } from '../FlowLayout'

export function CollectStep({ snapshot }: { snapshot: SiteSnapshot }) {
  return (
    <FlowLayout snapshot={snapshot} step="collect" title="CollectStep">
      <p className="text-sm text-muted-foreground">Coming in task D1.</p>
    </FlowLayout>
  )
}
