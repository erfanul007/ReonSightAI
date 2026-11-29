import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useSnapshot } from '@/api/hooks'
import { HttpError } from '@/api/http/client'
import type { Clarification, SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { QuestionStage } from './QuestionStage'
import { entryId, questionQueue } from './order'

const fake = vi.hoisted(() => ({
  getSnapshot: vi.fn(),
  actOnFinding: vi.fn(),
  answerClarification: vi.fn(),
  createClarification: vi.fn(),
  draftFollowup: vi.fn(),
  uploadEvidence: vi.fn(),
}))
vi.mock('@/api', () => ({ api: fake }))

const q = (id: string, control: Clarification['control']): Clarification => ({
  id, findingId: null, question: `Question ${id}?`, control, respondent: 'professional', state: 'open',
})
const choice = q('clr-choice', { type: 'choice', options: ['Original', 'Renewed'] })
const number = q('clr-number', { type: 'number', unit: 'A' })
const upload = q('clr-upload', { type: 'upload', accept: 'photo' })
const text = q('clr-text', { type: 'text' })

function snapshotWith(clarifications: Clarification[], findings = seedSnapshot.findings): SiteSnapshot {
  return { ...seedSnapshot, findings, clarifications: [...seedSnapshot.clarifications, ...clarifications] }
}

function Harness({ activeId, onDone = () => {} }: { activeId?: string; onDone?: () => void }) {
  const snapshot = useSnapshot('site-demo').data
  return snapshot ? <QuestionStage snapshot={snapshot} activeId={activeId} onDone={onDone} /> : null
}

function renderStage(snapshot: SiteSnapshot, activeId?: string, onDone?: () => void) {
  fake.getSnapshot.mockResolvedValue(snapshot)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Harness activeId={activeId} onDone={onDone} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  for (const fn of Object.values(fake)) fn.mockReset()
  fake.actOnFinding.mockResolvedValue(seedSnapshot)
  fake.answerClarification.mockResolvedValue(seedSnapshot)
})
afterEach(cleanup)

describe('questionQueue', () => {
  it('puts blockers first, then professional questions, then other findings for the professional', () => {
    const minor = { ...seedSnapshot.findings[0], id: 'fnd-minor', blocksReadiness: false, actor: 'planner' as const }
    const s = snapshotWith([choice], [minor, ...seedSnapshot.findings])
    // fnd-hp-photo (homeowner actor) and the homeowner clarification are not hers.
    expect(questionQueue(s).map(entryId)).toEqual(['fnd-asbestos', 'fnd-meter', 'clr-choice', 'fnd-minor'])
  })
})

