import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation, useParams } from 'react-router'
import { api } from '@/api'
import type { SiteSummary } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { HomePage } from './HomePage'

const site = (id: string, address: string) => ({ ...seedSnapshot.site, id, name: `x · ${address}`, address }) as SiteSummary
const sites = [site('a', 'Lindenweg 7, 14467 Potsdam'), site('b', 'Birkenallee 3, 14467 Potsdam')]

function Landed() {
  const { siteId } = useParams()
  const state = useLocation().state as { ask?: string; files?: File[] } | null
  return <p>landed {siteId} {state?.ask ?? ''} {state?.files?.length ?? 0} files</p>
}

function renderHome() {
  vi.spyOn(api, 'listSites').mockResolvedValue(sites)
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(seedSnapshot)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/sites/:siteId" element={<Landed />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const drop = (files: File[]) => fireEvent.drop(screen.getAllByRole('button', { name: /attach files/i })[0], { dataTransfer: { files } })

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('home routing', () => {
  it('a question naming a site goes there after one line, unless changed', async () => {
    renderHome()
    await screen.findByText('Lindenweg 7')
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: "What's open at Lindenweg 7?" } })
    fireEvent.submit(box.closest('form')!)
    expect(await screen.findByText(/your message names it/)).toBeTruthy()
    await screen.findByText(/landed a What's open at Lindenweg 7\?/, undefined, { timeout: 4000 })
  })

  it('Change stops the auto-route and offers the sites', async () => {
    renderHome()
    await screen.findByText('Lindenweg 7')
    const box = screen.getByRole('textbox')
    fireEvent.change(box, { target: { value: 'Lindenweg 7 roof?' } })
    fireEvent.submit(box.closest('form')!)
    fireEvent.click(await screen.findByRole('button', { name: 'Not right? Change' }))
    fireEvent.click(screen.getByRole('button', { name: 'Birkenallee 3' }))
    expect(await screen.findByText(/landed b/)).toBeTruthy()
  })

  it('files that name no site: the assistant asks, and a new visit asks only the address', async () => {
    const create = vi.spyOn(api, 'createSite').mockResolvedValue(site('new-1', 'Ahornweg 2, Potsdam'))
    renderHome()
    await screen.findByText('Lindenweg 7')
    await act(async () => drop([new File(['img'], 'photo-01.jpg', { type: 'image/jpeg' })]))
    expect(await screen.findByText(/Nothing in this file names a site/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New visit' }))
    fireEvent.change(screen.getByLabelText("What's the address of this visit?"), { target: { value: 'Ahornweg 2, Potsdam' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start the visit' }))
    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: 'Ahornweg 2, Potsdam', address: 'Ahornweg 2, Potsdam' }))
    expect(await screen.findByText(/landed new-1 +1 files/)).toBeTruthy()
  })
  // jsdom has no MediaRecorder: the same fake the composer tests use
  class FakeRecorder {
    mimeType = 'audio/webm'
    state = 'inactive'
    ondataavailable: ((e: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    stream: MediaStream // the recorder releases its tracks on stop
    constructor(stream: MediaStream) { this.stream = stream }
    start() { this.state = 'recording' }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['opus'], { type: this.mimeType }) }); this.onstop?.() }
  }
  const microphone = () => {
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop: () => {} }] }) } })
  }
  const speak = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Ask by voice' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop and ask' }))
  }

  it('a spoken question is heard, then routed like a typed one', async () => {
    microphone()
    const heard = vi.spyOn(api, 'transcribeQuestion').mockResolvedValue("What's open at Birkenallee 3?")
    renderHome()
    await screen.findByText('Lindenweg 7')
    await speak()
    expect(await screen.findByText(/your message names it/)).toBeTruthy()
    expect(heard.mock.calls[0][0]).toBe('a') // shortcut under test: transcription borrows the first site
    await screen.findByText(/landed b What's open at Birkenallee 3\?/, undefined, { timeout: 4000 })
    vi.unstubAllGlobals()
  })

  it('says so when the question was not heard, and routes nothing', async () => {
    microphone()
    vi.spyOn(api, 'transcribeQuestion').mockRejectedValue(new Error('stt down'))
    renderHome()
    await screen.findByText('Lindenweg 7')
    await speak()
    expect((await screen.findByRole('alert')).textContent).toMatch(/didn't catch that/)
    expect(screen.queryByText(/names it|Which site/)).toBeNull()
    vi.unstubAllGlobals()
  })
})
