import { forwardRef, useCallback, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { Camera, Check, LoaderCircle } from 'lucide-react'
import type { Clarification, SiteSnapshot } from '@/api/types'
import { useAnswerClarification, useFindingAction, useUploadEvidence } from '@/api/hooks'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { homeownerRequest, primaryAction, type StageItem } from './model'
import { usePickKeys } from './session'

export type Outcome = 'decided' | 'skipped' | 'waiting'
export type Run = (key: string, fn: () => Promise<unknown>, outcome?: Outcome) => void
type Shared = { siteId: string; busy: string | null; run: Run; keys: boolean }

// ---------- buttons on ink

type Tone = 'sun' | 'onInk' | 'quiet'

const TONE: Record<Tone, string> = {
  sun: '',
  onInk: 'border-ink-2 bg-deep hover:bg-ink-2 hover:border-sage/50',
  quiet: 'border-transparent bg-transparent font-semibold text-sage hover:bg-deep hover:text-white',
}

/** A full-width action with its keyboard digit on the right, like the Q1 board. */
export const KeyedButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { k?: number; tone?: Tone; saving?: boolean; hint?: ReactNode }
>(function KeyedButton({ k, tone = 'onInk', saving, hint, children, className, ...props }, ref) {
  return (
    <Button
      ref={ref}
      variant={tone === 'sun' ? 'sun' : 'onInk'}
      size="lg"
      aria-keyshortcuts={k ? String(k) : undefined}
      className={cn('w-full justify-between text-left', TONE[tone], props.disabled && tone !== 'sun' && 'border-ink-2 text-sage', className)}
      {...props}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        {saving && <LoaderCircle className="size-4 shrink-0 animate-spin" strokeWidth={2.4} aria-hidden />}
        <span className="truncate">{saving ? 'Saving…' : children}</span>
        {hint && !saving && <span className="hidden truncate text-[12.5px] font-medium opacity-70 @[520px]:inline">{hint}</span>}
      </span>
      {k !== undefined && (
        <kbd
          aria-hidden
          className={cn(
            'grid size-6 shrink-0 place-items-center rounded-[7px] border font-mono text-[11px] font-semibold',
            tone === 'sun' ? 'border-ink/25 text-ink' : 'border-sage/40 text-sage',
          )}
        >
          {k}
        </kbd>
      )}
    </Button>
  )
})

/** Keyboard picking for a list of buttons: the digit focuses its button, Enter presses it. */
function useButtonKeys(count: number, enabled: boolean) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const picked = useRef<number | null>(null)
  const onPick = useCallback((i: number) => {
    const el = refs.current[i]
    if (!el || el.disabled) return
    picked.current = i
    el.focus()
  }, [])
  const onEnter = useCallback((e: KeyboardEvent) => {
    const el = picked.current === null ? null : refs.current[picked.current]
    // Enter on another focused control keeps its native meaning.
    if (!el || el.disabled || (e.target instanceof HTMLElement && e.target !== el && e.target !== document.body)) return false
    el.click()
    return true
  }, [])
  usePickKeys({ count, onPick, onEnter, enabled })
  return (i: number) => (el: HTMLButtonElement | null) => {
    refs.current[i] = el
  }
}

// ---------- blocker findings

