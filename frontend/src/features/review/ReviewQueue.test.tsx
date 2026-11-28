import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { seedSnapshot as demoSnapshot } from '@/test/seedSnapshot'
import { api } from '@/api'
import { ReviewQueue } from './ReviewQueue'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="loc">{loc.pathname + loc.search}</div>
}

function renderReview(snapshot = structuredClone(demoSnapshot), initialUrl = '/sites/site-demo?view=review') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(['snapshot', snapshot.site.id], snapshot)
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <ReviewQueue snapshot={snapshot} />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ReviewQueue', () => {
  it('orders planning blockers first and displays Conflict spotlight split view', () => {
    renderReview()
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(headings[0]).toBe('Planning blockers')
    expect(headings).toContain('Missing information')

    // Conflict spotlight shows visual source + exact transcript quote
    expect(screen.getByText('Conflict spotlight')).toBeTruthy()
    expect(screen.getAllByText(/Meter cabinet, door open/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText(/Speaker 2 \(homeowner, inferred\)/).length).toBeGreaterThan(0)
  })

  it('requires a note before submitting Dismiss and shows API error without crashing', async () => {
    vi.spyOn(api, 'actOnFinding').mockRejectedValueOnce(new Error('mockApi.actOnFinding not implemented yet'))
    renderReview()

    const dismissButtons = screen.getAllByRole('button', { name: 'Dismiss' })
    fireEvent.click(dismissButtons[0])

    fireEvent.click(screen.getByRole('button', { name: 'Confirm dismiss' }))
    expect(screen.getByRole('alert').textContent).toContain('A reason is required')

    const textarea = screen.getByLabelText(/Reason for dismissal/i)
    fireEvent.change(textarea, { target: { value: 'Confirmed non-asbestos sheet' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm dismiss' }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('mockApi.actOnFinding not implemented yet')
    })
  })

  it('Correct action selects the item and switches to checklist view', async () => {
    renderReview()
    const correctBtns = screen.getAllByRole('button', { name: 'Correct' })
    fireEvent.click(correctBtns[0])

    await waitFor(() => {
      const loc = screen.getByTestId('loc').textContent ?? ''
      expect(loc).toContain('view=checklist')
      expect(loc).toContain('sel=item%3A')
    })
  })

  it('keeps Closed findings collapsed by default and reveals resolution when expanded', () => {
    const snap = structuredClone(demoSnapshot)
    snap.findings[2] = {
      ...snap.findings[2],
      state: 'resolved',
      resolution: { by: 'homeowner', at: '2026-11-28T16:00:00Z', note: 'Uploaded side-yard photo' },
    }

    renderReview(snap)
    const closedToggle = screen.getByRole('button', { name: /Closed/i })
    expect(closedToggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText(/Uploaded side-yard photo/)).toBeNull()

    fireEvent.click(closedToggle)
    expect(closedToggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(/Uploaded side-yard photo/)).toBeTruthy()
  })
})
