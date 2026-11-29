import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import { Camera, ChevronLeft, Mic, Square, ArrowUp } from 'lucide-react'
import type { SiteSnapshot } from '@/api/types'
import { useUploadEvidence } from '@/api/hooks'
import { Button, Cite, Logo, Pill } from '@/components/ui'
import { cn, formatTime } from '@/lib/utils'
import { citeLabel, firstImageRef, refImage, shortName } from '@/lib/domain'
import { pillState, type Message } from '@/features/assistant/templates'
import { RichText } from '@/features/assistant/ChatPanel'

/** What can still be captured on site: open gaps and quality issues the consultant can fix before leaving. */
export function stillNeeded(s: SiteSnapshot) {
  return s.findings
    .filter((f) => f.state === 'open' && f.actor === 'consultant' && (f.kind === 'gap' || f.kind === 'quality'))
    .slice(0, 4)
}

/** P2: on a phone the assistant is the app — the still-needed brief, the thread, camera and voice notes. */
export function Pocket({
  siteId,
  snapshot,
  messages,
  extra,
  onAsk,
}: {
  siteId: string
  snapshot: SiteSnapshot
  messages: Message[]
  extra: React.ReactNode
  onAsk: (q: string) => void
}) {
  const reduce = useReducedMotion()
  const upload = useUploadEvidence(siteId)
  const camera = useRef<HTMLInputElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const voice = useVoiceNote((file) =>
    upload.mutate([file], {
      onSuccess: () => setNote('Voice note saved. It is transcribed and checked like everything else.'),
      onError: () => setNote("Voice notes need the live server; this demo can't transcribe them."),
    }),
  )
  const pill = pillState(snapshot)
  const needed = stillNeeded(snapshot)

  // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect must not return one.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, extra])

  return (
    <div className="daylight flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-2 px-4 pt-4 pb-3">
        <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="All sites">
          <ChevronLeft className="size-4 shrink-0 text-muted" aria-hidden />
          <Logo size={32} />
          <span className="min-w-0">
            <b className="block truncate font-display text-[18px] leading-none font-extrabold tracking-[-0.02em]">{shortName(snapshot.site.name)}</b>
            <span className="text-[11.5px] text-muted">Assistant</span>
          </span>
        </Link>
        <Pill tone={pill.tone} live={pill.live} className="px-2.5 py-1 text-[11.5px]">{pill.text}</Pill>
      </header>

      <main className="scroll-quiet flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4" role="log" aria-live="polite">
        {needed.length > 0 && (
          <motion.section
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-card border border-line bg-surface p-3.5"
            aria-label="Still needed"
          >
            <h2 className="mb-2 text-[10.5px] font-bold tracking-[0.06em] text-muted uppercase">Still needed · {needed.length}</h2>
            <ul className="grid gap-2.5">
              {needed.map((f) => {
                const ref = firstImageRef(snapshot, f.evidence)
                const img = ref && refImage(snapshot, ref)
                return (
                  <li key={f.id} className="flex items-center gap-3">
                    {img ? <img src={img} alt="" className="size-11 shrink-0 rounded-[10px] object-cover" /> : <span className="size-11 shrink-0 rounded-[10px] bg-sand" />}
                    <span className="min-w-0">
                      <b className="block text-[13.5px] leading-snug font-semibold">{f.title}</b>
                      <span className="text-[12px] text-muted">{f.nextStep}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
            <div className="mt-3 flex gap-2">
              <Button variant="sun" size="sm" onClick={() => camera.current?.click()}>
                <Camera className="size-4" aria-hidden /> Shoot it now
              </Button>
            </div>
          </motion.section>
        )}

        {messages.map((m) => (
          <div key={m.id} className={cn('flex', m.from === 'me' && 'justify-end')}>
            <div
              className={cn(
                'max-w-[88%] rounded-[16px] px-3.5 py-2.5 text-[14px] leading-relaxed',
                m.from === 'me' ? 'rounded-br-[4px] bg-ink text-white' : 'rounded-bl-[4px] border border-line bg-surface',
              )}
            >
              {m.eyebrow && <p className="mb-0.5 text-[11px] font-bold text-muted">{m.eyebrow}</p>}
              <RichText text={m.text} />
              {m.card?.kind === 'need' && (() => {
                const needId = m.card.needId
                const f = snapshot.findings.find((x) => x.id === needId)
                const ref = f && firstImageRef(snapshot, f.evidence)
                return ref ? <span className="ml-1"><Cite>{citeLabel(snapshot, ref)}</Cite></span> : null
              })()}
            </div>
          </div>
        ))}
        <div className="[&_article]:border [&_article]:border-line [&>div]:text-ink">{extra}</div>
        {voice.recording && (
          <div className="flex justify-end">
            <div className="flex items-center gap-2 rounded-[16px] rounded-br-[4px] bg-ink px-3.5 py-2.5 text-white">
              <span className="flex h-4 items-end gap-[3px]" aria-hidden>
                {Array.from({ length: 12 }, (_, i) => (
                  <span key={i} className="w-[3px] animate-pulse rounded-full bg-white" style={{ height: `${30 + ((i * 37) % 70)}%`, animationDelay: `${i * 60}ms` }} />
                ))}
              </span>
              <span className="text-[12px] text-sage tabular">Voice note · {formatTime(voice.seconds)}</span>
            </div>
          </div>
        )}
        {note && <p className="text-center text-[12.5px] text-muted" role="status">{note}</p>}
        <div ref={end} />
      </main>

      <form
        className="sticky bottom-0 m-3 mt-0 flex items-center gap-2 rounded-[20px] bg-ink p-2 pl-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          onAsk(text.trim())
          setText('')
        }}
      >
        <label htmlFor="pocket-input" className="sr-only">Message</label>
        <input
          id="pocket-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message, or hold to talk…"
          className="min-h-12 min-w-0 flex-1 bg-transparent text-[15px] text-white placeholder:text-sage/80"
          style={{ outline: 'none' }}
        />
        {text.trim() ? (
          <button type="submit" aria-label="Send" className="grid size-12 place-items-center rounded-[14px] bg-sun text-ink">
            <ArrowUp className="size-5" aria-hidden />
          </button>
        ) : (
          <>
            {voice.supported && (
              <button
                type="button"
                aria-label={voice.recording ? 'Stop the voice note' : 'Hold to record a voice note'}
                aria-pressed={voice.recording}
                onPointerDown={voice.start}
                onPointerUp={voice.stop}
                onPointerLeave={() => voice.recording && voice.stop()}
                onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && (voice.recording ? voice.stop() : voice.start())}
                className={cn('grid size-12 place-items-center rounded-[14px] transition-colors', voice.recording ? 'bg-coral text-white' : 'bg-ink-2 text-white')}
              >
                {voice.recording ? <Square className="size-4 fill-current" aria-hidden /> : <Mic className="size-5" aria-hidden />}
              </button>
            )}
            <button type="button" aria-label="Take a photo" onClick={() => camera.current?.click()} className="grid size-12 place-items-center rounded-[14px] bg-sun text-ink">
              <Camera className="size-5" aria-hidden />
            </button>
          </>
        )}
        <input
          ref={camera}
          type="file"
          accept="image/*,video/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            if (files.length) upload.mutate(files, { onSuccess: () => setNote('Added to the visit. Run the analysis again to include it.') })
            e.target.value = ''
          }}
        />
      </form>
    </div>
  )
}

/** Hold-to-talk recording with MediaRecorder; hands over a single audio file when released. */
function useVoiceNote(onDone: (file: File) => void) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const rec = useRef<MediaRecorder | null>(null)
  const supported = typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices
  useEffect(() => {
    if (!recording) return
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [recording])

  async function start() {
    if (recording || !supported) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks: Blob[] = []
      const r = new MediaRecorder(stream)
      r.ondataavailable = (e) => chunks.push(e.data)
      r.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' })
        if (blob.size > 0) onDone(new File([blob], `voice-note-${Date.now()}.webm`, { type: blob.type }))
      }
      rec.current = r
      setSeconds(0)
      r.start()
      setRecording(true)
    } catch {
      setRecording(false)
    }
  }
  function stop() {
    if (rec.current?.state === 'recording') rec.current.stop()
    setRecording(false)
  }
  return { supported, recording, seconds, start, stop }
}
