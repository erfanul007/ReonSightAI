import type { SiteSnapshot } from '@/api/types'
import { openFindings } from '../steps'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** End-of-run summary built only from what the snapshot holds. */
export function summarise(snapshot: SiteSnapshot): string {
  const components = snapshot.entities.length
  const open = openFindings(snapshot)
  const blocking = open.filter((f) => f.blocksReadiness).length
  const found = components === 0 ? 'Found no components yet' : `Found ${plural(components, 'component', 'components')}`
  if (open.length === 0) {
    const missing = snapshot.readiness.missingRequired.length
    const remaining = missing > 0
      ? ` ${plural(missing, 'required checklist item still needs an answer', 'required checklist items still need answers')}.`
      : ''
    return `${found}. No findings to review.${remaining}`
  }
  const toCheck = plural(open.length, 'thing', 'things') + ' to check'
  if (blocking === 0) return `${found} and ${toCheck}. None of them block planning.`
  if (open.length === 1) return `${found} and 1 thing to check, and it blocks planning.`
  if (blocking === open.length) return `${found} and ${toCheck}, all of them block planning.`
  return `${found} and ${toCheck}, ${blocking} of them block${blocking === 1 ? 's' : ''} planning.`
}

/**
 * A failed run's message as one plain sentence: no exception class, no trace, no raw dump.
 * Returns null when nothing readable is left.
 */
export function plainRunError(raw: string | undefined): string | null {
  if (!raw || /traceback|\n\s+at |File ".*", line/i.test(raw)) return null
  let text = raw.trim().split('\n')[0]
  // "httpx.ReadTimeout: " / "RuntimeError: " / "pydantic.ValidationError: 2 errors"
  while (/^[A-Za-z_][\w.]*(Error|Exception|Timeout|Failure)\s*:\s*/.test(text)) {
    text = text.replace(/^[A-Za-z_][\w.]*(Error|Exception|Timeout|Failure)\s*:\s*/, '')
  }
  text = text.replace(/^\d{3}\s+/, '').trim()
  if (text.length < 4 || text.length > 200) return null
  text = text[0].toUpperCase() + text.slice(1)
  return /[.!?]$/.test(text) ? text : `${text}.`
}
