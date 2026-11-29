import { describe, expect, it } from 'vitest'
import { recompute } from '@/api/mock/checklist'
import { seedSnapshot } from '@/test/seedSnapshot'
import { CSV_COLUMNS, reportCsv, reportRows } from './reportCsv'

const snap = () => {
  const s = structuredClone(seedSnapshot)
  recompute(s)
  return s
}

describe('report CSV', () => {
  it('has one row per applicable item and per finding, matching readiness', () => {
    const s = snap()
    const rows = reportRows(s)
    expect(rows.filter((r) => r.record_type === 'item')).toHaveLength(s.readiness.applicable)
    expect(rows.filter((r) => r.record_type === 'item' && r.status === 'filled')).toHaveLength(s.readiness.answered)
    expect(rows.filter((r) => r.record_type === 'flag')).toHaveLength(s.findings.length)
    expect(rows.filter((r) => r.record_type === 'flag' && r.blocks_planning === 'yes')).toHaveLength(s.readiness.blockers.length)
  })

  it('quotes every cell, escapes quotes and defuses formulas', async () => {
    const s = snap()
    s.findings[0].title = '=HYPERLINK("http://x")'
    const text = await reportCsv(s).text()
    const lines = text.replace('\uFEFF', '').trimEnd().split('\r\n')
    expect(lines[0]).toBe(CSV_COLUMNS.map((c) => `"${c}"`).join(','))
    expect(text).toContain(`"'=HYPERLINK(""http://x"")"`)
  })
})
