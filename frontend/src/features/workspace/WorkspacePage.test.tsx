import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { WorkspacePage } from './WorkspacePage'

afterEach(() => cleanup())

function renderWorkspace(initialUrl = '/sites/site-demo') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/sites/:siteId" element={<WorkspacePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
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
})