describe('QuestionStage', () => {
  it('shows the blocker with its evidence and honest accept copy', async () => {
    renderStage(seedSnapshot)
    expect(await screen.findByText('1 of 2 · Blocks planning')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Possible asbestos-containing fibre cement' })).toBeTruthy()
    expect(screen.getByText('Seen in photo-02')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Accept — still blocks until resolved' }))
    await waitFor(() => expect(fake.actOnFinding).toHaveBeenCalledWith('site-demo', 'fnd-asbestos', { action: 'accept' }, 1))
    expect(await screen.findByText(/still blocks planning until it is resolved/)).toBeTruthy()
  })

  it('requires a note to dismiss', async () => {
    renderStage(seedSnapshot)
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss' }))
    const submit = screen.getByRole('button', { name: 'Dismiss finding' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/Why is this not an issue/), { target: { value: 'Slate, checked on the ladder' } })
    fireEvent.click(submit)
    await waitFor(() =>
      expect(fake.actOnFinding).toHaveBeenCalledWith('site-demo', 'fnd-asbestos', { action: 'dismiss', note: 'Slate, checked on the ladder' }, 1),
    )
  })

  it('asks the homeowner for a photo and drafts the SMS', async () => {
    fake.createClarification.mockResolvedValue({ ...upload, id: 'clr-new', respondent: 'homeowner' })
    fake.draftFollowup.mockResolvedValue({ id: 'fu-1' })
    renderStage(seedSnapshot, 'fnd-meter')
    fireEvent.click(await screen.findByRole('button', { name: 'Ask homeowner' }))
    fireEvent.change(screen.getByLabelText('What should the homeowner photograph?'), { target: { value: 'The type label inside the cabinet door' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create request' }))
    await waitFor(() => expect(fake.draftFollowup).toHaveBeenCalledWith('site-demo', { clarificationIds: ['clr-new'] }))
    expect(fake.createClarification.mock.calls[0][1]).toMatchObject({
      kind: 'request_photo', respondent: 'homeowner', findingId: 'fnd-meter', question: 'The type label inside the cabinet door',
    })
    expect(await screen.findByText(/SMS draft is in the chat/)).toBeTruthy()
  })

  it("leaves a finding open on I don't know and moves to the next", async () => {
    renderStage(seedSnapshot)
    fireEvent.click(await screen.findByRole('button', { name: "I don't know" }))
    expect(await screen.findByRole('heading', { name: 'Meter cabinet: photo and statement disagree' })).toBeTruthy()
    expect(screen.getByText(/Left open/)).toBeTruthy()
    expect(fake.actOnFinding).not.toHaveBeenCalled()
  })

  it('submits a choice', async () => {
    renderStage(snapshotWith([choice]), 'clr-choice')
    fireEvent.click(await screen.findByRole('button', { name: /Renewed/ }))
    await waitFor(() => expect(fake.answerClarification).toHaveBeenCalledWith('site-demo', 'clr-choice', 'Renewed'))
  })

  it('submits a number with its unit', async () => {
    renderStage(snapshotWith([number]), 'clr-number')
    fireEvent.change(await screen.findByLabelText(/^Your answer in A/), { target: { value: '35' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(fake.answerClarification).toHaveBeenCalledWith('site-demo', 'clr-number', '35 A'))
  })

  it('submits free text', async () => {
    renderStage(snapshotWith([text]), 'clr-text')
    fireEvent.change(await screen.findByLabelText('Your answer'), { target: { value: 'Garage wall' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(fake.answerClarification).toHaveBeenCalledWith('site-demo', 'clr-text', 'Garage wall'))
  })

  it('uploads a photo and answers with its evidence id', async () => {
    fake.uploadEvidence.mockResolvedValue([{ id: 'photo-99' }])
    const { container } = renderStage(snapshotWith([upload]), 'clr-upload')
    await screen.findByText('Choose a photo')
    const file = new File(['x'], 'label.jpg', { type: 'image/jpeg' })
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: 'Send photo' }))
    await waitFor(() => expect(fake.answerClarification).toHaveBeenCalledWith('site-demo', 'clr-upload', ['photo-99']))
    expect(fake.uploadEvidence).toHaveBeenCalledWith('site-demo', [file])
  })

  it.each([choice, number, upload, text])("offers I don't know on $control.type questions", async (c) => {
    renderStage(snapshotWith([c]), c.id)
    fireEvent.click(await screen.findByRole('button', { name: "I don't know" }))
    await waitFor(() => expect(fake.answerClarification).toHaveBeenCalledWith('site-demo', c.id, 'unknown'))
  })

  it('keeps a save failure on the card with retry', async () => {
    fake.actOnFinding.mockRejectedValueOnce(new Error('Network down'))
    renderStage(seedSnapshot)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept — still blocks until resolved' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Network down')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(fake.actOnFinding).toHaveBeenCalledTimes(2))
  })

  it('refetches the snapshot on a revision conflict', async () => {
    fake.actOnFinding.mockRejectedValue(new HttpError(409, 'revision_conflict', 'The site has changed.'))
    renderStage(seedSnapshot)
    fireEvent.click(await screen.findByRole('button', { name: 'Accept — still blocks until resolved' }))
    expect(await screen.findByText("This changed meanwhile — here's the latest.")).toBeTruthy()
    await waitFor(() => expect(fake.getSnapshot.mock.calls.length).toBeGreaterThan(1))
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('shows the empty state with the report button', async () => {
    const onDone = vi.fn()
    renderStage({ ...seedSnapshot, findings: [], clarifications: [] }, undefined, onDone)
    fireEvent.click(await screen.findByRole('button', { name: 'Open the report' }))
    expect(screen.getByText('Nothing needs you right now.')).toBeTruthy()
    expect(onDone).toHaveBeenCalled()
  })

  it('offers "Request a retake" pre-filled for photo-quality findings', async () => {
    const qualityFinding = {
      ...seedSnapshot.findings[0],
      id: 'fnd-glare',
      kind: 'quality' as const,
      blocksReadiness: false,
      title: 'Flash obscures the meter display',
      nextStep: 'Please retake the meter photo without flash.',
    }
    renderStage(snapshotWith([], [qualityFinding]), 'fnd-glare')
    expect(await screen.findByText('1 of 1 · Photo quality')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Request a retake' }))
    const textarea = screen.getByLabelText('What should the homeowner photograph?') as HTMLTextAreaElement
    expect(textarea.value).toBe('Please retake the meter photo without flash.')
  })

  it('parses A2UI v0.9 clarification surfaces cleanly', async () => {
    const { parseA2uiSurface } = await import('./A2uiClarification')
    const parsed = parseA2uiSurface([
      { version: 'v0.9', createSurface: { surfaceId: 'clarification-1', catalogId: 'basic' } },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId: 'clarification-1',
          components: [
            { id: 'root', component: 'Column', children: ['question', 'input', 'submit', 'unknown'] },
            { id: 'question', component: 'Text', text: 'Select all roof obstacles' },
            {
              id: 'input',
              component: 'ChoicePicker',
              variant: 'multipleSelection',
              options: [{ label: 'Chimney', value: 'c1' }, { label: 'Skylight', value: 'c2' }],
              value: { path: '/choice_ids' },
            },
            { id: 'submit_label', component: 'Text', text: 'Send' },
            { id: 'submit', component: 'Button', child: 'submit_label', action: { event: { name: 'submit_response', context: { unknown: false } } } },
            { id: 'unknown_label', component: 'Text', text: "I don't know" },
            { id: 'unknown', component: 'Button', child: 'unknown_label', action: { event: { name: 'submit_response', context: { unknown: true } } } },
          ],
        },
      },
    ])
    expect(parsed).toMatchObject({
      surfaceId: 'clarification-1',
      choice: { multiple: true, options: [{ label: 'Chimney', value: 'c1' }, { label: 'Skylight', value: 'c2' }] },
      submitLabel: 'Send',
      unknownLabel: "I don't know",
    })
  })
})
