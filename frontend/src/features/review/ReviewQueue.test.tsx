import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { seedSnapshot as demoSnapshot } from '@/test/seedSnapshot'
import { api } from '@/api'
import { keys, useSnapshot } from '@/api/hooks'
import { demoSnapshot as mockSnapshot, FUSE_CLARIFICATION, FUSE_FINDING } from '@/api/mock/fixture'
import { ReviewQueue } from './ReviewQueue'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function LocationProbe() {
  const loc = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <div data-testid="loc">{loc.pathname + loc.search}</div>
      <button onClick={() => navigate(-1)}>History back</button>
    </>
  )
}

function LiveReview({ siteId }: { siteId: string }) {
  const { data } = useSnapshot(siteId)
  return data ? <ReviewQueue snapshot={data} /> : null
}

function renderReview(snapshot = structuredClone(demoSnapshot), initialUrl = '/sites/site-demo?view=review', live = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  qc.setQueryData(keys.snapshot(snapshot.site.id), snapshot)
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialUrl]}>
        {live ? <LiveReview siteId={snapshot.site.id} /> : <ReviewQueue snapshot={snapshot} />}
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

  it('Correct selects the item and opens checklist overview in one history entry', async () => {
    const url = '/sites/site-demo?view=review&area=roof&filter=missing'
    renderReview(structuredClone(demoSnapshot), url)
    const correctBtns = screen.getAllByRole('button', { name: 'Correct' })
    fireEvent.click(correctBtns[0])

    await waitFor(() => {
      const loc = screen.getByTestId('loc').textContent ?? ''
      expect(loc).toContain('view=checklist')
      const params = new URLSearchParams(loc.split('?')[1])
      expect(params.get('sel')).toBe(`item:${demoSnapshot.findings[0].itemIds[0]}`)
      expect(params.get('area')).toBe('overview')
      expect(params.get('filter')).toBe('missing')
    })
    fireEvent.click(screen.getByRole('button', { name: 'History back' }))
    expect(screen.getByTestId('loc').textContent).toBe(url)
  })

  it('requires a resolution note for blocking acceptance and shows it on the closed finding', async () => {
    const finding = demoSnapshot.findings[0]
    const resolved = structuredClone(demoSnapshot)
    const note = 'Roof survey confirmed the marked area is clear.'
    resolved.revision++
    Object.assign(resolved.findings[0], {
      state: 'accepted', resolution: { by: 'professional', at: '2026-11-28T16:00:00Z', note },
    })
    const action = vi.spyOn(api, 'actOnFinding').mockResolvedValue(resolved)
    vi.spyOn(api, 'getSnapshot').mockResolvedValue(resolved)
    renderReview(structuredClone(demoSnapshot), undefined, true)

    const card = within(screen.getByRole('heading', { name: finding.title }).closest('article')!)
    fireEvent.click(card.getByRole('button', { name: 'Accept' }))
    const input = card.getByRole('textbox', { name: 'How was this resolved?' })
    const confirm = card.getByRole('button', { name: 'Confirm accept' }) as HTMLButtonElement
    fireEvent.change(input, { target: { value: '   ' } })
    expect(confirm.disabled).toBe(true)
    expect(action).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: `  ${note}  ` } })
    fireEvent.click(confirm)
    await waitFor(() => expect(action).toHaveBeenCalledWith(demoSnapshot.site.id, finding.id, {
      action: 'accept', note,
    }, demoSnapshot.revision))
    expect((await screen.findByText('Resolved by professional ·')).textContent).toContain(note)
  })

  it.each([
    ['35', 'Save answer', '35 A'],
    ['unknown', 'I don’t know', 'I don’t know'],
  ])('submits a professional fuse clarification as %s and renders the updated snapshot', async (answer, button, label) => {
    const snap = structuredClone(mockSnapshot)
    const fuse = snap.findings.find(({ id }) => id === FUSE_FINDING)!
    const result = structuredClone(snap)
    const clarification = result.clarifications.find(({ id }) => id === FUSE_CLARIFICATION)!
    clarification.state = answer === 'unknown' ? 'unknown' : 'answered'
    if (clarification.state === 'answered') clarification.answer = answer
    result.revision++
    const submit = vi.spyOn(api, 'answerClarification').mockResolvedValue(result)
    vi.spyOn(api, 'getSnapshot').mockResolvedValue(result)
    renderReview(snap, undefined, true)

    const card = within(screen.getByRole('heading', { name: fuse.title }).closest('article')!)
    expect(card.getByText('Professional clarification')).toBeTruthy()
    expect(card.queryByText(/Homeowner request/)).toBeNull()
    expect(card.queryByRole('button', { name: 'Copy invite link' })).toBeNull()
    expect(card.getByText('A', { exact: true })).toBeTruthy()
    if (answer !== 'unknown') fireEvent.change(card.getByRole('spinbutton'), { target: { value: answer } })
    fireEvent.click(card.getByRole('button', { name: button }))
    expect(await card.findByText(label)).toBeTruthy()
    await waitFor(() => expect(submit).toHaveBeenCalledWith(snap.site.id, FUSE_CLARIFICATION, answer))
    expect(card.queryByRole('spinbutton')).toBeNull()
    expect(screen.getByText('Homeowner request:')).toBeTruthy()
  })

  it.each([
    [42, 'Seen in video at 0:42'],
    [35, 'Still at 0:42 · cited 0:35'],
  ])('uses the nearest still for a %d-second spotlight citation', (tSeconds, caption) => {
    const snap = structuredClone(demoSnapshot)
    const video = snap.evidence.find((entry) => entry.kind === 'video')!
    const meter = snap.findings.find((entry) => entry.kind === 'conflict')!
    meter.evidence[0] = { evidenceId: video.id, sourceKind: 'seen', tSeconds }
    renderReview(snap)
    const still = screen.getByRole('button', { name: new RegExp(caption) })
    expect(within(still).getByRole('img').getAttribute('src')).toBe(video.keyframes?.[1].url)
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
