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

  it('keeps keyframes and the card action as sibling buttons so a keyframe selects its own second', () => {
    renderTray()

    const keyframeBtn = screen.getByTitle('Open video at 0:42')
    // Nothing interactive wraps a keyframe: a keyboard Enter/Space on it can only activate that button.
    expect(keyframeBtn.parentElement?.closest('button, [role="button"]')).toBeNull()
    expect(document.querySelectorAll('[role="button"]').length).toBe(0)
    for (const btn of Array.from(document.querySelectorAll('button'))) {
      expect(btn.querySelector('button')).toBeNull()
    }

    fireEvent.click(keyframeBtn)
    expect(screen.getByTestId('location-search').textContent).toBe('?sel=evidence%3Avideo-01%3At42')

    // The card's own action selects the whole video, with no second.
    const cardAction = screen
      .getAllByRole('button', { name: /Walkthrough: basement and meter cabinet/ })
      .find((b) => b.hasAttribute('aria-pressed'))!
    fireEvent.click(cardAction)
    expect(screen.getByTestId('location-search').textContent).toBe('?sel=evidence%3Avideo-01')
  })

  it('returns focus to the trigger when the Add dialog closes with Escape', async () => {
    renderTray()

    const trigger = screen.getByRole('button', { name: 'Add' })
    trigger.focus()
    fireEvent.click(trigger)

    const dialog = screen.getByRole('dialog', { name: /Add site evidence/ })
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))

    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(trigger)
  })
})
