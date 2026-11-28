import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { buildItemLookup, cleanTemplateText } from '@/features/checklist/checklistHelpers'
import { seedSnapshot } from '@/test/seedSnapshot'
import { HandoverStep } from './HandoverStep'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('gives a not-ready sentence and links each blocker back to its step', () => {
  render(<MemoryRouter><HandoverStep snapshot={seedSnapshot} /></MemoryRouter>)

  expect(screen.getByText('Not ready: 2 findings and 1 checklist item block planning.')).toBeTruthy()
  for (const id of seedSnapshot.readiness.blockers) {
    const title = seedSnapshot.findings.find((finding) => finding.id === id)!.title
    expect(screen.getByRole('link', { name: title }).getAttribute('href')).toBe(`/sites/site-demo/review?f=${id}`)
  }
  const items = buildItemLookup(seedSnapshot.checklist)
  for (const id of seedSnapshot.readiness.missingRequired) {
    const title = cleanTemplateText(items.get(id)!.item.title)
    expect(screen.getByRole('link', { name: title }).getAttribute('href')).toBe('/sites/site-demo/checklist')
  }
  expect(screen.getByRole('button', { name: 'Export draft' })).toBeTruthy()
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
