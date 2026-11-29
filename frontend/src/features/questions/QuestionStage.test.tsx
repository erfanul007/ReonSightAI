import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { keys, useSnapshot } from '@/api/hooks'
import type { Clarification, ClarificationControl, FindingCommand, SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { stageItems } from './model'
import { QuestionStage } from './QuestionStage'
import { resetQuestionSessions } from './session'
import { UpNext } from './UpNext'

const SITE = 'site-demo'
const IDK = /I don.t know/

const question = (id: string, control: ClarificationControl, q = `Question ${id}?`): Clarification => ({
  id,
  findingId: null,
  question: q,
  control,
  respondent: 'professional',
  state: 'open',
})

/** The seed visit plus one professional question per control kind, in an order the stage must fix. */
function snapshotWith(extra: Clarification[] = [], opts: { blockers?: boolean } = {}): SiteSnapshot {
  const s = structuredClone(seedSnapshot)
  s.clarifications.unshift(...extra) // questions first in the array: blockers must still lead
  if (opts.blockers === false) s.findings = s.findings.map((f) => ({ ...f, state: f.blocksReadiness ? 'accepted' : f.state }))
  return s
}

let current: SiteSnapshot

/** The stage as the site page uses it: fed by useSnapshot, so mutations and refetches flow back in. */
function Harness({ onAllDone }: { onAllDone?: () => void }) {
  const { data } = useSnapshot(SITE)
  if (!data) return null
  return (
    <>
      <QuestionStage siteId={SITE} snapshot={data} onAllDone={onAllDone} />
      <UpNext snapshot={data} />
    </>
  )
}

function renderStage(snapshot: SiteSnapshot, onAllDone?: () => void) {
  current = snapshot
  vi.spyOn(api, 'getSnapshot').mockImplementation(async () => structuredClone(current))
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } } })
  qc.setQueryData(keys.snapshot(SITE), structuredClone(snapshot))
  return render(
    <QueryClientProvider client={qc}>
      <MotionConfig reducedMotion="always">
        <Harness onAllDone={onAllDone} />
      </MotionConfig>
    </QueryClientProvider>,
  )
}

/** Applies a finding command to the test snapshot the way the API would, and returns it. */
function mockFindingApi() {
  return vi.spyOn(api, 'actOnFinding').mockImplementation(async (_site, findingId, cmd: FindingCommand) => {
    const next = structuredClone(current)
    next.revision += 1
    const f = next.findings.find((x) => x.id === findingId)!
    if (cmd.action === 'request_evidence') next.clarifications.push({ ...cmd.clarification, id: `clr-${next.revision}`, state: 'open' })
    else f.state = cmd.action === 'accept' ? 'accepted' : 'dismissed'
    current = next
    return structuredClone(next)
  })
}

function mockAnswerApi() {
  return vi.spyOn(api, 'answerClarification').mockImplementation(async (_site, id, answer) => {
    const next = structuredClone(current)
    next.revision += 1
    const c = next.clarifications.find((x) => x.id === id)!
    c.state = answer === 'unknown' ? 'unknown' : 'answered'
    c.answer = answer === 'unknown' ? undefined : answer
    current = next
    return structuredClone(next)
  })
}

const stage = () => screen.getByRole('region', { name: 'What needs you' })
const title = () => within(stage()).getByRole('heading', { level: 2 })
const press = (key: string) => fireEvent.keyDown(document.body, { key })

