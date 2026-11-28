// STUB — owned by task D3 (docs/spec/2026-11-28-frontend-flow.md). Replace entirely; keep the export and props.
import type { SiteSnapshot } from '@/api/types'
import { FlowLayout } from '../FlowLayout'

export function HandoverStep({ snapshot }: { snapshot: SiteSnapshot }) {
  return (
    <FlowLayout snapshot={snapshot} step="handover" title="HandoverStep">
      <p className="text-sm text-muted-foreground">Coming in task D3.</p>
    </FlowLayout>
  )
}
