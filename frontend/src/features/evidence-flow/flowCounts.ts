// Real counts for the E2 columns. Every number is read off the snapshot; nothing is estimated.
import type { EvidenceKind, SiteSnapshot } from '@/api/types'

export type SourceGroup = 'photos' | 'videos' | 'statements' | 'notes'
export type FlowNode = SourceGroup | 'facts' | 'components' | 'answers' | 'checks'
export type FlowLink = { from: FlowNode; to: FlowNode; value: number }

export type FlowCounts = {
  sources: Record<SourceGroup, number>
  /** Sum of entity assertions (the snapshot has no observation count). */
  facts: number
  components: number
  unplaced: number
  /** Applicable items with a filled answer. */
  answered: number
  /** Applicable items not answered yet (readiness.applicable − answered). */
  open: number
  /** Findings raised on this site, any state. */
  flagged: number
  /** Open findings that block readiness. */
  blockers: number
  /** Ribbons between columns, each a real count of linked records. Zero links are left out. */
  links: FlowLink[]
}

const GROUP: Record<EvidenceKind, SourceGroup> = {
  photo: 'photos',
  video: 'videos',
  transcript: 'statements',
  note: 'notes',
  voice_note: 'notes',
  human: 'notes',
}

export function flowCounts(snapshot: SiteSnapshot): FlowCounts {
  const { evidence, entities, answers, findings, readiness } = snapshot

  // Photos include keyframe stills; a still that is also its own photo evidence counts once.
  const photoIds = new Set(evidence.filter((e) => e.kind === 'photo').map((e) => e.id))
  for (const e of evidence) for (const k of e.keyframes ?? []) photoIds.add(k.evidenceId)
  const sources: Record<SourceGroup, number> = {
    photos: photoIds.size,
    videos: evidence.filter((e) => e.kind === 'video').length,
    statements: evidence.reduce((n, e) => n + (e.kind === 'transcript' ? (e.segments?.length ?? 0) : 0), 0),
    notes: evidence.filter((e) => e.kind === 'note' || e.kind === 'voice_note' || e.kind === 'human').length,
  }

  const groupOf = new Map<string, SourceGroup>(evidence.map((e) => [e.id, GROUP[e.kind]]))
  for (const id of photoIds) groupOf.set(id, 'photos')

  const assertions = entities.flatMap((e) => e.assertions)
  const answeredIds = new Set(
    Object.values(answers)
      .filter((a) => a.applicability === 'shown' && a.status === 'filled')
      .map((a) => a.itemId),
  )
  const entityItems = new Set(entities.flatMap((e) => e.itemIds))

  const sourceLinks = (['photos', 'videos', 'statements', 'notes'] as const).map((g) => ({
    from: g,
    to: 'facts' as const,
    // A competing value is part of the same fact, so its sources feed it too.
    value: assertions.filter((a) =>
      [...a.evidence, ...(a.competing ?? []).flatMap((c) => c.evidence)].some((r) => groupOf.get(r.evidenceId) === g),
    ).length,
  }))
  const links = ([
    ...sourceLinks,
    { from: 'facts', to: 'components', value: assertions.length },
    { from: 'components', to: 'answers', value: [...answeredIds].filter((id) => entityItems.has(id)).length },
    { from: 'components', to: 'checks', value: findings.filter((f) => f.entityIds.length > 0).length },
    { from: 'answers', to: 'checks', value: findings.filter((f) => f.itemIds.some((id) => answeredIds.has(id))).length },
  ] satisfies FlowLink[]).filter((l) => l.value > 0)

  return {
    sources,
    facts: assertions.length,
    components: entities.length,
    unplaced: entities.filter((e) => e.zone === 'unplaced').length,
    answered: answeredIds.size,
    open: Math.max(0, readiness.applicable - answeredIds.size),
    flagged: findings.length,
    blockers: readiness.blockers.length,
    links,
  }
}
