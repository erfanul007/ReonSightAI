import { describe, expect, it } from 'vitest'
import type { SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { flowCounts } from './flowCounts'

describe('flowCounts', () => {
  it('counts the Lindenweg seed from its records', () => {
    const c = flowCounts(seedSnapshot)
    // 4 photos; the two video keyframes point at photo-03 and photo-04, so they count once
    expect(c.sources).toEqual({ photos: 4, videos: 1, statements: seedSnapshot.evidence[5].segments!.length, notes: 0 })
    expect(c.facts).toBe(2) // roof material + meter condition
    expect(c.components).toBe(3)
    expect(c.unplaced).toBe(1)
    expect(c.answered).toBe(2) // roof photos + meter photos are filled
    expect(c.open).toBe(22)
    expect(c.flagged).toBe(3)
    expect(c.blockers).toBe(2)
    expect(c.links).toEqual([
      { from: 'photos', to: 'facts', value: 2 },
      { from: 'statements', to: 'facts', value: 1 }, // the competing "renewed recently"
      { from: 'facts', to: 'components', value: 2 },
      { from: 'components', to: 'answers', value: 2 },
      { from: 'components', to: 'checks', value: 3 },
    ])
  })

  it('counts keyframe stills not stored as photos, notes, and an empty site as zeros', () => {
    const snap: SiteSnapshot = {
      ...seedSnapshot,
      evidence: [
        { ...seedSnapshot.evidence[4], keyframes: [{ tSeconds: 3, url: 'x', evidenceId: 'still-1' }] },
        { id: 'note-01', kind: 'note', label: 'Note', area: null, processing: 'processed', contributor: 'professional', addedAt: '', text: 'x' },
      ],
    }
    expect(flowCounts(snap).sources).toEqual({ photos: 1, videos: 1, statements: 0, notes: 1 })

    const empty = flowCounts({ ...seedSnapshot, evidence: [], entities: [], answers: {}, findings: [], readiness: { ...seedSnapshot.readiness, blockers: [], applicable: 0 } })
    expect(empty).toMatchObject({ facts: 0, components: 0, answered: 0, open: 0, flagged: 0, blockers: 0, links: [] })
  })
})
