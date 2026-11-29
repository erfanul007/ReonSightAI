import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Composer } from './Composer'
import { X1_COPY } from './templates'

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

function microphone(getUserMedia: () => Promise<unknown>) {
  vi.stubGlobal('MediaRecorder', FakeRecorder)
  vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia } })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const composer = (onVoice?: (f: File) => void) => render(<Composer onSend={() => {}} onFiles={() => {}} onVoice={onVoice} />)

it('has no mic unless voice is wired, or when the browser cannot record', () => {
  microphone(() => Promise.resolve({ getTracks: () => [] }))
  composer()
  expect(screen.queryByRole('button', { name: 'Ask by voice' })).toBeNull()
  cleanup()
  vi.unstubAllGlobals() // jsdom has no MediaRecorder
  composer(() => {})
  expect(screen.queryByRole('button', { name: 'Ask by voice' })).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('tap, speak, tap: hands over the recording', async () => {
  microphone(() => Promise.resolve({ getTracks: () => [{ stop: () => {} }] }))
  const onVoice = vi.fn()
  composer(onVoice)
  fireEvent.click(screen.getByRole('button', { name: 'Ask by voice' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Stop and ask' }))
  await waitFor(() => expect(onVoice).toHaveBeenCalledTimes(1))
  expect(onVoice.mock.calls[0][0]).toMatchObject({ type: 'audio/webm;codecs=opus' })
  expect(screen.getByRole('button', { name: 'Ask by voice' })).toBeTruthy()
})

it('says so when the microphone is blocked', async () => {
  microphone(() => Promise.reject(new DOMException('no', 'NotAllowedError')))
  composer(() => {})
  fireEvent.click(screen.getByRole('button', { name: 'Ask by voice' }))
  expect((await screen.findByRole('alert')).textContent).toBe(X1_COPY.voiceDenied)
})
