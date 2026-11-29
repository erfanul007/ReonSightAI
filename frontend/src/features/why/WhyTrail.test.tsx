import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { demoSnapshot } from '@/api/mock/fixture'
import { ITEM } from '@/api/mock/demoAnswers'
import type { SiteSnapshot } from '@/api/types'
import { WhyPanel, WhyTrail } from './WhyTrail'

afterEach(cleanup)

const snapshot = (): SiteSnapshot => structuredClone(demoSnapshot)

it('lists seen, said and the conflict for the meter cabinet replacement', () => {
  render(<WhyTrail snapshot={snapshot()} itemId={ITEM.meterReplacement} />)
  const steps = within(screen.getByRole('list')).getAllByRole('listitem')
  const titles = steps.map((li) => li.querySelector('p')?.textContent ?? '')
  expect(titles[0]).toMatch(/^Step 1: Seen · photo 25/)
  expect(titles.some((t) => /Said · homeowner · \d+:\d\d/.test(t))).toBe(true)
  expect(titles.some((t) => t.includes('Conflict found'))).toBe(true)
  // Seen comes before said, and the conflict after the evidence.
  const firstSaid = titles.findIndex((t) => t.includes('Said'))
  const conflict = titles.findIndex((t) => t.includes('Conflict found'))
  expect(titles.findIndex((t) => t.includes('Seen'))).toBeLessThan(firstSaid)
  expect(conflict).toBeGreaterThan(firstSaid)
  expect(screen.getByText(/Old cabinet fittings challenge the reuse plan/)).toBeTruthy()
  expect(screen.queryByText('No sources')).toBeNull()
})

it('says "No sources" for an answer without evidence and invents no steps', () => {
  render(<WhyTrail snapshot={snapshot()} itemId={ITEM.offer} />)
  expect(screen.getByText('No sources')).toBeTruthy()
  expect(screen.queryByText(/^Seen/)).toBeNull()
  expect(screen.queryByText(/^Said/)).toBeNull()
})

it('shows a decision by a person from the answer history', () => {
  const s = snapshot()
  const a = s.answers[ITEM.meterReplacement]
  a.history = [
    { revision: 1, value: a.value, by: 'copilot', at: '2026-11-28T15:00:00Z' },
    { revision: 2, value: a.value, by: 'professional', at: '2026-11-28T10:20:00Z' },
  ]
  a.review = 'corrected'
  render(<WhyTrail snapshot={s} itemId={ITEM.meterReplacement} />)
  expect(screen.getByText(/You decided · \d\d:\d\d/)).toBeTruthy()
})

it('WhyPanel closes on Escape and returns focus to the opener', () => {
  const onClose = vi.fn()
  const opener = document.createElement('button')
  document.body.appendChild(opener)
  opener.focus()
  const { rerender } = render(<WhyPanel snapshot={snapshot()} itemId={ITEM.meterReplacement} onClose={onClose} />)
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByRole('heading', { name: 'Meter cabinet replacement' })).toBeTruthy()
  expect(within(dialog).getByText('Conflict')).toBeTruthy()
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' }))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledOnce()
  rerender(<WhyPanel snapshot={snapshot()} itemId={null} onClose={onClose} />)
  expect(document.activeElement).toBe(opener)
  opener.remove()
})
