import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { ArrowUp, Mic, Paperclip, Square } from 'lucide-react'
import { Tag } from '@/components/ui'
import { cn } from '@/lib/utils'
import { X1_COPY } from './templates'
import { useVoiceRecorder } from './useVoiceRecorder'

const KINDS = ['Photos', 'Clips ≤ 2 min', 'Transcript', 'Notes']

/**
 * Drop-or-ask composer (S1, J3): Enter sends text, the clip or a drop sends files.
 * `pill` is the deep-ink reply bar of the assistant panel; `drop` is the big home composer with the dashed drop area,
 * whose ring turns (M3) while files are dragged over it or it is busy. With `onVoice`, a mic records a spoken question
 * (tap to start, tap to stop) and hands over the audio; browsers that cannot record get no mic.
 */
export function Composer({
  onSend,
  onFiles,
  onVoice,
  pending = false,
  placeholder = 'Drop files or ask…',
  variant = 'pill',
  title = 'Drop photos, clips, transcript or notes',
  kinds = KINDS,
  className,
}: {
  onSend: (text: string) => void
  onFiles: (files: File[]) => void
  onVoice?: (audio: File) => void
  pending?: boolean
  placeholder?: string
  variant?: 'pill' | 'drop'
  title?: string // drop variant: the drop-area headline
  kinds?: string[] // drop variant: the accepted-kind chips
  className?: string
}) {
  const [text, setText] = useState('')
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const voice = useVoiceRecorder((audio) => onVoice?.(audio))
  const listening = voice.state === 'recording'
  const voiceProblem = voice.state === 'denied' ? X1_COPY.voiceDenied : voice.state === 'failed' ? X1_COPY.voiceFailed : null

  function submit(e: FormEvent) {
    e.preventDefault()
    if (pending || !text.trim()) return
    onSend(text.trim())
    setText('')
  }

  function drop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    const files = [...e.dataTransfer.files]
    if (!pending && files.length) onFiles(files)
  }

  const pickFiles = () => fileInput.current?.click()
  const drop_ = variant === 'drop'

  const hidden = (
    <input
      ref={fileInput}
      type="file"
      multiple
      hidden
      data-testid="composer-files"
      onChange={(e) => {
        const files = [...(e.target.files ?? [])]
        e.target.value = ''
        if (files.length) onFiles(files)
      }}
    />
  )
  const field = (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      disabled={pending}
      placeholder={listening ? `Listening… ${Math.floor(voice.elapsed / 60)}:${String(voice.elapsed % 60).padStart(2, '0')}` : placeholder}
      aria-label="Message the assistant"
      className={cn(
        'min-h-11 min-w-0 flex-1 bg-transparent text-on-ink placeholder:text-sage focus:outline-none disabled:opacity-60',
        drop_ ? 'text-[15px]' : 'text-sm',
      )}
    />
  )
  // The hit area stays 44 px; the visible sun square is the board's (30 px in the panel, 34 px on home).
  const send = (
    <button type="submit" aria-label="Send" disabled={pending || !text.trim()} className="group grid size-11 shrink-0 place-items-center rounded-control">
      <span
        className={cn(
          'grid place-items-center bg-sun text-ink transition group-enabled:group-hover:brightness-95',
          drop_ ? 'size-[34px] rounded-[11px]' : 'size-[30px] rounded-[10px]',
        )}
      >
        <ArrowUp aria-hidden className="size-4" strokeWidth={2.75} />
      </span>
    </button>
  )
  const mic = onVoice && voice.state !== 'unsupported' && (
    <button
      type="button"
      aria-label={listening ? 'Stop and ask' : 'Ask by voice'}
      aria-pressed={listening}
      disabled={pending && !listening}
      onClick={() => (listening ? voice.stop() : void voice.start())}
      className={cn('grid size-11 shrink-0 place-items-center rounded-control disabled:opacity-50', listening ? 'text-coral' : 'text-sage hover:text-white')}
    >
      {listening ? <Square aria-hidden className="size-4 fill-current" /> : <Mic aria-hidden className="size-[18px]" strokeWidth={2} />}
    </button>
  )
  const alert = voiceProblem && <p role="alert" className="text-xs font-semibold text-coral">{voiceProblem}</p>
  const dragProps = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      setDragging(true)
    },
    onDragLeave: () => setDragging(false),
    onDrop: drop,
    'data-dragging': dragging || undefined,
  }

  if (drop_)
    return (
      <form onSubmit={submit} {...dragProps} className={cn('rounded-[28px] bg-line p-0.5 has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-3 has-[input:focus-visible]:outline-sky', (dragging || pending) && 'composer-live', className)}>
        <div className="rounded-[26px] bg-ink p-[18px] text-sage">
          {hidden}
          <button
            type="button"
            aria-label={`Attach files. ${title}`}
            disabled={pending}
            onClick={pickFiles}
            className={cn(
              'grid w-full place-items-center gap-2.5 rounded-card border-[2.5px] border-dashed border-ink-line p-[22px] text-center text-on-ink transition enabled:hover:border-sage disabled:cursor-not-allowed',
              dragging && 'border-sun',
            )}
          >
            <span className="text-lg leading-tight font-bold">{title}</span>
            {kinds.length > 0 && (
              <span className="flex flex-wrap justify-center gap-1.5">
                {kinds.map((k) => <Tag key={k} tone="ink">{k}</Tag>)}
              </span>
            )}
          </button>
          {alert}
          <div className="mt-2.5 -mb-1.5 flex items-center gap-2">
            {field}
            {mic}
            {send}
          </div>
        </div>
      </form>
    )

  return (
    <>
      {alert}
      <form
        onSubmit={submit}
        {...dragProps}
        className={cn('flex items-center gap-1 rounded-2xl bg-deep p-[5px] text-on-ink transition has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-sky', dragging && 'ring-2 ring-sun', className)}
      >
        <button
          type="button"
          aria-label="Attach files"
          disabled={pending}
          onClick={pickFiles}
          className="grid size-11 shrink-0 place-items-center rounded-control text-sage hover:text-white disabled:opacity-50"
        >
          <Paperclip aria-hidden className="size-[18px]" strokeWidth={2} />
        </button>
        {hidden}
        {field}
        {mic}
        {send}
      </form>
    </>
  )
}
