import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { Pocket, useIsPhone } from '.'

function phoneWidth(px: number) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q === '(max-width: 767px)' && px < 768,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

class FakeRecorder {
  mimeType = 'audio/webm;codecs=opus'
  state: 'inactive' | 'recording' = 'inactive'
  ondataavailable: ((e: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  stream: MediaStream
  constructor(stream: MediaStream) {
    this.stream = stream
  }
  start() { this.state = 'recording' }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['opus'], { type: this.mimeType }) })
    this.onstop?.()
  }
}

function renderPocket(s: SiteSnapshot) {
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(s)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/sites/${s.site.id}`]}>
        <Pocket siteId={s.site.id} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.spyOn(api, 'subscribe').mockReturnValue(() => {})
  vi.spyOn(api, 'listFollowups').mockResolvedValue([])
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useIsPhone', () => {
  it('is true under 768 px and false from 768 px', () => {
    phoneWidth(390)
    expect(renderHook(() => useIsPhone()).result.current).toBe(true)
    phoneWidth(768)
    expect(renderHook(() => useIsPhone()).result.current).toBe(false)
  })

  it('is false without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(renderHook(() => useIsPhone()).result.current).toBe(false)
  })
})

describe('Pocket', () => {
  it('lists what is still needed from the snapshot', async () => {
    phoneWidth(390)
    renderPocket(seedSnapshot)
    const brief = await screen.findByRole('region', { name: 'Still needed' })
    const blockers = seedSnapshot.findings.filter((f) => f.blocksReadiness && f.state === 'open')
    const questions = seedSnapshot.clarifications.filter((c) => c.respondent === 'professional' && c.state === 'open')
    const total = blockers.length + questions.length + seedSnapshot.readiness.missingRequired.length
    expect(within(brief).getByRole('heading').textContent).toBe(`Still needed · ${total}`)
    for (const f of blockers) expect(within(brief).getByText(f.title)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Assistant' })).toBeTruthy()
  })

  it('says nothing is needed when nothing is open', async () => {
    renderPocket({ ...seedSnapshot, findings: [], clarifications: [], readiness: { ...seedSnapshot.readiness, missingRequired: [] } })
    expect(await screen.findByText('Nothing needed right now')).toBeTruthy()
  })

  it('records a voice note and uploads it as an audio file', async () => {
    const track = { stop: vi.fn() }
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }) } })
    // The UI Evidence kinds have no voice_note yet (see the T11 report), so only the request is asserted here.
    const upload = vi.spyOn(api, 'uploadEvidence').mockResolvedValue([])
    renderPocket(seedSnapshot)

    fireEvent.click(await screen.findByRole('button', { name: 'Record a voice note' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Stop and send the voice note' }))

    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1))
    const [siteId, files] = upload.mock.calls[0]
    const file = (files as File[])[0]
    expect(siteId).toBe(seedSnapshot.site.id)
    expect(file).toBeInstanceOf(File)
    expect(file.type).toBe('audio/webm;codecs=opus')
    expect(file.name).toMatch(/^voice-note-.+\.webm$/)
    expect(track.stop).toHaveBeenCalled()
    expect(await within(screen.getByRole('log')).findByText(file.name)).toBeTruthy()
  })

  it('falls back to typing when the microphone is denied', async () => {
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: {
      getUserMedia: vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError')) } })
    const upload = vi.spyOn(api, 'uploadEvidence')
    renderPocket(seedSnapshot)
    fireEvent.click(await screen.findByRole('button', { name: 'Record a voice note' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/can't use the microphone.*type instead/)
    expect(screen.getByRole('textbox', { name: 'Message the assistant' })).toBeTruthy()
    expect(upload).not.toHaveBeenCalled()
  })

  it('says so when the browser cannot record', async () => {
    renderPocket(seedSnapshot) // jsdom has no MediaRecorder
    expect((await screen.findByRole('alert')).textContent).toMatch(/can't record voice notes/)
    expect((screen.getByRole('button', { name: 'Record a voice note' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
