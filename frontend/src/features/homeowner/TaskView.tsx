import { useEffect, useId, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { Camera, Check, ChevronLeft, CircleHelp, ImagePlus, Info, LoaderCircle, MapPin, RefreshCw, Video } from 'lucide-react'
import type { ClarificationControl } from '@/api/types'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { FramingGuide } from './FramingGuide'
import { capitalise, placedZone, taskNoun, timeLabel, whereLabel, type SentAnswer, type Task } from './model'
import { ActionBar, BIG, Ripple, SentValue, Track } from './parts'

type Answer = string | File[] | 'unknown'

export type TaskViewProps = {
  task: Task
  total: number
  firstName: string
  next: Task | null
  onBack: () => void
  onNext: () => void
  onSubmit: (answer: Answer, sent: SentAnswer) => Promise<void>
}

function acceptOf(control: Extract<ClarificationControl, { type: 'upload' }>) {
  return control.accept === 'photo' ? 'image/*' : control.accept === 'video' ? 'video/*' : 'image/*,video/*'
}

function takeLabel(control: Extract<ClarificationControl, { type: 'upload' }>) {
  return control.accept === 'video' ? 'Record or choose a video' : control.accept === 'both' ? 'Take a photo or video' : 'Take or choose a photo'
}

function matches(file: File, accept: 'photo' | 'video' | 'both') {
  const isImage = file.type.startsWith('image/')
  const isVideo = file.type.startsWith('video/')
  return accept === 'photo' ? isImage : accept === 'video' ? isVideo : isImage || isVideo
}

/** "409 An analysis is already running." → "An analysis is already running." */
function friendly(error: unknown) {
  const message = error instanceof Error ? error.message : 'Something went wrong.'
  return message.replace(/^\d{3}\s+/, '')
}

export function TaskView(props: TaskViewProps) {
  const { task, total, onBack } = props
  return (
    <>
      <nav className="flex items-center justify-between px-3 pt-1">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1 rounded-btn px-2 text-[14px] font-semibold text-ink hover:bg-sand"
        >
          <ChevronLeft aria-hidden className="size-[18px]" strokeWidth={2.4} />
          Your home
        </button>
        <span className="px-2 text-[12.5px] font-semibold text-muted tabular">
          {task.n} of {total}
        </span>
      </nav>
      {task.status === 'open' ? <OpenTask {...props} /> : <DoneTask {...props} />}
    </>
  )
}

function OpenTask({ task, firstName, onSubmit }: TaskViewProps) {
  const { request } = task
  const control = request.control
  const reduce = useReducedMotion()
  const inputId = useId()
  const fileRef = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<{ file: File; url: string | null } | null>(null)
  const [value, setValue] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)

  const trimmed = value.trim()
  const validNumber = control.type !== 'number' || (trimmed !== '' && Number.isFinite(Number(trimmed.replace(',', '.'))))
  const hasAnswer = unknown || (control.type === 'upload' ? photo !== null : trimmed !== '' && validNumber)

  const pickFile = (list: FileList | null) => {
    const file = list?.[0]
    if (!file || control.type !== 'upload') return
    if (!matches(file, control.accept)) {
      setFileError(control.accept === 'video' ? 'That file isn’t a video. Choose a video instead.' : 'That file isn’t a photo. Choose a photo instead.')
      return
    }
    // shortcut: object URLs live until the tab closes (the sent state shows them); fine for a one-visit page.
    const url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null
    if (photo?.url) URL.revokeObjectURL(photo.url)
    setPhoto({ file, url })
    setFileError(null)
    setError(null)
    setUnknown(false)
  }

  const send = async () => {
    if (!hasAnswer || pending) return
    setPending(true)
    setError(null)
    const normalised = control.type === 'number' ? trimmed.replace(',', '.') : trimmed
    const answer: Answer = unknown ? 'unknown' : control.type === 'upload' ? [photo!.file] : normalised
    const sent: SentAnswer = unknown
      ? { kind: 'unknown' }
      : control.type === 'upload'
        ? { kind: 'photo', url: photo!.url, name: photo!.file.name }
        : { kind: 'value', text: normalised }
    try {
      await onSubmit(answer, sent)
    } catch (err) {
      setError(friendly(err))
      setPending(false)
    }
  }

  // Questions with options answer with the number keys (UI_UX §8).
  useEffect(() => {
    if (control.type !== 'choice') return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const i = Number(e.key) - 1
      if (Number.isInteger(i) && i >= 0 && i < control.options.length) {
        setValue(control.options[i])
        setUnknown(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [control])

  const rise = reduce ? {} : { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] as const } }

  return (
    <>
      <motion.main {...rise} className="flex flex-col gap-4 px-5 pt-3 pb-4" aria-labelledby={`${inputId}-q`}>
        <p className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted">
          <MapPin aria-hidden className="size-3.5" strokeWidth={2.4} />
          {whereLabel(request)}
        </p>
        <h1 id={`${inputId}-q`} className="-mt-2 font-display text-[26px] leading-[1.1] font-extrabold text-balance">
          {request.question}
        </h1>

        {control.type === 'upload' ? (
          <>
            {photo ? (
              <PhotoPreview photo={photo} onReplace={() => fileRef.current?.click()} />
            ) : (
              <FramingGuide outside={placedZone(request.zone) === 'outside'} className={cn(unknown && 'opacity-50')} />
            )}
            {request.example && !photo && (
              <p className="-mt-1 flex items-start gap-2 text-[15px] leading-snug text-ink">
                <Info aria-hidden className="mt-[3px] size-4 shrink-0 text-muted" strokeWidth={2.2} />
                {request.example}
              </p>
            )}
            <input
              ref={fileRef}
              id={inputId}
              type="file"
              accept={acceptOf(control)}
              capture="environment"
              className="sr-only"
              tabIndex={-1}
              aria-label={takeLabel(control)}
              onChange={(e) => {
                pickFile(e.target.files)
                e.target.value = ''
              }}
            />
            {fileError && (
              <p role="alert" className="rounded-btn bg-coral-soft px-3.5 py-2.5 text-[13.5px] font-semibold text-coral-text">
                {fileError}
              </p>
            )}
          </>
        ) : (
          <>
            {request.example && <p className="-mt-1 text-[15px] leading-snug text-muted">{request.example}</p>}
            <ValueControl
              control={control}
              value={unknown ? '' : value}
              invalid={trimmed !== '' && !validNumber}
              onChange={(next) => {
                setValue(next)
                if (next) setUnknown(false)
                setError(null)
              }}
            />
          </>
        )}

        <button
          type="button"
          aria-pressed={unknown}
          onClick={() => {
            setUnknown((u) => !u)
            setError(null)
          }}
          className={cn(
            'flex min-h-14 w-full items-center gap-3 rounded-card border-2 px-4 text-left text-[15px] font-semibold transition-colors duration-150',
            unknown ? 'border-ink bg-surface text-ink' : 'border-dashed border-stone text-muted hover:border-ink hover:text-ink',
          )}
        >
          <CircleHelp aria-hidden className="size-5 shrink-0" strokeWidth={2.2} />
          <span className="flex-1">
            I don’t know
            <span className="block text-[12.5px] font-normal text-muted">That’s a fine answer. {capitalise(firstName)} will sort it out.</span>
          </span>
          {unknown && <Check aria-hidden className="size-5 text-leaf" strokeWidth={3} />}
        </button>
      </motion.main>

      <ActionBar
        hint={
          error ? (
            <div role="alert" className="mb-2.5 flex items-center gap-3 rounded-card border border-coral/30 bg-coral-soft py-2 pr-2 pl-3.5">
              <p className="flex-1 text-[13.5px] leading-snug text-coral-text">
                <b className="font-bold">Not sent yet.</b> {error}
              </p>
              <Button variant="ghost" className="min-h-11 shrink-0 border-coral-text text-coral-text" onClick={() => void send()} disabled={pending}>
                <RefreshCw aria-hidden className="size-4" />
                Retry
              </Button>
            </div>
          ) : !hasAnswer && control.type !== 'upload' ? (
            <p className="mb-2 text-center text-[12.5px] text-muted">Pick an answer, or tap “I don’t know”.</p>
          ) : null
        }
      >
        {control.type === 'upload' && !photo && !unknown ? (
          <Button variant="sun" size="lg" className={BIG} onClick={() => fileRef.current?.click()}>
            {control.accept === 'video' ? <Video aria-hidden className="size-5" /> : <Camera aria-hidden className="size-5" />}
            {takeLabel(control)}
          </Button>
        ) : (
          <Button variant="sun" size="lg" className={BIG} disabled={!hasAnswer} aria-busy={pending} onClick={() => void send()}>
            {pending ? (
              <>
                <LoaderCircle aria-hidden className="size-5 animate-spin" />
                Sending…
              </>
            ) : (
              `Send to ${firstName}`
            )}
          </Button>
        )}
      </ActionBar>
    </>
  )
}

function PhotoPreview({ photo, onReplace }: { photo: { file: File; url: string | null }; onReplace: () => void }) {
  const isVideo = photo.file.type.startsWith('video/')
  return (
    <figure className="relative overflow-hidden rounded-tile border-2 border-ink bg-ink shadow-sticker">
      {photo.url && isVideo && <video src={photo.url} controls preload="metadata" className="aspect-[4/3] w-full object-contain" />}
      {photo.url && !isVideo && <img src={photo.url} alt="Your photo, not sent yet" className="aspect-[4/3] w-full object-cover" />}
      {!photo.url && <div className="aspect-[4/3] w-full" />}
      <figcaption className="absolute top-3 left-3 rounded-full bg-surface/95 px-3 py-1 text-[12.5px] font-semibold text-ink">
        Your photo · not sent yet
      </figcaption>
      <button
        type="button"
        onClick={onReplace}
        className="absolute right-3 bottom-3 inline-flex min-h-11 items-center gap-2 rounded-btn bg-surface/95 px-3.5 text-[14px] font-semibold text-ink hover:bg-surface"
      >
        <ImagePlus aria-hidden className="size-4" />
        Choose another
      </button>
    </figure>
  )
}

function ValueControl({
  control,
  value,
  invalid,
  onChange,
}: {
  control: Exclude<ClarificationControl, { type: 'upload' }>
  value: string
  invalid: boolean
  onChange: (next: string) => void
}) {
  const id = useId()
  if (control.type === 'choice') {
    return (
      <div role="group" aria-label="Answer options" className="grid gap-2.5">
        {control.options.map((option, i) => {
          const selected = value === option
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option)}
              className={cn(
                'flex min-h-14 w-full items-center gap-3 rounded-card border-2 bg-surface px-4 text-left text-[16px] font-semibold transition-[box-shadow,border-color,transform] duration-150 active:translate-y-px',
                selected ? 'border-ink shadow-sticker-sm' : 'border-line hover:border-stone',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-[9px] font-mono text-[12px] font-semibold',
                  selected ? 'bg-ink text-white' : 'bg-sand text-muted',
                )}
              >
                {selected ? <Check className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              {option}
            </button>
          )
        })}
      </div>
    )
  }
  if (control.type === 'number') {
    return (
      <div>
        <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-semibold text-muted">
          Your answer in {control.unit}
        </label>
        <div
          className={cn(
            'flex min-h-16 items-center rounded-card border-2 bg-surface pr-4 transition-shadow focus-within:border-ink focus-within:shadow-[0_0_0_4px_var(--color-sky-soft)]',
            invalid ? 'border-coral' : 'border-line',
          )}
        >
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${id}-err` : undefined}
            style={{ outline: 'none' }}
            className="min-w-0 flex-1 bg-transparent px-4 py-3 font-display text-[28px] font-extrabold tabular placeholder:text-stone"
          />
          <span className="text-[15px] font-semibold text-muted">{control.unit}</span>
        </div>
        {invalid && (
          <p id={`${id}-err`} className="mt-1.5 text-[13px] font-semibold text-coral-text">
            Numbers only, for example 4200.
          </p>
        )}
      </div>
    )
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-semibold text-muted">
        Your answer
      </label>
      <textarea
        id={id}
        rows={3}
        placeholder="A few words are enough"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ outline: 'none' }}
        className="w-full resize-none rounded-card border-2 border-line bg-surface px-4 py-3 text-[16px] leading-snug transition-shadow placeholder:text-stone focus:border-ink focus:shadow-[0_0_0_4px_var(--color-sky-soft)]"
      />
    </div>
  )
}

function DoneTask({ task, firstName, next, onBack, onNext }: TaskViewProps) {
  const reduce = useReducedMotion()
  const confirmed = task.status === 'confirmed'
  const name = capitalise(firstName)
  const sentAt = task.sent ? timeLabel(task.sent.at) : undefined
  return (
    <>
      <main className="flex flex-col gap-4 px-5 pt-4 pb-4">
        <div className="relative mx-auto mt-2 size-[76px]">
          {!confirmed && <Ripple delay={0.35} />}
          <motion.span
            className={cn('grid size-full place-items-center rounded-full', confirmed ? 'bg-leaf' : 'bg-sun')}
            initial={reduce ? false : { scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 18 }}
          >
            <svg viewBox="0 0 50 50" className="size-10" aria-hidden>
              <motion.path
                d="M12 26 L22 35 L39 16"
                fill="none"
                stroke={confirmed ? 'var(--color-white)' : 'var(--color-ink)'}
                strokeWidth={6}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduce ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.45, delay: 0.25, ease: 'easeOut' }}
              />
            </svg>
          </motion.span>
        </div>
        <div className="text-center">
          <h1 className="font-display text-[30px] leading-[1.05] font-extrabold" aria-live="polite">
            {confirmed ? `${name} confirmed this` : `Sent to ${name}`}
          </h1>
          <p className="mx-auto mt-2 max-w-[34ch] text-[15px] leading-snug text-balance text-muted">
            {confirmed
              ? 'It is part of your plan now. Nothing else is needed for this one.'
              : `${name} checks it, usually the same day. If anything needs another go, you’ll get a text.`}
          </p>
        </div>
        <SentValue task={task} />
        {task.sent?.simulated && (
          <p className="rounded-btn bg-sun-soft px-3.5 py-2.5 text-[13px] text-sun-text">
            Preview only: nothing was sent, because the invitation service isn’t available here.
          </p>
        )}
        <Track
          steps={[
            { label: task.sent?.answer.kind === 'unknown' ? 'You answered' : 'You sent it', detail: sentAt, state: 'done' },
            { label: confirmed ? `${name} confirmed it` : `${name} checks it`, detail: confirmed ? undefined : 'Usually the same day', state: confirmed ? 'done' : 'now' },
            { label: 'Your plan gets ready', detail: `${name} will be in touch`, state: confirmed ? 'now' : 'later' },
          ]}
        />
      </main>
      <ActionBar>
        {next ? (
          <>
            <Button variant="sun" size="lg" className={BIG} onClick={onNext}>
              Next: the {taskNoun(next.request)}
            </Button>
            <Button variant="link" className="min-h-11" onClick={onBack}>
              Back to your home
            </Button>
          </>
        ) : (
          <Button variant="sun" size="lg" className={BIG} onClick={onBack}>
            See your home
          </Button>
        )}
      </ActionBar>
    </>
  )
}

