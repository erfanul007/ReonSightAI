import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { seedSnapshot as demoSnapshot } from '@/test/seedSnapshot'
import { api } from '@/api'
import { HandoverView } from './HandoverView'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderHandover(snapshot = structuredClone(demoSnapshot)) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(['snapshot', snapshot.site.id], snapshot)
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/sites/site-demo?view=handover']}>
        <HandoverView snapshot={snapshot} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('HandoverView', () => {
  it('shows "Not ready for planning" and disables Approve handover while readiness has blockers', () => {
    renderHandover()
    expect(screen.getByRole('heading', { level: 1, name: 'Not ready for planning' })).toBeTruthy()

    const approveBtn = screen.getByRole('button', { name: 'Approve handover' }) as HTMLButtonElement
    expect(approveBtn.disabled).toBe(true)
    expect(screen.getByText(/2 open blockers and 1 missing required item/i)).toBeTruthy()
  })

  it('allows Approve handover when ready with no blockers or missing required items', () => {
    const snap = structuredClone(demoSnapshot)
    snap.readiness = { ready: true, blockers: [], missingRequired: [], answered: 24, applicable: 24 }

    renderHandover(snap)
    expect(screen.getByRole('heading', { level: 1, name: 'Ready for planning' })).toBeTruthy()

    const approveBtn = screen.getByRole('button', { name: 'Approve handover' }) as HTMLButtonElement
    expect(approveBtn.disabled).toBe(false)

    fireEvent.click(approveBtn)
    expect(screen.getByRole('heading', { level: 1, name: 'Handover approved' })).toBeTruthy()
  })

  it('displays export errors cleanly if api.exportHandover rejects', async () => {
    vi.spyOn(api, 'exportHandover').mockRejectedValueOnce(new Error('mockApi.exportHandover not implemented yet'))
    renderHandover()

    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('mockApi.exportHandover not implemented yet')
    })
  })
})
