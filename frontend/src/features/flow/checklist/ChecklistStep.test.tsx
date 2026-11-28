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
      evidence: [{ evidenceId: 'photo-01', sourceKind: 'seen' }],
    }),
    hidden: answer('hidden', 'missing', { applicability: 'hidden' }),
    signature: answer('signature', 'filled', { value: { type: 'text', text: 'Fabricated signature' } }),
  },
  readiness: { ready: false, blockers: [], missingRequired: ['pitch', 'meter'], answered: 2, applicable: 5 },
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
    'Roof pitch', 'Replace the meter cabinet?', 'Roof covering', 'Wall clearance',
  ])
  expect(needsYou.getAllByRole('button', { name: /^Edit / })).toHaveLength(4)
  expect(screen.getByText('2 of 5 answered. 4 items need you.')).toBeTruthy()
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
  expect(everythingElse.getByText('Signed by a person')).toBeTruthy()
  expect(everythingElse.queryByText('Fabricated signature')).toBeNull()
  expect(everythingElse.queryByText('Hidden item')).toBeNull()
  expect(everythingElse.getByText('1 source · Corrected by you')).toBeTruthy()
  expect(everythingElse.queryByRole('button', { name: /Edit/ })).toBeNull()
})

it('keeps a stale draft, shows the newer answer, and saves against the newer revision on request', async () => {
  const newer: SiteSnapshot = {
    ...snapshot,
    revision: 2,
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
