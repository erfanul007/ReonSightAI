import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { seedSnapshot as demoSnapshot } from '@/test/seedSnapshot'
import { api } from '@/api'
import { ChecklistView } from './ChecklistView'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderChecklist(snapshot = structuredClone(demoSnapshot), initialUrl = '/sites/site-demo?view=checklist') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(['snapshot', snapshot.site.id], snapshot)
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <ChecklistView snapshot={snapshot} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ChecklistView', () => {
  it('renders every block name of the example template', () => {
    renderChecklist()
    for (const block of demoSnapshot.checklist.blocks) {
      const matches = screen.getAllByRole('heading', { level: 2, name: block.name })
      expect(matches.length).toBeGreaterThanOrEqual(1)
    }
    // Two blocks share "Step 1 - Grid operator registration"
    expect(
      screen.getAllByRole('heading', { level: 2, name: 'Step 1 - Grid operator registration' }).length,
    ).toBe(2)
  })

  it('never shows an AI value for Signature items and marks them human-only', () => {
    const snap = structuredClone(demoSnapshot)
    // Even if an answer record were somehow present on a Signature item, UI never displays it as filled by AI
    const sigItemId = 'e0d8bd3b-0d3e-4a17-b804-9d4e11145ecd' // Consultant's signature
    snap.answers[sigItemId] = {
      itemId: sigItemId,
      value: { type: 'text', text: 'SHOULD NEVER APPEAR' },
      status: 'filled',
      applicability: 'shown',
      review: 'unreviewed',
      confidence: 0.99,
      reason: 'Fake',
      evidence: [],
      changedInRevision: 1,
    }
    renderChecklist(snap)
    expect(screen.queryByText('SHOULD NEVER APPEAR')).toBeNull()
    expect(screen.getAllByText('Signed by a person · never filled by AI').length).toBeGreaterThan(0)
  })

  it('shows the Conflict chip for a conflict answer and filters to conflicts', () => {
    renderChecklist()
    expect(screen.getAllByText('Conflict').length).toBeGreaterThan(0)

    const conflictFilter = screen.getByRole('button', { name: /Conflict/ })
    fireEvent.click(conflictFilter)

    expect(screen.getByText('Meter cabinet replacement')).toBeTruthy()
    expect(screen.queryByText('Tile type')).toBeNull()
  })

  it('shows "Not analysed yet" for unanalysed answerable items and distinguishes hidden vs pending', () => {
    const snap = structuredClone(demoSnapshot)
    // Pick two items from the template to mark hidden and pending
    const hiddenId = '6c27d96c-a094-4a04-a792-66b929c22029' // Desired system size in kWp
    const pendingId = 'faf31360-166e-49e0-b2e1-0448c2138fc5' // Roof pitch
    snap.answers[hiddenId] = {
      itemId: hiddenId,
      value: null,
      status: 'missing',
      applicability: 'hidden',
      review: 'unreviewed',
      confidence: 0,
      reason: '',
      evidence: [],
      changedInRevision: 1,
    }
    snap.answers[pendingId] = {
      itemId: pendingId,
      value: null,
      status: 'missing',
      applicability: 'pending',
      review: 'unreviewed',
      confidence: 0,
      reason: '',
      evidence: [],
      changedInRevision: 1,
    }

    renderChecklist(snap)
    expect(screen.getAllByText('Not analysed yet').length).toBeGreaterThan(0)
    expect(screen.getByText('Hidden')).toBeTruthy()
    expect(screen.getByText('Pending')).toBeTruthy()
  })

  it('opens the inline radio editor for Correct and submits reviewAnswer', async () => {
    const spy = vi.spyOn(api, 'reviewAnswer')
    renderChecklist()
    const conflictFilter = screen.getByRole('button', { name: /Conflict/ })
    fireEvent.click(conflictFilter)

    const correctBtn = screen.getByRole('button', { name: 'Correct' })
    fireEvent.click(correctBtn)

    const noRadio = screen.getByLabelText('No')
    fireEvent.click(noRadio)
    fireEvent.click(screen.getByRole('button', { name: 'Save correction' }))

    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(1)
    })
  })
})
