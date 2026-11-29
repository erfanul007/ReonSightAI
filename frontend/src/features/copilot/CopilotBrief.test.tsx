import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { CopilotAction, CopilotReply } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { CopilotBrief } from './CopilotBrief'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const siteId = seedSnapshot.site.id
const roofItem = seedSnapshot.entities[0].itemIds[0]

function renderBrief(reply: CopilotReply) {
  const onAction = vi.fn<(a: CopilotAction) => void>()
  const onOpenEvidence = vi.fn()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  )
  render(<CopilotBrief siteId={siteId} reply={reply} snapshot={seedSnapshot} onAction={onAction} onOpenEvidence={onOpenEvidence} />, { wrapper })
  return { onAction, onOpenEvidence }
}

it('does not render citations or actions whose target is not in the snapshot', () => {
  renderBrief({
    answer: 'The roof covering is corrugated fibre cement.',
    citations: [
      { evidenceId: 'photo-02', sourceKind: 'seen' },
      { evidenceId: 'photo-99', sourceKind: 'seen' },
    ],
    unknowns: [], suggestions: [],
    actions: [
      { type: 'highlight_entity', entityId: 'ent-roof' },
      { type: 'highlight_entity', entityId: 'ent-ghost' },
      { type: 'focus_item', itemId: 'no-such-item' },
      { type: 'open_evidence', evidence: { evidenceId: 'photo-99', sourceKind: 'seen' } },
      { type: 'propose_correction', itemId: 'no-such-item', value: { type: 'text', text: 'x' } },
      { type: 'propose_clarification', draft: { kind: 'free_text', question: 'Ghost question?', options: [], respondent: 'homeowner', itemIds: ['no-such-item'] } },
      { type: 'lookup_references', entityId: 'ent-ghost' },
    ],
  })
  expect(screen.getByRole('button', { name: 'Seen in photo-02' })).toBeTruthy()
  expect(screen.queryByText(/photo-99/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Show Main roof on the house' })).toBeTruthy()
  expect(screen.queryByText(/ent-ghost|no-such-item|Ghost question/)).toBeNull()
  expect(screen.getAllByRole('button')).toHaveLength(2) // the photo-02 thumbnail (named by its citation) and the one valid action
})

it('shows the honest brief when the reply holds no evidence and nothing unknown', () => {
  renderBrief({ answer: 'Probably a 10 kWp system.', citations: [{ evidenceId: 'photo-99', sourceKind: 'seen' }], unknowns: [], suggestions: [], actions: [] })
  expect(screen.getByText("I can't find evidence for that in this visit.")).toBeTruthy()
  expect(screen.queryByText(/10 kWp/)).toBeNull()
})

it('lists unknowns under "Not known"', () => {
  renderBrief({ answer: 'A 1997 oil boiler.', citations: [], unknowns: ['Manufacturer and model'], suggestions: [], actions: [] })
  expect(screen.getByText('Not known · 1')).toBeTruthy()
  expect(screen.getByText('Manufacturer and model')).toBeTruthy()
})

it('runs no action on render and exactly one per click, proposals included', () => {
  const correction: CopilotAction = { type: 'propose_correction', itemId: roofItem, value: { type: 'text', text: 'Slate' } }
  const focus: CopilotAction = { type: 'focus_item', itemId: roofItem }
  const ask: CopilotAction = { type: 'propose_clarification', draft: { kind: 'request_photo', question: 'Can you photograph the boiler sticker?', options: [], respondent: 'homeowner', itemIds: [] } }
  const { onAction } = renderBrief({ answer: 'Roof photos exist.', citations: [{ evidenceId: 'photo-01', sourceKind: 'seen' }], unknowns: [], suggestions: [], actions: [focus, correction, ask] })
  expect(onAction).not.toHaveBeenCalled()
  expect(screen.getByText('Slate')).toBeTruthy() // shows what would change before anything changes

  fireEvent.click(screen.getByRole('button', { name: /^Go to / }))
  expect(onAction).toHaveBeenCalledTimes(1)
  expect(onAction).toHaveBeenLastCalledWith(focus)
  fireEvent.click(screen.getByRole('button', { name: 'Apply this correction' }))
  expect(onAction).toHaveBeenLastCalledWith(correction)
  fireEvent.click(screen.getByRole('button', { name: 'Ask the homeowner' }))
  expect(onAction).toHaveBeenLastCalledWith(ask)
  // a proposal locks after its click, so a second click can't create a duplicate
  fireEvent.click(screen.getByRole('button', { name: 'Added' }))
  fireEvent.click(screen.getByRole('button', { name: 'Applied' }))
  expect(onAction).toHaveBeenCalledTimes(3)
})

it('looks up web references only on click and labels them as not evidence', async () => {
  const lookup = vi.spyOn(api, 'lookupReferences').mockResolvedValue([
    { id: 'ref-1', query: 'meter cabinet', title: 'Meter cabinet datasheet', url: 'https://example.com', snippet: 'Specs', sourceKind: 'external', fetchedAt: '' },
  ])
  const { onAction } = renderBrief({
    answer: 'The meter cabinet is old.',
    citations: [{ evidenceId: 'photo-03', sourceKind: 'seen' }],
    unknowns: [], suggestions: [],
    actions: [{ type: 'lookup_references', entityId: 'ent-meter' }],
  })
  expect(lookup).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Web references for Meter cabinet' }))
  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(1))
  expect(lookup).toHaveBeenCalledWith(siteId, 'ent-meter')
  await waitFor(() => expect(screen.getByText('Meter cabinet datasheet')).toBeTruthy())
  expect(screen.getByText('WEB REFERENCES · not evidence')).toBeTruthy()
  expect(onAction).not.toHaveBeenCalled()
})
