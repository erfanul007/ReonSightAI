import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it } from 'vitest'
import { demoSnapshot } from '@/api/mock/fixture'
import type { SiteSnapshot } from '@/api/types'
import { ReportView } from './ReportView'

afterEach(cleanup)

const snapshot = (): SiteSnapshot => structuredClone(demoSnapshot)
const renderReport = (s: SiteSnapshot) =>
  render(
    <MemoryRouter>
      <ReportView snapshot={s} />
    </MemoryRouter>,
  )

it('says "Not yet." while a blocker is open, and keeps Approve locked with its reason', () => {
  const s = snapshot()
  expect(s.readiness.blockers.length).toBeGreaterThan(0)
  renderReport(s)
  const verdict = screen.getByRole('region', { name: 'Can planning start?' })
  expect(within(verdict).getByText('Not yet.')).toBeTruthy()
  expect(within(verdict).getByText(/findings block planning, starting with possible asbestos/)).toBeTruthy()
  const approve = within(verdict).getByRole('button', { name: /Approve/ })
  expect((approve as HTMLButtonElement).disabled).toBe(true)
  expect(approve.getAttribute('aria-describedby')).toBe('approve-reason')
  expect(screen.getByText('Approval opens once nothing blocks planning.')).toBeTruthy()
  expect(screen.queryByText('Ready.')).toBeNull()
})

it('says "Ready." only when the readiness says so', () => {
  const s = snapshot()
  s.findings = s.findings.map((f) => ({ ...f, state: 'accepted' as const }))
  s.readiness = { ...s.readiness, ready: true, blockers: [], missingRequired: [] }
  renderReport(s)
  const verdict = screen.getByRole('region', { name: 'Can planning start?' })
  expect(within(verdict).getByText('Ready.')).toBeTruthy()
  expect((within(verdict).getByRole('button', { name: /Approve/ }) as HTMLButtonElement).disabled).toBe(false)
})

it('ranks attention by who acts with blockers first', () => {
  renderReport(snapshot())
  const list = screen.getByRole('region', { name: /Needs attention/ })
  const rows = within(list).getAllByRole('button')
  const who = rows.map((row) => ({
    blocks: within(row).queryByText('Blocks planning') !== null,
    actor: within(row).getByText(/Who acts:/).parentElement?.textContent?.replace('Who acts: ', ''),
    title: row.querySelector('span > span')?.textContent,
  }))
  expect(who.map((w) => w.title).slice(0, 3)).toEqual([
    'Possible asbestos-containing fibre cement',
    'Old cabinet fittings challenge the reuse plan',
    'Main fuse rating unknown',
  ])
  const lastBlocker = who.map((w) => w.blocks).lastIndexOf(true)
  expect(who.slice(0, lastBlocker + 1).every((w) => w.blocks)).toBe(true)
  const order = ['You', 'Planner', 'Homeowner']
  const rest = who.slice(lastBlocker + 1).map((w) => order.indexOf(w.actor ?? ''))
  expect(rest.every((r) => r >= 0)).toBe(true)
  expect(rest).toEqual([...rest].sort((a, b) => a - b))
  expect(who.at(-1)?.actor).toBe('Homeowner')
})

it('checklist bar counts sum to the readiness answered and applicable', () => {
  const s = snapshot()
  renderReport(s)
  const bars = within(screen.getByRole('region', { name: /Checklist/ })).getAllByRole('button', { name: /answered$/ })
  const counts = bars.map((b) => b.getAttribute('aria-label')!.match(/(\d+) of (\d+) answered$/)!.slice(1).map(Number))
  const answered = counts.reduce((n, [a]) => n + a, 0)
  const applicable = counts.reduce((n, [, b]) => n + b, 0)
  expect(answered).toBe(s.readiness.answered)
  expect(applicable).toBe(s.readiness.applicable)
  expect(screen.getByText(`${s.readiness.answered} of ${s.readiness.applicable}`)).toBeTruthy()
})

it('a checklist bar opens its items, and an item opens its Why trail', () => {
  renderReport(snapshot())
  fireEvent.click(screen.getByRole('button', { name: /^Meter cabinet: / }))
  const sheet = screen.getByRole('dialog')
  expect(within(sheet).getByRole('heading', { name: 'Meter cabinet' })).toBeTruthy()
  fireEvent.click(within(sheet).getByRole('button', { name: /Meter cabinet replacement/ }))
  expect(within(screen.getByRole('dialog')).getByText('Conflict found')).toBeTruthy()
})