beforeEach(() => resetQuestionSessions())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('QuestionStage', () => {
  it('puts blocker findings first, then professional questions; homeowner requests are not asked here', () => {
    const s = snapshotWith([question('clr-pro', { type: 'text' })])
    expect(stageItems(s).map((i) => i.id)).toEqual(['fnd-asbestos', 'fnd-meter', 'clr-pro'])

    renderStage(s)
    expect(within(stage()).getByText('Question 1 of 3 · blocks planning')).toBeTruthy()
    expect(title().textContent).toBe('Could this be asbestos-containing fibre cement?')
    const rows = within(screen.getByRole('navigation', { name: 'Up next' })).getAllByRole('button')
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Main roof: possible asbestos'),
      expect.stringContaining('Meter cabinet: photo and statement disagree'),
      expect.stringContaining('Question clr-pro?'),
    ])
    expect(rows[0].getAttribute('aria-current')).toBe('step')
    expect(screen.getByText('Homeowner can send it')).toBeTruthy()
  })

  it('shows a conflict as a split: the photo and what was said, with its speaker and time', async () => {
    renderStage(snapshotWith())
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Up next' })).getAllByRole('button')[1])
    expect(await screen.findByText('Which is right about the meter cabinet?')).toBeTruthy()
    expect(within(stage()).getByText(/photo vs. what was said/)).toBeTruthy()
    expect(within(stage()).getByRole('img')).toBeTruthy()
    expect(within(stage()).getByText(/Said · /)).toBeTruthy()
    expect(within(stage()).getByText('Doesn’t match')).toBeTruthy()
  })

  it.each([
    ['choice', { type: 'choice', options: ['Renewed', 'Original', 'Not visible'] }],
    ['number', { type: 'number', unit: 'A' }],
    ['upload', { type: 'upload', accept: 'photo' }],
    ['text', { type: 'text' }],
  ] as const)('renders the %s control with "I don\'t know"', (kind, control) => {
    renderStage(snapshotWith([question('clr-x', control as ClarificationControl)], { blockers: false }))
    expect(title().textContent).toBe('Question clr-x?')
    const s = within(stage())
    if (kind === 'choice') expect(s.getAllByRole('radio').map((r) => r.textContent)).toEqual(['1Renewed', '2Original', '3Not visible'])
    if (kind === 'number') {
      expect(s.getByLabelText('Your answer, in A')).toBeTruthy()
      expect(s.getByText('A')).toBeTruthy()
    }
    if (kind === 'upload') expect((s.getByLabelText(/Add a photo/) as HTMLInputElement).accept).toBe('image/*')
    if (kind === 'text') expect(s.getByLabelText('Your answer').tagName).toBe('TEXTAREA')
    expect(s.getByRole('button', { name: IDK })).toBeTruthy()
  })

  it('"I don\'t know" is on every blocker and skips without deciding', async () => {
    const act = mockFindingApi()
    renderStage(snapshotWith())
    fireEvent.click(within(stage()).getByRole('button', { name: IDK }))
    expect(await screen.findByText('Which is right about the meter cabinet?')).toBeTruthy()
    expect(act).not.toHaveBeenCalled()
    expect(within(screen.getByRole('navigation', { name: 'Up next' })).getByText('Left open')).toBeTruthy()
  })

  it('"I don\'t know" answers a clarification with \'unknown\'', async () => {
    const answer = mockAnswerApi()
    const onAllDone = vi.fn()
    renderStage(snapshotWith([question('clr-n', { type: 'number', unit: 'A' })], { blockers: false }), onAllDone)
    fireEvent.click(within(stage()).getByRole('button', { name: IDK }))
    await waitFor(() => expect(answer).toHaveBeenCalledWith(SITE, 'clr-n', 'unknown'))
    await waitFor(() => expect(onAllDone).toHaveBeenCalled())
  })

  it('saves a number with its unit and moves on', async () => {
    const answer = mockAnswerApi()
    renderStage(snapshotWith([question('clr-a', { type: 'number', unit: 'A' }), question('clr-b', { type: 'text' })], { blockers: false }))
    const input = within(stage()).getByLabelText('Your answer, in A')
    fireEvent.change(input, { target: { value: '63' } })
    fireEvent.click(within(stage()).getByRole('button', { name: 'Save 63 A' }))
    await waitFor(() => expect(answer).toHaveBeenCalledWith(SITE, 'clr-a', '63'))
    expect(await screen.findByText('Question clr-b?')).toBeTruthy()
    expect(screen.getByRole('status', { hidden: true }).textContent).toContain('Saved')
  })

  it('dismissing a blocker needs a note', async () => {
    const act = mockFindingApi()
    renderStage(snapshotWith())
    fireEvent.click(within(stage()).getByRole('button', { name: /I checked/ }))
    const save = within(stage()).getByRole('button', { name: /Save: it.s fine/ }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
    fireEvent.click(save)
    expect(act).not.toHaveBeenCalled()

    fireEvent.change(within(stage()).getByLabelText(/What did you check/), { target: { value: 'Label says asbestos-free, 1998' } })
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    await waitFor(() =>
      expect(act).toHaveBeenCalledWith(SITE, 'fnd-asbestos', { action: 'dismiss', note: 'Checked: Label says asbestos-free, 1998' }, 1),
    )
    expect(await screen.findByText('Which is right about the meter cabinet?')).toBeTruthy()
  })

  it('keyboard: 1–3 pick an action, Enter submits; "Ask the homeowner" sends a safe photo request', async () => {
    const act = mockFindingApi()
    renderStage(snapshotWith())
    press('1')
    expect(document.activeElement?.textContent).toContain('Book an inspection')
    press('2')
    expect(document.activeElement?.textContent).toContain('I checked')
    press('3')
    expect(document.activeElement?.textContent).toContain('Ask the homeowner')
    press('Enter')
    await waitFor(() => expect(act).toHaveBeenCalledTimes(1))
    const [, findingId, cmd] = act.mock.calls[0]
    expect(findingId).toBe('fnd-asbestos')
    expect(cmd).toMatchObject({
      action: 'request_evidence',
      clarification: { respondent: 'homeowner', control: { type: 'upload', accept: 'photo' }, findingId: 'fnd-asbestos' },
    })
    expect(cmd.action === 'request_evidence' && cmd.clarification.example).toMatch(/don.t climb/)
    // Waiting on the homeowner now: the stage moves on, the row says so.
    expect(await screen.findByText('Which is right about the meter cabinet?')).toBeTruthy()
    expect(within(screen.getByRole('navigation', { name: 'Up next' })).getByText('Asked')).toBeTruthy()
  })

  it('keyboard: digits pick a choice option and Enter saves it', async () => {
    const answer = mockAnswerApi()
    renderStage(snapshotWith([question('clr-c', { type: 'choice', options: ['Yes', 'No', 'Partly'] })], { blockers: false }))
    press('2')
    expect(screen.getByRole('radio', { name: /No/ }).getAttribute('aria-checked')).toBe('true')
    press('Enter')
    await waitFor(() => expect(answer).toHaveBeenCalledWith(SITE, 'clr-c', 'No'))
  })

  it('keys do nothing while typing in a field', () => {
    const act = mockFindingApi()
    renderStage(snapshotWith())
    fireEvent.click(within(stage()).getByRole('button', { name: /I checked/ }))
    const note = within(stage()).getByLabelText(/What did you check/)
    note.focus()
    fireEvent.keyDown(note, { key: '1' })
    fireEvent.keyDown(note, { key: '3' })
    expect(document.activeElement).toBe(note)
    expect(act).not.toHaveBeenCalled()
  })

  it('on a revision conflict it refetches and says the visit changed, then keeps going', async () => {
    vi.spyOn(api, 'actOnFinding').mockRejectedValue(new Error('409 Snapshot changed. Expected revision 1, found 2.'))
    renderStage(snapshotWith())
    const fetches = vi.mocked(api.getSnapshot).mock.calls.length
    fireEvent.click(within(stage()).getByRole('button', { name: /Book an inspection/ }))
    expect(await screen.findByText('The visit changed, here is the latest.')).toBeTruthy()
    await waitFor(() => expect(vi.mocked(api.getSnapshot).mock.calls.length).toBeGreaterThan(fetches))
    expect(title().textContent).toBe('Could this be asbestos-containing fibre cement?')
    expect((within(stage()).getByRole('button', { name: /Book an inspection/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('shows a save error inline and retries', async () => {
    const real = mockFindingApi()
    const impl = real.getMockImplementation()!
    real.mockRejectedValueOnce(new Error('500 The server is unavailable.')).mockImplementation(impl)
    renderStage(snapshotWith())
    fireEvent.click(within(stage()).getByRole('button', { name: /Book an inspection/ }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Not saved.')
    expect(alert.textContent).toContain('The server is unavailable.')
    await act(async () => fireEvent.click(within(alert).getByRole('button', { name: /Retry/ })))
    await waitFor(() => expect(real).toHaveBeenCalledTimes(2))
    expect(real.mock.calls[1][2]).toMatchObject({ action: 'accept', note: expect.stringContaining('Inspection booked') })
    expect(await screen.findByText('Which is right about the meter cabinet?')).toBeTruthy()
  })

  it('calls onAllDone when nothing is left', async () => {
    const onAllDone = vi.fn()
    renderStage(snapshotWith([], { blockers: false }), onAllDone)
    expect(screen.getByText('Nothing else needs you.')).toBeTruthy()
    await waitFor(() => expect(onAllDone).toHaveBeenCalledTimes(1))
  })
})
