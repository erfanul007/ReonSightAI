// STUB — owned by task D2 (docs/spec/2026-11-28-frontend-flow.md). Replace entirely; keep the export and props.
import type { SiteSnapshot } from '@/api/types'
import { FlowLayout } from '../FlowLayout'

export function ReviewStep({ snapshot }: { snapshot: SiteSnapshot }) {
  return (
    <FlowLayout snapshot={snapshot} step="review" title="ReviewStep">
      <p className="text-sm text-muted-foreground">Coming in task D2.</p>
    </FlowLayout>
  )
}
