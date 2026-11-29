import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { Clarification } from '@/api/types'
import type { IsoHouseProps } from '@/features/house'
import { HomeownerPage } from './HomeownerPage'
import { homeownerHouse, buildTasks } from './model'

// The real renderer draws the markers; here each marker is a button that says where it sits.
vi.mock('@/features/house', () => ({
  IsoHouse: ({ model, onSelect }: IsoHouseProps) => (
    <div data-testid="house">
      {model.markers.map((m) => (
        <button key={m.id} type="button" data-zone={m.zone} data-tone={m.tone} onClick={() => onSelect?.(m.id)}>
          Marker {m.n}: {m.label}
        </button>
      ))}
    </div>
  ),
}))

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const photoRequest: Clarification = {
  id: 'clr-photo',
  findingId: 'fnd-hp-space',
  question: 'Please take a photo of the place next to the house where the heat pump could stand.',
  example: 'Step back so the wall, the ground and the fence are all visible.',
  control: { type: 'upload', accept: 'photo' },
  respondent: 'homeowner',
  zone: 'outside',
  state: 'open',
}
const useRequest: Clarification = {
  id: 'clr-use',
  findingId: null,
  question: 'How much electricity does your home use in a year?',
  control: { type: 'number', unit: 'kWh' },
  respondent: 'homeowner',
  zone: null,
  state: 'open',
}
// An installer-side question must never reach the homeowner, even if an endpoint leaked it.
const internalRequest: Clarification = {
  id: 'clr-fuse',
  findingId: 'fnd-fuse',
  question: 'What is the verified per-phase main fuse rating? Possible asbestos on the lower roof.',
  control: { type: 'number', unit: 'A' },
  respondent: 'professional',
  zone: 'grid_connection',
  state: 'open',
}

