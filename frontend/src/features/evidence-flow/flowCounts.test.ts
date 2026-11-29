import { describe, expect, it } from 'vitest'
import { seedSnapshot } from '@/test/seedSnapshot'
import { flowCounts } from './flowCounts'

describe('flowCounts', () => {
  it('counts only real things: processed photos, assertions, placed and unplaced components', () => {
    const k = flowCounts(seedSnapshot)
    const photos = seedSnapshot.evidence.filter((e) => e.kind === 'photo' && !e.derivedFrom)
    expect(k.photosTotal).toBe(photos.length)
    expect(k.photos).toBeLessThanOrEqual(k.photosTotal)
    expect(k.facts).toBe(seedSnapshot.entities.reduce((n, e) => n + e.assertions.length, 0))
    expect(k.components + k.unplaced).toBe(seedSnapshot.entities.length)
  })

  it('nothing is double-checked before the Skeptic has run', () => {
    const s = structuredClone(seedSnapshot)
    s.run = { ...s.run, status: 'running', stage: 'extracting' }
    expect(flowCounts(s).checked).toBe(0)
  })
})
