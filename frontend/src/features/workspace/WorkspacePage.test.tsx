import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { seedSnapshot } from '@/test/seedSnapshot'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { WorkspacePage } from './WorkspacePage'

// UI tests run against the stable seed, not the live demo mock.
beforeEach(() => {
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(structuredClone(seedSnapshot))
  vi.spyOn(api, 'startRun').mockRejectedValue(new Error('mockApi.startRun not implemented yet'))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderWorkspace(initialUrl = '/sites/site-demo') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/sites/:siteId" element={<WorkspacePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return qc
}

describe('WorkspacePage', () => {
  it('renders breadcrumb, status line, area nav, view tabs, and inline error when startRun rejects', async () => {
    renderWorkspace()

    await waitFor(() => {
      expect(screen.getByText(/Example property/i)).toBeTruthy()
    })

    expect(screen.getByText('3 of 24 applicable items answered · 3 actions open')).toBeTruthy()
    expect(screen.getByText('Not ready for planning')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Electrical/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Review/i })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Run analysis/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('not implemented')
    })
  })

  it('labels the mock replay "Demo replay", never "Live", and adds "analysing" while running', async () => {
    const running = structuredClone(seedSnapshot)
    running.run = { ...running.run, status: 'running', stage: 'extracting', processedSources: 2, totalSources: 6 }
    vi.mocked(api.getSnapshot).mockResolvedValue(running)
    renderWorkspace()

    expect(await screen.findByText('Demo replay · analysing')).toBeTruthy()
    expect(screen.queryByText(/^Live/)).toBeNull()
  })

  it('shows "Demo replay" when idle', async () => {
    renderWorkspace()
    expect(await screen.findByText('Demo replay')).toBeTruthy()
  })

  it('keeps the workspace mounted with an inline retry when a background refresh fails', async () => {
    const qc = renderWorkspace()
    await screen.findByText(/Example property/i)

    vi.mocked(api.getSnapshot).mockRejectedValue(new Error('network down'))
    await qc.invalidateQueries({ queryKey: ['snapshot', 'site-demo'] })

    expect(await screen.findByText(/Couldn.t refresh/)).toBeTruthy()
    expect(screen.queryByText('Could not load site')).toBeNull()
    expect(screen.getByText(/Example property/i)).toBeTruthy()
    expect(screen.getByText('3 of 24 applicable items answered · 3 actions open')).toBeTruthy()

    vi.mocked(api.getSnapshot).mockResolvedValue(structuredClone(seedSnapshot))
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(screen.queryByText(/Couldn.t refresh/)).toBeNull())
  })

  it('shows the full-page error only when there is no snapshot', async () => {
    vi.mocked(api.getSnapshot).mockRejectedValue(new Error('boom'))
    renderWorkspace()
    expect(await screen.findByText('Could not load site')).toBeTruthy()
  })

  it('falls back to the Property view for an unknown ?view= value', async () => {
    renderWorkspace('/sites/site-demo?view=bogus')
    await screen.findByText(/Example property/i)
    expect(screen.getByRole('button', { name: 'Property' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('main')).toBeTruthy()
  })
})
