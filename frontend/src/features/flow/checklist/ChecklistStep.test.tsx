import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { keys, useSnapshot } from '@/api/hooks'
import type { ItemAnswer, SiteSnapshot } from '@/api/types'
import type { ChecklistItem, RadioItem } from '@/lib/checklist.types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { ChecklistStep } from './ChecklistStep'

const radio: RadioItem = {
  id: 'meter',
  title: 'Replace the meter cabinet?',
  type: 'Radio',
  description: '',
  required: true,
  isDropdown: false,
  parts: [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }],
}

function textItem(id: string, title: string): ChecklistItem {
  return { id, title, type: 'Freetext', description: '', required: true, rows: 3, isSingleLine: false }
}

const dependent: ChecklistItem = {
  ...textItem('replacement', 'Replacement details'),
  conditionalAction: {
    action: 'show',
    condition: { type: 'partFilled', itemId: 'meter', partId: 'yes', filled: true },
  },
}

const items: ChecklistItem[] = [
  textItem('pitch', 'Roof pitch'),
  radio,
  dependent,
  textItem('roof', 'Roof covering'),
  textItem('updated', 'Wall clearance'),
  textItem('corrected', 'Meter number'),
  textItem('unanswered', 'Cable route'),
  textItem('hidden', 'Hidden item'),
  {
    id: 'signature',
    title: 'Consultant signature',
    type: 'Signature',
    description: '',
    required: true,
    locksSegment: true,
    signingPersonType: 'User',
  },
]

function answer(itemId: string, status: ItemAnswer['status'], overrides: Partial<ItemAnswer> = {}): ItemAnswer {
  return {
    itemId, status, applicability: 'shown', review: 'unreviewed', confidence: 0,
    value: null, reason: 'Check this on site.', changedInRevision: 1, evidence: [],
    ...overrides,
  }
}

const snapshot: SiteSnapshot = {
  ...seedSnapshot,
  checklist: {
    type: 'h360Request',
    blocks: [{
      name: 'PV',
      textColor: '',
      backgroundColor: '',
      segments: [{ name: 'Site survey', textColor: '', backgroundColor: '', items }],
    }],
  },
  answers: {
    pitch: answer('pitch', 'missing'),
    meter: answer('meter', 'conflict', { value: { type: 'radio', partId: 'yes' } }),
    replacement: answer('replacement', 'missing'),
    roof: answer('roof', 'needs_human'),
    updated: answer('updated', 'filled', { review: 'reopened' }),
    corrected: answer('corrected', 'filled', {
      review: 'corrected',
      value: { type: 'text', text: '123456' },
      evidence: [
        { evidenceId: 'photo-01', sourceKind: 'seen' },
        { evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex: 0, quote: 'The number is on the meter.' },
        { evidenceId: 'video-01', sourceKind: 'inferred', tSeconds: 42 },
        { evidenceId: 'photo-03', sourceKind: 'confirmed' },
      ],
    }),
    hidden: answer('hidden', 'missing', { applicability: 'hidden' }),
    signature: answer('signature', 'filled', { value: { type: 'text', text: 'Fabricated signature' } }),
  },
  evidence: seedSnapshot.evidence.map((source) => source.id === 'transcript-1'
    ? { ...source, segments: [{ index: 0, role: 'homeowner', speaker: 'Homeowner', text: 'The number is on the meter.', timeSeconds: 10 }] }
    : source),
  readiness: { ready: false, blockers: [], missingRequired: ['pitch', 'meter', 'unanswered'], answered: 2, applicable: 6 },
}

