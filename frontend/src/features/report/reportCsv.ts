// CSV export of the report (decisions D40): one flat table a planner opens in a spreadsheet.
// One row per applicable checklist item, then one row per finding ("flag"), same columns for both.
import type { EvidenceRef, SiteSnapshot } from '@/api/types'
import { formatTime } from '@/lib/utils'
import { answerText, shownItems } from './reportModel'

export const CSV_COLUMNS = [
  'record_type', // item | flag
  'site', 'revision',
  'block', 'segment',
  'id', // checklist item ID, or finding ID
  'title',
  'item_type', // Radio | Checkbox | Image | Freetext; empty for a flag
  'required', // yes | no; empty for a flag
  'status', // item: filled | missing | conflict | needs_human · flag: open | accepted | dismissed | resolved
  'value', // option texts, free text or attached evidence IDs; empty when missing
  'confidence', // 0..1, items with a value only
  'confidence_label', // High >= 0.8, Medium >= 0.5, else Low (D16)
  'evidence', // "photo-24 (seen)"; "transcript-1 seg 14 (said): quote"; "video-01 at 0:42 (seen)", joined by " | "
  'note', // item: why this value · flag: why it matters
  'next_step',
  'review', // item: unreviewed | accepted | corrected | rejected | reopened
  'blocks_planning', // yes | no
  'acts', // flag: consultant | planner | homeowner
  'related_item_ids', // flag: the checklist items it touches
] as const
type Row = Partial<Record<(typeof CSV_COLUMNS)[number], string | number>>

const label = (c: number) => (c >= 0.8 ? 'High' : c >= 0.5 ? 'Medium' : 'Low')
const yn = (b: boolean) => (b ? 'yes' : 'no')

function cite(r: EvidenceRef): string {
  const where = r.segmentIndex !== undefined ? ` seg ${r.segmentIndex}` : r.tSeconds !== undefined ? ` at ${formatTime(r.tSeconds)}` : ''
  const said = r.quote ?? r.note
  return `${r.evidenceId}${where} (${r.sourceKind})${said ? `: ${said}` : ''}`
}

// RFC 4180 quoting. A cell that a spreadsheet would run as a formula gets a leading apostrophe: free text here
// comes from homeowners and transcripts.
function cell(v: string | number | undefined): string {
  const s = v === undefined ? '' : String(v)
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`
}

export function reportRows(s: SiteSnapshot): Row[] {
  const base = { site: s.site.name, revision: s.revision }
  const missingRequired = new Set(s.readiness.missingRequired)
  const blockers = new Set(s.readiness.blockers)
  const items: Row[] = shownItems(s).map(({ block, segment, item, answer: a }) => {
    const has = !!a?.value && a.status !== 'missing'
    return {
      ...base, record_type: 'item', block: block.name, segment, id: item.id, title: item.title, item_type: item.type,
      required: yn('required' in item && item.required), status: a?.status ?? 'missing', value: has ? answerText(s, item.id) : '',
      confidence: has ? a.confidence : '', confidence_label: has ? label(a.confidence) : '',
      evidence: (a?.evidence ?? []).map(cite).join(' | '), note: a?.reason ?? '', next_step: a?.nextStep ?? '',
      review: a?.review ?? 'unreviewed', blocks_planning: yn(missingRequired.has(item.id)),
    }
  })
  const flags: Row[] = s.findings.map((f) => ({
    ...base, record_type: 'flag', id: f.id, title: f.title, status: f.state, evidence: f.evidence.map(cite).join(' | '),
    note: f.whyItMatters, next_step: f.nextStep, blocks_planning: yn(blockers.has(f.id)), acts: f.actor,
    related_item_ids: f.itemIds.join(' | '),
  }))
  return [...items, ...flags]
}

/** UTF-8 with a BOM and CRLF rows, so Excel opens umlauts and multi-line cells correctly. */
export function reportCsv(s: SiteSnapshot): Blob {
  const lines = [CSV_COLUMNS.map(cell), ...reportRows(s).map((r) => CSV_COLUMNS.map((c) => cell(r[c])))]
  return new Blob(['\uFEFF' + lines.map((l) => l.join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })
}
