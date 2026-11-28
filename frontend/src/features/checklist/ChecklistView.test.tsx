import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useNavigate } from 'react-router'
import { seedSnapshot as demoSnapshot } from '@/test/seedSnapshot'
import { api } from '@/api'
import { keys, useSnapshot } from '@/api/hooks'
import type { SiteSnapshot } from '@/api/types'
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

const meterId = '9e18fc3f-02f8-4064-bc94-9179ee9393de'
const meterLabel = 'Meter cabinet replacement'
const itemRow = (title: string) => screen.getByText(title, { exact: true }).closest('[data-testid="checklist-item"]') as HTMLElement

function LiveChecklist({ siteId }: { siteId: string }) {
  const { data } = useSnapshot(siteId)
  return data ? <ChecklistView snapshot={data} /> : null
}

function SelectItem({ itemId }: { itemId: string }) {
  const navigate = useNavigate()
  return <button onClick={() => navigate(`?view=checklist&area=roof&filter=missing&sel=item:${itemId}`)}>Select target</button>
}

function isolatedMeterSegment(snapshot: SiteSnapshot) {
  const block = snapshot.checklist.blocks.find((candidate) =>
    candidate.segments.some((segment) => segment.items.some(({ id }) => id === meterId)),
  )!
  const segment = block.segments.find((candidate) => candidate.items.some(({ id }) => id === meterId))!
  const index = segment.items.findIndex(({ id }) => id === meterId)
  segment.items = [segment.items[index]]
  block.segments = [segment]
  snapshot.checklist.blocks = [block]
  return segment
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

  it('counts filled shown items only, even when a conflicting answer was accepted', () => {
    const snap = structuredClone(demoSnapshot)
    isolatedMeterSegment(snap)
    snap.answers[meterId].review = 'accepted'
    renderChecklist(snap)
    expect(screen.getByText('0/1 answered')).toBeTruthy()
    expect(screen.getByText('Accepted')).toBeTruthy()
  })

  it.each([
    ['conflict', 'shown'],
    ['needs_human', 'shown'],
    ['filled', 'pending'],
  ] as const)('keeps a dependent pending when its controller is %s / %s', (status, applicability) => {
    const snap = structuredClone(demoSnapshot)
    const segment = isolatedMeterSegment(snap)
    const base = snap.answers[meterId]
    snap.answers[meterId] = { ...base, status, applicability }
    const controller = segment.items[0]
    const dependent = { ...controller, id: 'dependent', title: 'Dependent check', conditionalAction: {
      action: 'hide' as const,
      condition: {
        type: 'partFilled' as const,
        itemId: meterId,
        partId: base.value?.type === 'radio' ? base.value.partId! : '',
        filled: true,
      },
    } }
    segment.items.push(dependent)
    snap.answers[dependent.id] = { ...base, itemId: dependent.id, applicability: 'hidden' }

    renderChecklist(snap, '/sites/site-demo?view=checklist&filter=attention')
    expect(within(itemRow('Dependent check')).getByText('Pending')).toBeTruthy()
    expect(within(itemRow('Dependent check')).getByText(`Depends on: ${meterLabel}`)).toBeTruthy()
  })

  it('reveals and scrolls to a selected row outside the filter and area after its groups were collapsed', () => {
    const snap = structuredClone(demoSnapshot)
    const segment = isolatedMeterSegment(snap)
    const scroll = vi.fn()
    const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll })
    try {
      const qc = new QueryClient()
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <ChecklistView snapshot={snap} />
            <SelectItem itemId={meterId} />
          </MemoryRouter>
        </QueryClientProvider>,
      )
      fireEvent.click(screen.getByRole('button', { name: new RegExp(segment.name) }))
      fireEvent.click(screen.getByRole('heading', { level: 2, name: snap.checklist.blocks[0].name }).closest('button')!)
      expect(screen.queryByText(meterLabel)).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Select target' }))
      expect(screen.getByText(meterLabel)).toBeTruthy()
      expect(screen.getByRole('button', { name: /^Missing/ }).getAttribute('aria-pressed')).toBe('true')
      expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
    } finally {
      if (originalScroll) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll)
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  it.each(['re-apply', 'discard'])('keeps a stale correction draft after refetch and lets the installer %s it', async (action) => {
    const initial = structuredClone(demoSnapshot)
    const segment = initial.checklist.blocks.flatMap((block) => block.segments).find(({ items }) =>
      items.some(({ title }) => title === 'Roof pitch'),
    )!
    const pitch = segment.items.find(({ title }) => title === 'Roof pitch')!
    const refreshed = structuredClone(initial)
    refreshed.revision++
    refreshed.answers[pitch.id] = {
      ...refreshed.answers[pitch.id], status: 'filled', value: { type: 'text', text: 'Published by colleague' },
    }
    const saved = structuredClone(refreshed)
    saved.revision++
    saved.answers[pitch.id].value = { type: 'text', text: 'My draft' }
    const getSnapshot = vi.spyOn(api, 'getSnapshot').mockResolvedValueOnce(refreshed).mockResolvedValue(saved)
    const review = vi.spyOn(api, 'reviewAnswer')
      .mockRejectedValueOnce(Object.assign(new Error('409 Snapshot changed'), { status: 409 }))
      .mockResolvedValueOnce(saved)
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } })
    const key = keys.snapshot(initial.site.id)
    qc.setQueryData(key, initial)
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/?view=checklist&filter=attention']}>
          <LiveChecklist siteId={initial.site.id} />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const row = within(itemRow('Roof pitch'))
    fireEvent.click(row.getByRole('button', { name: 'Correct' }))
    const draft = row.getByRole('textbox', { name: 'Answer text' }) as HTMLTextAreaElement
    fireEvent.change(draft, { target: { value: 'My draft' } })
    act(() => { qc.setQueryData(key, { ...initial, revision: initial.revision + 1 }) })
    fireEvent.click(row.getByRole('button', { name: 'Save correction' }))

    expect(await row.findByText('This answer changed while you were editing')).toBeTruthy()
    expect(getSnapshot).toHaveBeenCalledTimes(1)
    expect(row.getByText('Published by colleague')).toBeTruthy()
    expect(draft.value).toBe('My draft')
    expect(review.mock.calls[0][3]).toBe(initial.revision)

    if (action === 're-apply') {
      fireEvent.click(row.getByRole('button', { name: 'Re-apply correction' }))
      await waitFor(() => expect(review.mock.calls[1][3]).toBe(refreshed.revision))
      expect(review.mock.calls[1][2]).toMatchObject({ action: 'correct', value: { text: 'My draft' } })
    } else {
      fireEvent.click(row.getByRole('button', { name: 'Discard draft' }))
      expect(row.queryByRole('textbox')).toBeNull()
      expect(row.getByText('Published by colleague')).toBeTruthy()
      expect(review).toHaveBeenCalledTimes(1)
    }
  })

  it('displays correction history and moves original citations into collapsed copilot details', () => {
    const snap = structuredClone(demoSnapshot)
    const original = snap.answers[meterId]
    const at = '2026-11-28T15:30:00Z'
    snap.answers[meterId] = {
      ...original,
      review: 'corrected',
      status: 'filled',
      value: { type: 'radio', partId: 'new' },
      history: [
        { by: 'copilot', value: original.value, at, revision: 1 },
        { by: 'professional', value: { type: 'radio', partId: 'new' }, at, revision: 2 },
      ],
    }
    const segment = isolatedMeterSegment(snap)
    const item = segment.items[0]
    if (item.type !== 'Radio') throw new Error('Expected radio item')
    item.parts.push({ ...item.parts[0], id: 'new', text: 'Verified on site' })
    renderChecklist(snap)
    const row = within(itemRow(meterLabel))
    expect(row.getByText('Verified on site')).toBeTruthy()
    expect(row.getByText(/^Corrected by professional/).querySelector('time')?.dateTime).toBe(at)
    const previous = row.getByText('Previous value (copilot)').parentElement as HTMLDetailsElement
    expect(previous.open).toBe(false)
    expect(within(previous).getByText('Yes')).toBeTruthy()
    expect(within(previous).getByText('Meter cabinet, door open')).toBeTruthy()
    expect(row.queryByText('3 sources')).toBeNull()
  })

})