function renderPage(token = 'demo-invite') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/invite/${token}`]}>
        <Routes>
          <Route path="/invite/:token" element={<HomeownerPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function invite(requests: Clarification[]) {
  return vi.spyOn(api, 'getInvitation').mockResolvedValue({ siteName: 'Lindenweg 7', askedBy: 'Tom Berger', requests })
}

describe('HomeownerPage', () => {
  it('welcomes with who asks, the site and why, and renders no internal findings', async () => {
    invite([photoRequest, useRequest, internalRequest])
    renderPage()

    await screen.findByText('Hi, 2 quick things for your plan')
    expect(screen.getByText('Tom Berger')).toBeTruthy()
    expect(screen.getAllByText(/Lindenweg 7/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Two things help Tom plan/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/fuse|asbestos|fnd-/i)
  })

  it('puts one marker per request at its zone, and a null zone by the front door', async () => {
    invite([photoRequest, useRequest, internalRequest])
    renderPage()

    const house = await screen.findByTestId('house')
    const markers = within(house).getAllByRole('button')
    expect(markers).toHaveLength(2)
    expect(markers[0].getAttribute('data-zone')).toBe('outside')
    expect(markers[0].getAttribute('data-tone')).toBe('sky')
    expect(markers[1].getAttribute('data-zone')).toBe('living')
    expect(markers[1].textContent).toContain('Front door')
  })

  it('builds a generic one-storey pitched house with no internal labels', () => {
    const model = homeownerHouse(buildTasks([photoRequest, useRequest], ['clr-photo', 'clr-use'], {}))
    expect(model.roofs).toEqual([{ id: 'home-roof', label: '', shape: 'pitched', covering: 'tiles', tone: 'stone' }])
    expect(model).toMatchObject({ storeys: 1, basement: false, empty: false, unplaced: [] })
    expect(model.markers.map((m) => [m.zone, m.label])).toEqual([['outside', 'Photo here'], ['living', 'Front door']])
  })

  it('opens a task from its marker, always offers "I don’t know", and sends it', async () => {
    invite([photoRequest, useRequest])
    const submitSpy = vi.spyOn(api, 'submitInvitation').mockResolvedValue(undefined)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: /Marker 1/ }))
    expect(await screen.findByRole('heading', { name: photoRequest.question })).toBeTruthy()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    expect(input.getAttribute('accept')).toBe('image/*')
    expect(input.getAttribute('capture')).toBe('environment')
    expect(screen.getByRole('button', { name: 'Take or choose a photo' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /I don’t know/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Send to Tom' }))
    await waitFor(() => expect(submitSpy).toHaveBeenCalledWith('demo-invite', 'clr-photo', 'unknown'))
    expect(await screen.findByText('Sent to Tom')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Next: the number' }))
    expect(screen.getByRole('button', { name: /I don’t know/ })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Your answer in kWh'), { target: { value: '4213' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send to Tom' }))
    await waitFor(() => expect(submitSpy).toHaveBeenCalledWith('demo-invite', 'clr-use', '4213'))

    fireEvent.click(await screen.findByRole('button', { name: 'See your home' }))
    expect(await screen.findByText('All sent to Tom')).toBeTruthy()
    const markers = within(screen.getByTestId('house')).getAllByRole('button')
    expect(markers.map((m) => m.getAttribute('data-tone'))).toEqual(['leaf', 'leaf'])
  })

  it('keeps the answer and offers Retry when sending fails', async () => {
    invite([useRequest])
    const submitSpy = vi.spyOn(api, 'submitInvitation').mockRejectedValueOnce(new Error('503 Network down')).mockResolvedValueOnce(undefined)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Start with the number' }))
    fireEvent.change(screen.getByLabelText('Your answer in kWh'), { target: { value: '3900' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send to Tom' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Network down')
    expect((screen.getByLabelText('Your answer in kWh') as HTMLInputElement).value).toBe('3900')

    fireEvent.click(screen.getByRole('button', { name: /Retry/ }))
    expect(await screen.findByText('Sent to Tom')).toBeTruthy()
    expect(submitSpy).toHaveBeenCalledTimes(2)
  })

  it('shows "Clara confirmed" apart from "Sent" for an answered request', async () => {
    vi.spyOn(api, 'getInvitation').mockResolvedValue({
      siteName: 'Lindenweg 7',
      askedBy: 'Clara Weiss',
      requests: [{ ...useRequest, state: 'answered', answer: '4213' }],
    })
    renderPage()
    expect(await screen.findByText('Clara confirmed everything')).toBeTruthy()
    expect(screen.getByText('Confirmed')).toBeTruthy()
  })

  it('says when nothing is needed', async () => {
    invite([])
    renderPage()
    expect(await screen.findByText('Nothing needed right now')).toBeTruthy()
  })

  it('explains an expired link and who to contact', async () => {
    vi.spyOn(api, 'getInvitation').mockRejectedValue(new Error('404 Invitation expired.'))
    renderPage()
    expect(await screen.findByText('This link has expired')).toBeTruthy()
    expect(screen.getByText(/Reply to the text message from your installer/)).toBeTruthy()
  })

  it('explains an unknown link', async () => {
    vi.spyOn(api, 'getInvitation').mockRejectedValue(new Error('404 Invitation not found.'))
    renderPage('nope')
    expect(await screen.findByText('This link doesn’t work')).toBeTruthy()
  })

  it('labels the dev fallback and its simulated send', async () => {
    vi.spyOn(api, 'getInvitation').mockRejectedValue(new Error('getInvitation not implemented yet'))
    vi.spyOn(api, 'submitInvitation').mockRejectedValue(new Error('submitInvitation not implemented yet'))
    renderPage()
    await screen.findByText(/Local preview fallback/)
    fireEvent.click(screen.getByRole('button', { name: 'Start with the photo' }))
    fireEvent.click(screen.getByRole('button', { name: /I don’t know/ }))
    fireEvent.click(screen.getByRole('button', { name: /Send to/ }))
    expect(await screen.findByText(/Preview only: nothing was sent/)).toBeTruthy()
  })
})