function renderChecklist({ live = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(keys.snapshot(snapshot.site.id), snapshot)

  function LiveChecklist() {
    const { data = snapshot } = useSnapshot(snapshot.site.id)
    return <ChecklistStep snapshot={data} />
  }

  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        {live ? <LiveChecklist /> : <ChecklistStep snapshot={snapshot} />}
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('lists exactly the shown attention items in template order', () => {
  renderChecklist()
  const needsYou = within(screen.getByRole('region', { name: 'Needs you' }))
  expect(needsYou.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
    'Roof pitch', 'Replace the meter cabinet?', 'Roof covering', 'Wall clearance', 'Cable route',
  ])
  expect(needsYou.getAllByRole('button', { name: /^Edit / })).toHaveLength(5)
  expect(screen.getByText('2 of 6 answered. 5 items need you.')).toBeTruthy()
})

it('creates a correction for a shown required item with no answer record', async () => {
  const value = { type: 'text' as const, text: 'Along the north wall' }
  const saved = {
    ...snapshot,
    revision: snapshot.revision + 1,
    answers: { ...snapshot.answers, unanswered: answer('unanswered', 'filled', { value, review: 'corrected' }) },
    readiness: { ...snapshot.readiness, missingRequired: ['pitch', 'meter'] },
  }
  const review = vi.spyOn(api, 'reviewAnswer').mockResolvedValue(saved)
  renderChecklist({ live: true })

  const row = screen.getByRole('button', { name: 'Edit Cable route' }).closest('li')!
  expect(within(row).getByText('Missing')).toBeTruthy()
  fireEvent.click(within(row).getByRole('button'))
  const editor = screen.getByRole('textbox', { name: 'Cable route' })
  expect(editor).toHaveProperty('value', '')
  fireEvent.change(editor, { target: { value: value.text } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByText('Saved · Cable route')).toBeTruthy()
  expect(review).toHaveBeenCalledWith(snapshot.site.id, 'unanswered', { action: 'correct', value }, snapshot.revision)
  expect(screen.queryByRole('button', { name: 'Edit Cable route' })).toBeNull()
})

it('offers only the template options in the radio editor', () => {
  renderChecklist()
  fireEvent.click(screen.getByRole('button', { name: 'Edit Replace the meter cabinet?' }))
  const radios = within(screen.getByRole('group', { name: radio.title }))
  expect(radios.getAllByRole('radio')).toHaveLength(2)
  expect(radios.getByRole('radio', { name: 'Yes' })).toHaveProperty('checked', true)
  expect(radios.getByRole('radio', { name: 'No' })).toHaveProperty('checked', false)
})

it('keeps pending questions and human-only signatures in the read-only block', () => {
  renderChecklist()
  const everythingElse = within(screen.getByRole('region', { name: 'Everything else' }))
  const summary = everythingElse.getByText('PV').closest('summary')
  expect(summary?.parentElement?.hasAttribute('open')).toBe(false)
  fireEvent.click(summary!)
  expect(summary?.parentElement?.hasAttribute('open')).toBe(true)
  expect(everythingElse.getByText('Depends on: Replace the meter cabinet?')).toBeTruthy()
  expect(everythingElse.getByText('Requires a human signature')).toBeTruthy()
  expect(everythingElse.queryByText('Fabricated signature')).toBeNull()
  expect(everythingElse.queryByText('Hidden item')).toBeNull()
  expect(everythingElse.getByText('Corrected by a professional')).toBeTruthy()
  expect(everythingElse.queryByRole('button', { name: /Edit/ })).toBeNull()
})

it('labels expanded checklist citations and opens the drawer at the cited segment', () => {
  renderChecklist()
  fireEvent.click(screen.getByText('PV').closest('summary')!)
  const citations = within(screen.getByRole('list', { name: 'Sources' }))
  expect(citations.getAllByRole('listitem').map((entry) => entry.textContent)).toEqual([
    'Seen · Roof, street side',
    'Said by homeowner · “The number is on the meter.”',
    'Inferred · Walkthrough: basement and meter cabinet',
    'Confirmed by a professional · Meter cabinet, door open',
  ])
  fireEvent.click(citations.getByRole('button', { name: /The number is on the meter/ }))
  const drawer = screen.getByRole('dialog')
  expect(drawer.querySelector('[aria-current="true"]')?.textContent).toContain('The number is on the meter.')
})

it('keeps a stale draft, shows the newer answer, and saves against the newer revision on request', async () => {
  const newer: SiteSnapshot = {
    ...snapshot,
    revision: 2,
    readiness: { ...snapshot.readiness, missingRequired: ['meter', 'unanswered'] },
    answers: {
      ...snapshot.answers,
      pitch: answer('pitch', 'filled', { value: { type: 'text', text: '23°' } }),
    },
  }
  const saved: SiteSnapshot = {
    ...newer,
    revision: 3,
    answers: {
      ...newer.answers,
      pitch: answer('pitch', 'filled', { review: 'corrected', value: { type: 'text', text: '28°' } }),
    },
  }

  let latest = newer
  vi.spyOn(api, 'getSnapshot').mockImplementation(async () => latest)
  const review = vi.spyOn(api, 'reviewAnswer')
    .mockRejectedValueOnce(new Error('409 Site changed'))
    .mockImplementationOnce(async () => {
      latest = saved
      return saved
    })

  const client = renderChecklist({ live: true })
  fireEvent.click(screen.getByRole('button', { name: 'Edit Roof pitch' }))
  const draft = screen.getByRole('textbox', { name: 'Roof pitch' })
  fireEvent.change(draft, { target: { value: '28°' } })
  act(() => client.setQueryData(keys.snapshot(snapshot.site.id), newer))
  expect(await screen.findByText('23°')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  const alert = await screen.findByRole('alert')
  expect(within(alert).getByText('Current answer: 23°')).toBeTruthy()
  expect(draft).toHaveProperty('value', '28°')
  const correction = { action: 'correct', value: { type: 'text', text: '28°' } }
  expect(review).toHaveBeenNthCalledWith(1, snapshot.site.id, 'pitch', correction, 1)

  fireEvent.click(screen.getByRole('button', { name: 'Save my draft' }))
  expect(await screen.findByText('Saved · Roof pitch')).toBeTruthy()
  expect(review).toHaveBeenNthCalledWith(2, snapshot.site.id, 'pitch', correction, 2)
  expect(within(screen.getByRole('region', { name: 'Needs you' })).queryByRole('heading', { name: 'Roof pitch' })).toBeNull()
})
