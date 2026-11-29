import type { SiteSnapshot } from '@/api/types'
import { factCount } from '@/lib/domain'

export type FlowCounts = {
  photos: number
  photosTotal: number
  stills: number
  statements: number
  facts: number
  components: number
  unplaced: number
  answered: number
  open: number
  checked: number
}

/** Real counters for the E2 flow; nothing here is estimated or animated ahead of the data. */
export function flowCounts(s: SiteSnapshot): FlowCounts {
  const photos = s.evidence.filter((e) => e.kind === 'photo' && !e.derivedFrom)
  const stills = s.evidence.reduce((n, e) => n + (e.kind === 'video' ? (e.keyframes?.length ?? 0) : 0), 0)
  const said = new Set<string>()
  const collect = (refs: { evidenceId: string; segmentIndex?: number }[]) => {
    for (const r of refs) if (r.segmentIndex !== undefined) said.add(`${r.evidenceId}#${r.segmentIndex}`)
  }
  for (const e of s.entities) for (const a of e.assertions) collect(a.evidence)
  for (const a of Object.values(s.answers)) collect(a.evidence)
  for (const f of s.findings) collect(f.evidence)

  const placed = s.entities.filter((e) => e.zone !== 'unplaced').length
  const shown = Object.values(s.answers).filter((a) => a.applicability === 'shown')
  const answered = shown.filter((a) => a.status === 'filled').length
  const done = s.run.status === 'completed' || s.run.status === 'partial'
  const checking = s.run.stage === 'verifying' || s.run.stage === 'publishing'
  return {
    photos: photos.filter((e) => e.processing === 'processed').length,
    photosTotal: photos.length,
    stills,
    statements: said.size,
    facts: factCount(s),
    components: placed,
    unplaced: s.entities.length - placed,
    answered,
    open: Math.max(s.readiness.applicable - answered, 0),
    checked: done || checking ? answered : 0,
  }
}
