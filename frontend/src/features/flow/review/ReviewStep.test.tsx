import { afterEach, describe, expect, it, vi } from 'vitest'
import { act as act_, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { api } from '@/api'
import { keys, useSnapshot } from '@/api/hooks'
import type { Finding, SiteSnapshot } from '@/api/types'
import { demoSnapshot } from '@/api/mock/fixture'
import { ReviewStep } from './ReviewStep'

const motion = vi.hoisted(() => ({ reduced: false }))
const mode = vi.hoisted(() => ({ http: false }))
// `HTTP_MODE` is read when a card renders, so a getter lets one test switch to live data.
vi.mock('@/api/http/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/http/client')>()
  return {
    ...actual,
    get HTTP_MODE() {
      return mode.http
    },
  }
})
vi.mock('motion/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('motion/react')>()),
  useReducedMotion: () => motion.reduced,
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  motion.reduced = false
  mode.http = false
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
  const view = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <Live siteId={snapshot.site.id} />
        <Probe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...view, qc }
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
    fireEvent.click(screen.getByRole('button', { name: '← Previous' }))
    fireEvent.click(screen.getByRole('button', { name: '← Previous' }))
    fireEvent.click(screen.getByRole('button', { name: '← Previous' }))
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

  describe('a decision is made on what was reviewed (4)', () => {
    const bump = (qc: QueryClient, revision: number) =>
      qc.setQueryData(keys.snapshot('site-demo'), { ...clone(), revision })

    it('keeps the note, says the finding changed and needs a second confirm with the new revision', async () => {
      const { qc } = renderReview(clone(), '/sites/site-demo/review?f=fnd-asbestos')
      const revision = clone().revision
      fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
      fireEvent.change(screen.getByLabelText('How was this resolved?'), { target: { value: 'Lab result: asbestos-free.' } })
      const act = vi.spyOn(api, 'actOnFinding').mockResolvedValue(withState(clone(), 'fnd-asbestos', 'accepted'))

      act_(() => bump(qc, revision + 1))
      expect(await screen.findByText('This finding changed while you were writing. Review it again.')).toBeTruthy()
      expect((screen.getByLabelText('How was this resolved?') as HTMLTextAreaElement).value).toBe('Lab result: asbestos-free.')

      fireEvent.click(screen.getByRole('button', { name: 'Confirm again' }))
      expect(act).not.toHaveBeenCalled()
      expect(screen.queryByText(/changed while you were writing/)).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
      await waitFor(() => expect(act).toHaveBeenCalledTimes(1))
      expect(act.mock.calls[0][3]).toBe(revision + 1)
    })

    it('also guards a dismissal', async () => {
      const { qc } = renderReview(clone(), '/sites/site-demo/review?f=fnd-penetration')
      const revision = clone().revision
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
      fireEvent.change(screen.getByLabelText('Why does this not apply?'), { target: { value: 'Already measured.' } })
      const act = vi.spyOn(api, 'actOnFinding').mockResolvedValue(withState(clone(), 'fnd-penetration', 'dismissed'))
      act_(() => bump(qc, revision + 1))
      fireEvent.click(await screen.findByRole('button', { name: 'Confirm again' }))
      expect(act).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Confirm dismiss' }))
      await waitFor(() => expect(act).toHaveBeenCalledTimes(1))
      expect(act.mock.calls[0][3]).toBe(revision + 1)
    })

    it('clears the note when switching between Resolve and Dismiss', () => {
      renderReview(clone(), '/sites/site-demo/review?f=fnd-asbestos')
      fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
      fireEvent.change(screen.getByLabelText('How was this resolved?'), { target: { value: 'Written for resolve.' } })
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
      expect((screen.getByLabelText('Why does this not apply?') as HTMLTextAreaElement).value).toBe('')
      fireEvent.change(screen.getByLabelText('Why does this not apply?'), { target: { value: 'Written for dismiss.' } })
      fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
      expect((screen.getByLabelText('How was this resolved?') as HTMLTextAreaElement).value).toBe('')
    })
  })

  describe('"I don\'t know" is not progress (8)', () => {
    const unknownAnswer = () => {
      const after = clone()
      after.revision += 1
      after.clarifications = after.clarifications.map((c) => (c.id === 'clr-main-fuse' ? { ...c, state: 'unknown' as const } : c))
      return after
    }

    it('says "Marked as unknown" and stays on the finding while the snapshot still shows it open', async () => {
      const after = unknownAnswer()
      vi.spyOn(api, 'getSnapshot').mockResolvedValue(after)
      const answer = vi.spyOn(api, 'answerClarification').mockResolvedValue(after)
      renderReview(clone(), '/sites/site-demo/review?f=fnd-main-fuse')
      fireEvent.click(screen.getByLabelText('I don’t know'))
      fireEvent.click(screen.getByRole('button', { name: 'Save answer' }))
      await waitFor(() => expect(answer).toHaveBeenCalledWith('site-demo', 'clr-main-fuse', 'unknown'))
      expect(await screen.findByText('Marked as unknown.')).toBeTruthy()
      expect(screen.getByText('Decided')).toBeTruthy()
      await new Promise((resolve) => setTimeout(resolve, 1500))
      expect(screen.getByText('Marked as unknown.')).toBeTruthy()
      expect(heading()).toBe(clone().findings.find((f) => f.id === 'fnd-main-fuse')!.title)
      // Next, now the one primary, moves on.
      expect(document.querySelectorAll('button[data-variant="primary"]').length).toBe(1)
      fireEvent.click(screen.getByRole('button', { name: 'Next →' }))
      expect(screen.queryByText('Marked as unknown.')).toBeNull()
    }, 10_000)

    it('advances once the returned snapshot shows the finding closed', async () => {
      const after = unknownAnswer()
      after.findings = after.findings.map((f) => (f.id === 'fnd-main-fuse' ? { ...f, state: 'resolved' as const } : f))
      vi.spyOn(api, 'getSnapshot').mockResolvedValue(after)
      vi.spyOn(api, 'answerClarification').mockResolvedValue(after)
      renderReview(clone(), '/sites/site-demo/review?f=fnd-main-fuse')
      fireEvent.click(screen.getByLabelText('I don’t know'))
      fireEvent.click(screen.getByRole('button', { name: 'Save answer' }))
      expect(await screen.findByText('Marked as unknown.')).toBeTruthy()
      await waitFor(() => expect(screen.queryByText('Marked as unknown.')).toBeNull(), { timeout: 3000 })
    })

    it('words an unknown homeowner answer as unknown, not as an answer', () => {
      const snapshot = clone()
      snapshot.clarifications = snapshot.clarifications.map((c) => (c.id === 'clr-hp-photo' ? { ...c, state: 'unknown' as const } : c))
      renderReview(snapshot, '/sites/site-demo/review?f=fnd-hp-photo')
      expect(screen.getByText('Marked as unknown by the homeowner.')).toBeTruthy()
      expect(screen.queryByText('The homeowner answered.')).toBeNull()
    })
  })

  describe('more sources (9)', () => {
    it('lists every remaining citation, each opening the drawer at its own place', () => {
      const snapshot = clone()
      const meter = snapshot.findings.find((f) => f.id === 'fnd-meter')!
      meter.evidence = [
        { evidenceId: 'video-01', sourceKind: 'seen', tSeconds: 35 },
        { evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex: 10 },
        { evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex: 20 },
        { evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex: 30 },
        { evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex: 40 },
      ]
      renderReview(snapshot, '/sites/site-demo/review?f=fnd-meter')
      fireEvent.click(screen.getByRole('button', { name: '2 more sources' }))
      const list = screen.getByRole('list', { name: 'More sources' })
      const sources = within(list).getAllByRole('button')
      expect(sources.length).toBe(2)
      fireEvent.click(sources[1])
      expect(decodeURIComponent(screen.getByTestId('loc').textContent!)).toContain('sel=evidence:transcript-1:s40')
    })
  })

  describe('Ask homeowner in live mode (10)', () => {
    it('is not offered without an open homeowner request; the professional step is', () => {
      mode.http = true
      const snapshot = clone()
      snapshot.clarifications = snapshot.clarifications.filter((c) => c.respondent !== 'homeowner')
      renderReview(snapshot, '/sites/site-demo/review?f=fnd-hp-photo')
      expect(screen.queryByRole('button', { name: 'Ask homeowner' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy()
    })

    it('does not create a request that the backend cannot store, only the invite for an open one', async () => {
      mode.http = true
      const snapshot = clone()
      expect(snapshot.clarifications.find((c) => c.id === 'clr-hp-photo')?.state).toBe('open')
      const act = vi.spyOn(api, 'actOnFinding')
      vi.spyOn(api, 'createInvitation').mockResolvedValue({
        token: 't', siteId: 'site-demo', url: 'http://localhost/invite/t', expiresAt: '2030-01-01T00:00:00Z',
      })
      renderReview(snapshot, '/sites/site-demo/review?f=fnd-hp-photo')
      fireEvent.click(screen.getByRole('button', { name: 'Ask homeowner' }))
      expect(await screen.findByText('http://localhost/invite/t')).toBeTruthy()
      expect(act).not.toHaveBeenCalled()
      expect(screen.queryByText('Open it in a normal window of the same browser.')).toBeNull()
    })

    it('shows Fix answer where the consultant can act', () => {
      mode.http = true
      renderReview(clone(), '/sites/site-demo/review?f=fnd-meter')
      expect(screen.getByRole('button', { name: 'Fix answer' })).toBeTruthy()
    })
  })

  describe('one Next (14)', () => {
    it('has no arrow buttons: Next is the footer, Previous a quiet link, and ←/→ still move', () => {
      renderReview(clone(), '/sites/site-demo/review?f=fnd-meter')
      expect(screen.queryByRole('button', { name: 'Next finding' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Previous finding' })).toBeNull()
      expect(screen.getAllByRole('button', { name: /^Next/ }).length).toBe(1)
      expect(screen.getByRole('button', { name: '← Previous' }).getAttribute('data-variant')).toBe('link')
    })

    it('hides Previous on the first finding', () => {
      renderReview()
      expect(screen.queryByRole('button', { name: '← Previous' })).toBeNull()
    })

    it('keeps exactly one primary in every decision state', async () => {
      motion.reduced = true
      const primaries = () => document.querySelectorAll('button[data-variant="primary"]').length
      const { qc } = renderReview(clone(), '/sites/site-demo/review?f=fnd-asbestos')
      expect(primaries()).toBe(1)
      fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
      expect(primaries()).toBe(1)
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
      expect(primaries()).toBe(1)
      fireEvent.change(screen.getByLabelText('Why does this not apply?'), { target: { value: 'x' } })
      act_(() => qc.setQueryData(keys.snapshot('site-demo'), { ...clone(), revision: clone().revision + 1 }))
      await screen.findByText(/changed while you were writing/)
      expect(primaries()).toBe(1)
      decide('fnd-asbestos', 'dismissed')
      fireEvent.click(screen.getByRole('button', { name: 'Confirm again' }))
      fireEvent.click(screen.getByRole('button', { name: 'Confirm dismiss' }))
      await screen.findByText(/^Dismissed\./)
      expect(primaries()).toBe(1)
      expect(screen.getByRole('button', { name: 'Next →' }).getAttribute('data-variant')).toBe('primary')
    })
  })

  describe('focus after a decision (15)', () => {
    it('moves focus to the outcome line, then to the next finding title when the card goes', async () => {
      decide('fnd-penetration', 'accepted')
      renderReview(clone(), '/sites/site-demo/review?f=fnd-penetration')
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
      const outcome = await screen.findByText('Confirmed.')
      await waitFor(() => expect(document.activeElement).toBe(outcome))
      await waitFor(() => expect(screen.queryByText('Confirmed.')).toBeNull(), { timeout: 3000 })
      await waitFor(() => {
        const title = screen.getByRole('heading', { level: 2 })
        expect(title.textContent).not.toBe('Wall penetration marks need matching')
        expect(title.getAttribute('tabindex')).toBe('-1')
        expect(document.activeElement).toBe(title)
      })
    })

    it('keeps focus on the outcome line while the card stays (reduced motion)', async () => {
      motion.reduced = true
      decide('fnd-penetration', 'accepted')
      renderReview(clone(), '/sites/site-demo/review?f=fnd-penetration')
      fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
      const outcome = await screen.findByText('Confirmed.')
      await waitFor(() => expect(document.activeElement).toBe(outcome))
    })

    it('does not take focus when the user moved with Next', () => {
      renderReview(clone(), '/sites/site-demo/review?f=fnd-meter')
      const next = screen.getByRole('button', { name: 'Next →' })
      next.focus()
      fireEvent.click(next)
      expect(document.activeElement).toBe(next)
    })
  })
})
