import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { api } from '@/api'
import { keys, useSnapshot } from '@/api/hooks'
import type { Finding, SiteSnapshot } from '@/api/types'
import { demoSnapshot } from '@/api/mock/fixture'
import { ReviewStep } from './ReviewStep'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: () => motion.reduced,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  motion.reduced = false
})

const clone = () => structuredClone(demoSnapshot) as SiteSnapshot

function Probe() {
  const location = useLocation()
  return <div data-testid="loc">{location.pathname + location.search}</div>
}

function Live({ siteId }: { siteId: string }) {
  const { data } = useSnapshot(siteId)
  return data ? <ReviewStep snapshot={data} /> : null
}

function renderReview(snapshot = clone(), url = '/sites/site-demo/review') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  qc.setQueryData(keys.snapshot(snapshot.site.id), snapshot)
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <Live siteId={snapshot.site.id} />
        <Probe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const heading = () => screen.getByRole('heading', { level: 2 }).textContent
const withState = (snapshot: SiteSnapshot, id: string, state: Finding['state']): SiteSnapshot => ({
  ...snapshot,
  revision: snapshot.revision + 1,
  findings: snapshot.findings.map((f) => (f.id === id ? { ...f, state, resolution: { by: 'professional', at: 'now', note: 'ok' } } : f)),
})

/** The mock API is stateful; pin what the server answers after the decision, including the refetch. */
function decide(id: string, state: Finding['state']) {
  const after = withState(clone(), id, state)
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(after)
  return vi.spyOn(api, 'actOnFinding').mockResolvedValue(after)
}

