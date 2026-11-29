import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { Clarification } from '@/api/types'
import { clarifications, entities, findings } from '@/api/mock/fixture'
import { HomeownerPage } from './HomeownerPage'
import { taskMarkers } from './tasks'

const fake = vi.hoisted(() => ({ getInvitation: vi.fn(), submitInvitation: vi.fn(), getHouse: vi.fn() }))
vi.mock('@/api', () => ({ api: fake }))

const photo = clarifications.find((c) => c.respondent === 'homeowner')!
const roofChoice: Clarification = {
  id: 'clr-roof', findingId: null, question: 'Is the roof covering original?', control: { type: 'choice', options: ['Yes', 'No'] },
  respondent: 'homeowner', state: 'open', zone: 'roof',
}
const bill: Clarification = {
  id: 'clr-bill', findingId: null, question: 'How much electricity do you use a year?', example: 'It is on your yearly bill.',
  control: { type: 'number', unit: 'kWh' }, respondent: 'homeowner', state: 'open', zone: null,
}
const requests = [photo, roofChoice, bill]

function renderAt(token = 'demo-invite') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/invite/${token}`]}>
        <Routes>
          <Route path="/invite/:token" element={<HomeownerPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  fake.getInvitation.mockResolvedValue({ siteId: 'site-demo', siteName: 'Lindenweg 7', askedBy: 'Tom Berger', requests })
  fake.getHouse.mockResolvedValue(entities.map(({ type, zone, existing }) => ({ type, zone, existing })))
  fake.submitInvitation.mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const markerButtons = () => within(screen.getByRole('group', { name: 'House schematic' })).getAllByRole('button')

describe('HomeownerPage (H3)', () => {
  it('greets with who asked and renders no internal findings or component markers', async () => {
    renderAt()
    expect(await screen.findByText('Tom Berger')).toBeTruthy()
    await waitFor(() => expect(fake.getHouse).toHaveBeenCalledWith('site-demo'))
    const text = document.body.textContent ?? ''
    for (const f of findings) {
      expect(text).not.toContain(f.title)
      expect(text).not.toContain(f.whyItMatters)
    }
    for (const e of entities) expect(text).not.toContain(e.label)
    // only the 3 task markers, never the site's own components
    expect(markerButtons()).toHaveLength(3)
    expect(text).not.toMatch(/confirmed/i)
  })

  it('places markers by zone; no zone → on the front wall, named by what is asked', async () => {
    const m = taskMarkers(requests, new Set())
    expect(m.map((x) => x.zone)).toEqual(['outside', 'roof', 'living'])
    expect(m[2].label).toMatch(/^Number in kWh/)
    renderAt()
    await screen.findByText('Tom Berger')
    expect(screen.getByRole('button', { name: /^Photo · To do/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Question · To do/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Number in kWh · To do/ })).toBeTruthy()
  })

  it('every task shows "I don\'t know"; the photo task has the example and a framing guide', async () => {
    renderAt()
    await screen.findByText('Tom Berger')
    for (const [i, r] of requests.entries()) {
      fireEvent.click(markerButtons()[i])
      const card = screen.getByRole('region', { name: r.question })
      expect(within(card).getByRole('button', { name: "I don't know" })).toBeTruthy()
      fireEvent.click(within(card).getAllByRole('button', { name: 'Back to your home' })[0])
    }
    fireEvent.click(markerButtons()[0])
    const card = screen.getByRole('region', { name: photo.question })
    expect(within(card).getByText(photo.example!)).toBeTruthy()
    expect(within(card).getByText(/How to frame it/)).toBeTruthy()
  })

  it('submits "I don\'t know" and shows Sent, never Confirmed', async () => {
    renderAt()
    await screen.findByText('Tom Berger')
    fireEvent.click(screen.getByRole('button', { name: /^Number in kWh/ }))
    fireEvent.click(within(screen.getByRole('region', { name: bill.question })).getByRole('button', { name: "I don't know" }))
    await waitFor(() => expect(fake.submitInvitation).toHaveBeenCalledWith('demo-invite', 'clr-bill', 'unknown'))
    expect(await screen.findByRole('button', { name: /^Number in kWh · Sent/ })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/confirmed/i)
  })

  it('shows the error on the card with retry', async () => {
    fake.submitInvitation.mockRejectedValueOnce(new Error('offline'))
    renderAt()
    await screen.findByText('Tom Berger')
    fireEvent.click(screen.getByRole('button', { name: /^Question/ }))
    const card = screen.getByRole('region', { name: roofChoice.question })
    fireEvent.click(within(card).getByRole('button', { name: 'Yes' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Send to Tom Berger' }))
    fireEvent.click(await within(card).findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(fake.submitInvitation).toHaveBeenCalledTimes(2))
    expect(fake.submitInvitation).toHaveBeenLastCalledWith('demo-invite', 'clr-roof', 'Yes')
  })

  it('says "Nothing needed right now" when there are no requests', async () => {
    fake.getInvitation.mockResolvedValue({ siteId: 'site-demo', siteName: 'Lindenweg 7', askedBy: 'Tom Berger', requests: [] })
    renderAt()
    expect(await screen.findByText('Nothing needed right now')).toBeTruthy()
  })

  it('renders the expired link page for an expired or unknown token', async () => {
    fake.getInvitation.mockRejectedValue(new Error('404 Invitation expired.'))
    renderAt('old-token')
    expect(await screen.findByRole('heading', { name: 'This link has expired' })).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'House schematic' })).toBeNull()
  })
})
