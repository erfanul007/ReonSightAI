import { useEffect, useRef, useState } from 'react'

export type RecorderState = 'idle' | 'recording' | 'denied' | 'unsupported' | 'failed'

export const MAX_VOICE_SECONDS = 120 // backend VOICE_MAX_SECONDS; longer notes are rejected at upload

const extension = (mime: string) => (mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm')

const supported = () =>
  typeof MediaRecorder !== 'undefined' && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/**
 * Records one voice note with `MediaRecorder` and hands it over as an audio `File` on stop (FR-05: the backend
 * transcribes it). Unmounting mid-recording discards the note.
 */
export function useVoiceRecorder(onRecorded: (file: File) => void) {
  const [state, setState] = useState<RecorderState>(() => (supported() ? 'idle' : 'unsupported'))
  const [elapsed, setElapsed] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const deliver = useRef(onRecorded)
  useEffect(() => {
    deliver.current = onRecorded
  })

  function release(keep: boolean) {
    clearInterval(timer.current)
    const r = recorder.current
    recorder.current = null
    if (!r) return
    if (!keep) r.onstop = null
    if (r.state !== 'inactive') r.stop()
    r.stream.getTracks().forEach((t) => t.stop())
  }

  useEffect(() => () => release(false), [])

  function stop() {
    release(true)
    setState('idle')
  }

  async function start() {
    if (!supported()) return setState('unsupported')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      return setState(e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'failed')
    }
    const r = new MediaRecorder(stream)
    const chunks: Blob[] = []
    r.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    r.onstop = () => {
      const type = r.mimeType || chunks[0]?.type || 'audio/webm'
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      deliver.current(new File(chunks, `voice-note-${stamp}.${extension(type)}`, { type }))
    }
    recorder.current = r
    r.start()
    setElapsed(0)
    setState('recording')
    const began = Date.now()
    timer.current = setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000)
      setElapsed(s)
      if (s >= MAX_VOICE_SECONDS) stop()
    }, 250)
  }

  return { state, elapsed, start, stop }
}
