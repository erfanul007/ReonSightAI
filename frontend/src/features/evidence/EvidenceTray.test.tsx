import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { seedSnapshot as demoSnapshot } from '@/test/seedSnapshot'
import { EvidenceTray } from './EvidenceTray'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location-search">{loc.search}</div>
}

function renderTray() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/sites/site-demo']}>
        <EvidenceTray snapshot={demoSnapshot} />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('EvidenceTray', () => {
  it('groups evidence by area with Unassigned and selects video keyframe timestamp', () => {
    renderTray()

    expect(screen.getByText('Roof')).toBeTruthy()
    expect(screen.getByText('Electrical')).toBeTruthy()
    expect(screen.getByText('Unassigned')).toBeTruthy()

    const keyframeBtn = screen.getByTitle('Open video at 0:42')
    fireEvent.click(keyframeBtn)

    expect(screen.getByTestId('location-search').textContent).toContain('sel=evidence%3Avideo-01%3At42')
  })

  it('opens Add dialog, submits a note, and shows inline error with retry when API rejects', async () => {
    vi.spyOn(api, 'uploadEvidence').mockRejectedValue(new Error('mockApi.uploadEvidence not implemented yet'))
    renderTray()

    fireEvent.click(screen.getByRole('button', { name: /Add/i }))
    fireEvent.click(screen.getByRole('button', { name: /Site note/i }))

    const textarea = screen.getByLabelText('Field note')
    fireEvent.change(textarea, { target: { value: 'Customer prefers wallbox near garage door.' } })

    fireEvent.click(screen.getByRole('button', { name: /Upload evidence/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('not implemented')
    })

    expect(screen.getByRole('button', { name: /Retry/i })).toBeTruthy()
  })
})