export function FindingActions({ snapshot, item, siteId, busy, run, keys, onSkip }: Shared & { snapshot: SiteSnapshot; item: StageItem; onSkip: () => void }) {
  const f = item.finding!
  const act = useFindingAction(siteId)
  const primary = primaryAction(f)
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState('')
  const noteId = useId()
  const reduce = useReducedMotionConfig()
  const bind = useButtonKeys(4, keys && !busy)
  const locked = busy !== null

  const accept = () => run('accept', () => act.mutateAsync({ findingId: f.id, cmd: { action: 'accept', note: primary.note } }))
  const ask = () =>
    run(
      'ask',
      () => act.mutateAsync({ findingId: f.id, cmd: { action: 'request_evidence', clarification: homeownerRequest(snapshot, f) } }),
      'waiting',
    )
  const dismiss = () => {
    const text = note.trim()
    if (!text) return
    run('dismiss', () => act.mutateAsync({ findingId: f.id, cmd: { action: 'dismiss', note: `Checked: ${text}` } }))
  }

  return (
    <div className="grid gap-2">
      <KeyedButton ref={bind(0)} k={1} tone="sun" onClick={accept} disabled={locked} saving={busy === 'accept'}>
        {primary.label}
      </KeyedButton>
      <KeyedButton
        ref={bind(1)}
        k={2}
        onClick={() => setNoteOpen((open) => !open)}
        disabled={locked}
        aria-expanded={noteOpen}
        aria-controls={noteId}
        saving={busy === 'dismiss'}
      >
        I checked: it’s fine
      </KeyedButton>
      <AnimatePresence initial={false}>
        {noteOpen && (
          <motion.form
            id={noteId}
            key="note"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reduce ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
            onSubmit={(e) => {
              e.preventDefault()
              dismiss()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setNoteOpen(false)
            }}
          >
            <div className="grid gap-2 rounded-card bg-deep p-3 ring-1 ring-ink-2">
              <label htmlFor={`${noteId}-note`} className="px-1 text-[12px] font-semibold text-sage">
                What did you check? This goes on the record.
              </label>
              <input
                id={`${noteId}-note`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What you saw, or who confirmed it"
                autoComplete="off"
                style={{ outline: 'none' }}
                className="min-h-11 rounded-btn border-2 border-ink-2 bg-ink px-3.5 text-[14.5px] text-white placeholder:text-sage/70 focus:border-sun focus:outline-none"
              />
              <div className="flex items-center gap-3">
                <Button type="submit" variant="ghost" disabled={locked || !note.trim()}>
                  <Check className="size-4" strokeWidth={2.6} aria-hidden />
                  Save: it’s fine
                </Button>
                {!note.trim() && <span className="text-[12.5px] text-sage">Add a short note to save.</span>}
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
      <KeyedButton
        ref={bind(2)}
        k={3}
        onClick={ask}
        disabled={locked || item.waitingOnHomeowner}
        saving={busy === 'ask'}
        hint={item.waitingOnHomeowner ? undefined : 'photo request by link'}
      >
        {item.waitingOnHomeowner ? 'Homeowner already asked' : 'Ask the homeowner'}
      </KeyedButton>
      <KeyedButton ref={bind(3)} k={4} tone="quiet" onClick={onSkip} disabled={locked} hint="skip for now, it stays open">
        I don’t know
      </KeyedButton>
    </div>
  )
}

// ---------- typed clarification controls (A2UI, D29)

export function ClarificationControls({ clarification: c, siteId, busy, run, keys }: Shared & { clarification: Clarification }) {
  const answer = useAnswerClarification(siteId)
  const send = (value: string | string[]) => run('answer', () => answer.mutateAsync({ clarificationId: c.id, answer: value }))
  const unknown = () => run('unknown', () => answer.mutateAsync({ clarificationId: c.id, answer: 'unknown' }), 'skipped')
  const shared = { busy, send, unknown, keys }
  switch (c.control.type) {
    case 'choice':
      return <ChoiceControl options={c.control.options} {...shared} />
    case 'number':
      return <NumberControl unit={c.control.unit} {...shared} />
    case 'upload':
      return <UploadControl accept={c.control.accept} siteId={siteId} run={run} clarificationId={c.id} {...shared} />
    case 'text':
      return <TextControl {...shared} />
  }
}

type ControlProps = { busy: string | null; send: (v: string | string[]) => void; unknown: () => void; keys: boolean }

function Unknown({ busy, unknown, k, bindRef }: { busy: string | null; unknown: () => void; k?: number; bindRef?: (el: HTMLButtonElement | null) => void }) {
  return (
    <KeyedButton ref={bindRef} k={k} tone="quiet" onClick={unknown} disabled={busy !== null} saving={busy === 'unknown'} hint="it stays open">
      I don’t know
    </KeyedButton>
  )
}

function ChoiceControl({ options, busy, send, unknown, keys }: ControlProps & { options: string[] }) {
  const [value, setValue] = useState<string | null>(null)
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const groupId = useId()
  const pick = useCallback(
    (i: number) => {
      if (i === options.length) return unknown()
      setValue(options[i])
      refs.current[i]?.focus()
    },
    [options, unknown],
  )
  const onEnter = useCallback(
    (e: KeyboardEvent) => {
      if (!value || (e.target instanceof HTMLButtonElement && e.target.getAttribute('role') !== 'radio')) return false
      send(value)
      return true
    },
    [value, send],
  )
  usePickKeys({ count: options.length + 1, onPick: pick, onEnter, enabled: keys && !busy })
  return (
    <div className="grid gap-3">
      <div role="radiogroup" aria-labelledby={groupId} className="grid gap-2">
        <span id={groupId} className="sr-only">Your answer</span>
        {options.map((option, i) => {
          const on = value === option
          return (
            <button
              key={option}
              ref={(el) => {
                refs.current[i] = el
              }}
              type="button"
              role="radio"
              aria-checked={on}
              aria-keyshortcuts={String(i + 1)}
              disabled={busy !== null}
              onClick={() => setValue(option)}
              className={cn(
                'flex min-h-13 items-center gap-3 rounded-btn border-2 px-4 text-left text-[15px] font-semibold transition-[background-color,border-color,color] duration-150',
                on ? 'border-sun bg-surface text-ink' : 'border-ink-2 bg-deep text-white hover:border-sage/50 hover:bg-ink-2',
              )}
            >
              <kbd
                aria-hidden
                className={cn(
                  'grid size-6 shrink-0 place-items-center rounded-[7px] font-mono text-[11px] font-semibold',
                  on ? 'bg-sun text-ink' : 'border border-sage/40 text-sage',
                )}
              >
                {i + 1}
              </kbd>
              <span className="flex-1">{option}</span>
              {on && <Check className="size-4 text-leaf" strokeWidth={2.8} aria-hidden />}
            </button>
          )
        })}
      </div>
      <KeyedButton tone="sun" onClick={() => value && send(value)} disabled={busy !== null || !value} saving={busy === 'answer'}>
        {value ? 'Save answer' : 'Pick an answer to save'}
      </KeyedButton>
      <Unknown busy={busy} unknown={unknown} k={options.length + 1} />
    </div>
  )
}

const NUMBER = /^\d+(?:[.,]\d+)?$/

function NumberControl({ unit, busy, send, unknown }: ControlProps & { unit: string }) {
  const [raw, setRaw] = useState('')
  const [touched, setTouched] = useState(false)
  const id = useId()
  const value = raw.trim().replace(/\s/g, '')
  const valid = NUMBER.test(value)
  const error = touched && value !== '' && !valid ? 'Enter a number, digits only.' : null
  return (
    <form
      className="grid min-w-0 gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        setTouched(true)
        if (valid) send(value.replace(',', '.'))
      }}
    >
      <label htmlFor={id} className="px-1 text-[12px] font-semibold text-sage">
        Your answer, in {unit}
      </label>
      <div
        className={cn(
          'flex h-18 min-w-0 items-center rounded-btn border-2 bg-surface pl-5 pr-5 transition-colors focus-within:border-sun',
          error ? 'border-coral' : 'border-surface',
        )}
      >
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          onBlur={() => setTouched(true)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder="0"
          disabled={busy !== null}
          size={1}
          // The sun border on the field is the focus indicator here.
          style={{ outline: 'none' }}
          className="tabular w-full min-w-0 flex-1 bg-transparent font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] text-ink placeholder:text-stone"
        />
        <span className="ml-3 text-[18px] font-bold text-muted" aria-hidden>
          {unit}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} className="px-1 text-[13px] font-semibold text-coral-soft">
          {error}
        </p>
      )}
      <KeyedButton type="submit" tone="sun" disabled={busy !== null || !valid} saving={busy === 'answer'}>
        {valid ? `Save ${value} ${unit}` : 'Type the number to save'}
      </KeyedButton>
      <Unknown busy={busy} unknown={unknown} />
    </form>
  )
}