describe('ReviewStep', () => {
  it('says what to do and how many findings block planning', () => {
    renderReview()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Check what the copilot found')
    expect(screen.getByText('7 things to check. 3 block planning.')).toBeTruthy()
    expect(screen.getByText('1 of 7')).toBeTruthy()
  })

  it('shows blockers first even when the copilot listed them later', () => {
    const snapshot = clone()
    snapshot.findings = [...snapshot.findings].reverse()
    renderReview(snapshot)
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      seen.push(heading()!)
      fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
    }
    const titles = Object.fromEntries(clone().findings.map((f) => [f.id, f.title]))
    expect(new Set(seen.slice(0, 3))).toEqual(new Set([titles['fnd-asbestos'], titles['fnd-meter'], titles['fnd-main-fuse']]))
    expect(seen[3]).not.toBe(seen[2])
    // A blocker is marked in words; a non-blocker is not.
    fireEvent.click(screen.getByRole('button', { name: 'Previous finding' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous finding' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous finding' }))
    expect(screen.getByText('Blocks planning')).toBeTruthy()
  })

  it('keeps the current finding in the URL and reads it back on reload', () => {
    renderReview(clone(), '/sites/site-demo/review?f=fnd-meter')
    expect(heading()).toBe('Old cabinet fittings challenge the reuse plan')
    expect(screen.getByText('2 of 7')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
    expect(screen.getByTestId('loc').textContent).toContain('f=fnd-main-fuse')
  })

  it('moves with the arrow keys', () => {
    renderReview()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.getByText('2 of 7')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(screen.getByText('1 of 7')).toBeTruthy()
  })

  it('does not resolve a blocker without a note', async () => {
    const act = vi.spyOn(api, 'actOnFinding')
    renderReview(clone(), '/sites/site-demo/review?f=fnd-asbestos')
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    expect(act).not.toHaveBeenCalled()
    const note = screen.getByLabelText('How was this resolved?')
    const resolve = screen.getByRole('button', { name: 'Resolve' }) as HTMLButtonElement
    expect(resolve.disabled).toBe(true)
    fireEvent.click(resolve)
    expect(act).not.toHaveBeenCalled()

    act.mockResolvedValueOnce(withState(clone(), 'fnd-asbestos', 'accepted'))
    fireEvent.change(note, { target: { value: 'Lab result: asbestos-free.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    await waitFor(() => expect(act).toHaveBeenCalledTimes(1))
    expect(act.mock.calls[0][1]).toBe('fnd-asbestos')
    expect(act.mock.calls[0][2]).toEqual({ action: 'accept', note: 'Lab result: asbestos-free.' })
    expect(await screen.findByText(/^Resolved\./)).toBeTruthy()
  })

  it('confirms a non-blocker in one click, shows the outcome, then moves to the next open finding', async () => {
    const act = decide('fnd-penetration', 'accepted')
    renderReview(clone(), '/sites/site-demo/review?f=fnd-penetration')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(act).toHaveBeenCalledWith('site-demo', 'fnd-penetration', { action: 'accept' }, expect.any(Number)))
    expect(await screen.findByText('Confirmed.')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('Confirmed.')).toBeNull(), { timeout: 3000 })
    expect(heading()).not.toBe('Wall penetration marks need matching')
  })

  it('keeps the outcome on screen when the URL did not name the finding yet', async () => {
    motion.reduced = true
    decide('fnd-asbestos', 'accepted')
    renderReview(clone(), '/sites/site-demo/review')
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    fireEvent.change(screen.getByLabelText('How was this resolved?'), { target: { value: 'Lab result: asbestos-free.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    expect(await screen.findByText(/^Resolved\./)).toBeTruthy()
  })

  it('has one blue primary: the footer is secondary until the card was decided, and primary after', async () => {
    motion.reduced = true
    decide('fnd-penetration', 'accepted')
    renderReview(clone(), '/sites/site-demo/review?f=fnd-penetration')
    expect(screen.getByRole('button', { name: 'Confirm' }).getAttribute('data-variant')).toBe('primary')
    expect(screen.getByRole('button', { name: 'Next →' }).getAttribute('data-variant')).toBe('secondary')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await screen.findByText('Confirmed.')
    expect(screen.getByRole('button', { name: 'Next →' }).getAttribute('data-variant')).toBe('primary')
    expect(document.querySelectorAll('button[data-variant="primary"]').length).toBe(1)
  })

  it('does not advance by itself with reduced motion; Next does', async () => {
    motion.reduced = true
    decide('fnd-penetration', 'accepted')
    renderReview(clone(), '/sites/site-demo/review?f=fnd-penetration')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('Confirmed.')).toBeTruthy()
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(screen.getByText('Confirmed.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
    expect(screen.queryByText('Confirmed.')).toBeNull()
  }, 10_000)

  it('requires a reason to dismiss', async () => {
    const act = vi.spyOn(api, 'actOnFinding').mockResolvedValueOnce(withState(clone(), 'fnd-penetration', 'dismissed'))
    renderReview(clone(), '/sites/site-demo/review?f=fnd-penetration')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    const confirm = screen.getByRole('button', { name: 'Confirm dismiss' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Why does this not apply?'), { target: { value: 'Already measured on site.' } })
    fireEvent.click(confirm)
    await waitFor(() => expect(act).toHaveBeenCalled())
    expect(act.mock.calls[0][2]).toEqual({ action: 'dismiss', note: 'Already measured on site.' })
  })

  it('offers at most three actions on any card', () => {
    const snapshot = clone()
    for (const finding of snapshot.findings) {
      renderReview(snapshot, `/sites/site-demo/review?f=${finding.id}`)
      const actions = screen.getByTestId('finding-actions')
      expect(within(actions).getAllByRole('button').length, finding.id).toBeLessThanOrEqual(3)
      cleanup()
    }
  })

  it('offers Ask homeowner when the homeowner acts, with the invite link and the mock-mode hint', async () => {
    vi.spyOn(api, 'createInvitation').mockResolvedValue({
      token: 't', siteId: 'site-demo', url: 'http://localhost/invite/t', expiresAt: '2030-01-01T00:00:00Z',
    })
    renderReview(clone(), '/sites/site-demo/review?f=fnd-hp-photo')
    expect(screen.queryByRole('button', { name: 'Fix answer' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ask homeowner' }))
    expect(await screen.findByText('http://localhost/invite/t')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy()
    expect(screen.getByText('Open it in a normal window of the same browser.')).toBeTruthy()
  })

  it('offers Fix answer with only the permitted options when the consultant acts', () => {
    renderReview(clone(), '/sites/site-demo/review?f=fnd-meter')
    expect(screen.queryByRole('button', { name: 'Ask homeowner' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Fix answer' }))
    const form = screen.getByRole('form', { name: /Fix answer/ })
    const options = within(form).getAllByRole('radio')
    expect(options.length).toBeGreaterThan(1)
  })

  it('shows the typed answer form for a professional clarification in place of the secondary action', async () => {
    const answer = vi.spyOn(api, 'answerClarification').mockResolvedValueOnce(clone())
    renderReview(clone(), '/sites/site-demo/review?f=fnd-main-fuse')
    expect(screen.getByText(/verified per-phase main fuse rating/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ask homeowner' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Fix answer' })).toBeNull()
    const input = screen.getByRole('spinbutton') as HTMLInputElement
    const save = screen.getByRole('button', { name: 'Save answer' }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.change(input, { target: { value: '35' } })
    fireEvent.click(save)
    await waitFor(() => expect(answer).toHaveBeenCalledWith('site-demo', 'clr-main-fuse', '35'))
  })

  it('shows the real still time next to the cited time on a video citation', () => {
    const snapshot = clone()
    const video = snapshot.evidence.find((e) => e.id === 'video-01')!
    video.keyframes = [{ tSeconds: 12, url: '/a.jpg', evidenceId: 'photo-a' }, { tSeconds: 42, url: '/b.jpg', evidenceId: 'photo-b' }]
    const meter = snapshot.findings.find((f) => f.id === 'fnd-meter')!
    meter.evidence = [{ evidenceId: 'video-01', sourceKind: 'seen', tSeconds: 35 }]
    renderReview(snapshot, '/sites/site-demo/review?f=fnd-meter')
    expect(screen.getByText('Still at 0:42 · cited at 0:35')).toBeTruthy()
  })

  it('opens the evidence drawer from a quote and closes it with Escape', () => {
    renderReview(clone(), '/sites/site-demo/review?f=fnd-meter')
    fireEvent.click(screen.getByRole('button', { name: /Everything was done new with the renovation/ }))
    const dialog = screen.getByRole('dialog')
    expect(screen.getByTestId('loc').textContent).toContain('sel=evidence')
    expect(within(dialog).getAllByText(/Speaker/).length).toBeGreaterThan(1)
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says nothing is left, offers the checklist and lists closed findings read-only', () => {
    let snapshot = clone()
    for (const finding of snapshot.findings) snapshot = withState(snapshot, finding.id, 'accepted')
    renderReview(snapshot)
    expect(screen.getAllByText('Nothing left to decide.').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Continue to checklist →' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show 7 closed' }))
    expect(screen.getAllByText(/^Confirmed/).length).toBe(7)
    expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull()
  })

  it('turns the primary into Continue to checklist on the last open finding', () => {
    renderReview(clone(), '/sites/site-demo/review?f=fnd-meter-glare')
    expect(screen.getByText('7 of 7')).toBeTruthy()
    // Undecided: the card's own action is the primary, so Continue waits as a secondary.
    expect(screen.getByRole('button', { name: 'Continue to checklist →' }).getAttribute('data-variant')).toBe('secondary')
  })
})
