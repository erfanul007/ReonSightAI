import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { buildItemLookup, cleanTemplateText } from '../checklist/checklistHelpers'
import { seedSnapshot } from '@/test/seedSnapshot'
import { HandoverStep } from './HandoverStep'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('gives a not-ready sentence and two lines that lead back to their step', () => {
  render(<MemoryRouter><HandoverStep snapshot={seedSnapshot} /></MemoryRouter>)

  expect(screen.getByText('Not ready: 2 findings and 1 checklist item block planning.')).toBeTruthy()
  expect(screen.getByText('2 findings still block planning')).toBeTruthy()
  expect(screen.getByText('1 required checklist item is missing')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Go to review' }).getAttribute('href')).toBe('/sites/site-demo/review')
  expect(screen.getByRole('link', { name: 'Go to checklist' }).getAttribute('href')).toBe('/sites/site-demo/checklist')
  // Collapsed by default: no list of titles yet.
  for (const id of seedSnapshot.readiness.blockers) {
    expect(screen.queryByRole('link', { name: seedSnapshot.findings.find((finding) => finding.id === id)!.title })).toBeNull()
  }
  expect(screen.getByRole('button', { name: 'Export draft' })).toBeTruthy()
})

it('expands each line to the exact items, linked to where they are fixed', () => {
  render(<MemoryRouter><HandoverStep snapshot={seedSnapshot} /></MemoryRouter>)

  fireEvent.click(screen.getByRole('button', { name: '2 findings still block planning' }))
  for (const id of seedSnapshot.readiness.blockers) {
    const title = seedSnapshot.findings.find((finding) => finding.id === id)!.title
    expect(screen.getByRole('link', { name: title }).getAttribute('href')).toBe(`/sites/site-demo/review?f=${id}`)
  }
  fireEvent.click(screen.getByRole('button', { name: '1 required checklist item is missing' }))
  const items = buildItemLookup(seedSnapshot.checklist)
  for (const id of seedSnapshot.readiness.missingRequired) {
    const title = cleanTemplateText(items.get(id)!.item.title)
    expect(screen.getByRole('link', { name: title }).getAttribute('href')).toBe('/sites/site-demo/checklist')
  }
})

it('labels an export for a ready site and retries a failed call', async () => {
  const exportHandover = vi.spyOn(api, 'exportHandover').mockRejectedValue(new Error('Network error'))
  const snapshot = { ...seedSnapshot, readiness: { ...seedSnapshot.readiness, ready: true, blockers: [], missingRequired: [] } }
  render(<MemoryRouter><HandoverStep snapshot={snapshot} /></MemoryRouter>)

  expect(screen.getByText('Ready for planning.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Export' }))
  expect(await screen.findByRole('alert')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(exportHandover).toHaveBeenCalledTimes(2))
})

it.each([
  { format: 'draft', payload: { draft: true, approved: false, revision: 9 }, name: 'site-demo-rev-9-handover-draft.json' },
  { format: 'approved', payload: { handover_id: 'approved', manifest: { revision: 9 } }, name: 'site-demo-rev-9-handover.json' },
])('names a $format download from its payload on a ready site', async ({ payload, name }) => {
  const snapshot = { ...seedSnapshot, readiness: { ...seedSnapshot.readiness, ready: true, blockers: [], missingRequired: [] } }
  vi.spyOn(api, 'exportHandover').mockResolvedValue(new Blob([JSON.stringify(payload)], { type: 'application/json' }))
  const clicked = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked(this.download)
  })
  render(<MemoryRouter><HandoverStep snapshot={snapshot} /></MemoryRouter>)

  fireEvent.click(screen.getByRole('button', { name: 'Export' }))
  await waitFor(() => expect(clicked).toHaveBeenCalledWith(name))
})
