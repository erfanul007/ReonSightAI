import { describe, expect, it } from 'vitest'
import type { SiteSummary } from '@/api/types'
import { matchSite, textOf } from './matchSite'

const site = (id: string, address: string) => ({ id, name: `x · ${address}`, address }) as SiteSummary
const sites = [site('a', 'Lindenweg 7, 14467 Potsdam'), site('b', 'Birkenallee 3, 14467 Potsdam'), site('c', 'Lindenweg 71, Berlin')]

describe('matchSite', () => {
  it('matches the street address named in the text, whole words only', () => {
    expect(matchSite("What's open at Lindenweg 7?", sites)?.id).toBe('a')
    expect(matchSite('visit at lindenweg 71 today', sites)?.id).toBe('c')
    expect(matchSite('birkenallee 3', sites)?.id).toBe('b')
  })
  it('returns null when nothing or more than one site is named', () => {
    expect(matchSite('What blocks planning?', sites)).toBeNull()
    expect(matchSite('Lindenweg 7 and Birkenallee 3', sites)).toBeNull()
  })
  it('normalises Straße / Str.', () => {
    const s = [site('d', 'Musterstraße 12, Berlin')]
    expect(matchSite('Termin Musterstr. 12', s)?.id).toBe('d')
  })
})

describe('textOf', () => {
  it('reads transcripts and notes, never photos', async () => {
    const files = [new File(['x'], 'photo.jpg'), new File(['Lindenweg 7'], 'transcript-2.json')]
    expect(await textOf(files)).toEqual({ text: 'Lindenweg 7', from: 'transcript-2.json' })
  })
})
