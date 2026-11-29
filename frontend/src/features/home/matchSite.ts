// Which existing site a home drop or question is about, from what the evidence itself says. No model call:
// a site matches when its street address ("Lindenweg 7") appears in the text. Two or more matches = unknown, ask.
import type { SiteSummary } from '@/api/types'

const norm = (s: string) =>
  ` ${s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/str\.?(?=\s|\d|$)/g, 'strasse')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `

/** The street part of the address ("Lindenweg 7, 14467 Potsdam" → "Lindenweg 7"); the name is the fallback. */
export const streetOf = (s: SiteSummary) => s.address.split(',')[0]?.trim() || s.name

export function matchSite(text: string, sites: SiteSummary[]): SiteSummary | null {
  const hay = norm(text)
  const hits = sites.filter((s) => {
    const key = norm(streetOf(s))
    return key.trim().length > 0 && hay.includes(key)
  })
  return hits.length === 1 ? hits[0] : null
}

const TEXT_FILE = /\.(json|txt|md)$/i
const MAX_TEXT_BYTES = 2_000_000

/** Text the files carry themselves (transcripts, notes); photos and clips say nothing readable here. */
export async function textOf(files: File[]): Promise<{ text: string; from: string | null }> {
  const readable = files.filter((f) => TEXT_FILE.test(f.name) && f.size <= MAX_TEXT_BYTES)
  const parts = await Promise.all(readable.map((f) => f.text().catch(() => '')))
  return { text: parts.join('\n'), from: readable[0]?.name ?? null }
}