function TextControl({ busy, send, unknown }: ControlProps) {
  const [text, setText] = useState('')
  const id = useId()
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) send(text.trim())
      }}
    >
      <label htmlFor={id} className="px-1 text-[12px] font-semibold text-sage">
        Your answer
      </label>
      <textarea
        id={id}
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Enter submits (UI_UX §8); Shift+Enter keeps a new line.
          if (e.key === 'Enter' && !e.shiftKey && text.trim()) {
            e.preventDefault()
            send(text.trim())
          }
        }}
        disabled={busy !== null}
        style={{ outline: 'none' }}
        className="resize-none rounded-btn border-2 border-surface bg-surface px-4 py-3 text-[15px] text-ink placeholder:text-stone focus:border-sun focus:outline-none"
        placeholder="A short answer is fine"
      />
      <KeyedButton type="submit" tone="sun" disabled={busy !== null || !text.trim()} saving={busy === 'answer'}>
        {text.trim() ? 'Save answer' : 'Type an answer to save'}
      </KeyedButton>
      <Unknown busy={busy} unknown={unknown} />
    </form>
  )
}

const ACCEPT = { photo: 'image/*', video: 'video/*', both: 'image/*,video/*' } as const
const ACCEPT_WORD = { photo: 'a photo', video: 'a clip', both: 'a photo or clip' } as const

function UploadControl({
  accept,
  siteId,
  run,
  clarificationId,
  busy,
  unknown,
}: ControlProps & { accept: keyof typeof ACCEPT; siteId: string; run: Run; clarificationId: string }) {
  const upload = useUploadEvidence(siteId)
  const answer = useAnswerClarification(siteId)
  const [files, setFiles] = useState<File[]>([])
  const id = useId()
  const send = () =>
    run('answer', async () => {
      const added = await upload.mutateAsync(files)
      await answer.mutateAsync({ clarificationId, answer: added.map((e) => e.id) })
    })
  return (
    <div className="grid gap-3">
      <label
        htmlFor={id}
        className="flex min-h-24 cursor-pointer items-center gap-4 rounded-card border-2 border-dashed border-sage/50 bg-deep px-5 py-4 transition-colors hover:border-sun focus-within:border-sun"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-btn bg-sun text-ink">
          <Camera className="size-5" strokeWidth={2.2} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-bold text-white">
            {files.length ? files.map((f) => f.name).join(', ') : `Add ${ACCEPT_WORD[accept]}`}
          </span>
          <span className="block text-[12.5px] text-sage">
            {files.length ? 'Ready to send. Pick again to change.' : 'From this device. It becomes evidence for this visit.'}
          </span>
        </span>
        <input
          id={id}
          type="file"
          accept={ACCEPT[accept]}
          multiple
          className="sr-only"
          disabled={busy !== null}
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
        />
      </label>
      <KeyedButton tone="sun" onClick={send} disabled={busy !== null || files.length === 0} saving={busy === 'answer'}>
        {files.length ? `Send ${files.length === 1 ? 'it' : `${files.length} files`}` : `Add ${ACCEPT_WORD[accept]} to send`}
      </KeyedButton>
      <Unknown busy={busy} unknown={unknown} />
    </div>
  )
}
