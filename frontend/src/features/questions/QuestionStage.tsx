// Q3 evidence-first question stage (UI_UX §5 item 5, board ui-ux/canvas/questions.html#Q3).
// No pins: they need validated coordinates, which the snapshot does not carry.
import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  keys,
  useAnswerClarification,
  useClarificationA2ui,
  useCreateClarification,
  useDraftFollowup,
  useFindingAction,
  useUploadEvidence,
} from '@/api/hooks'
import type { Clarification, Evidence, EvidenceRef, Finding, SiteSnapshot } from '@/api/types'
import { Button, Cite, citeLabel, Eyebrow, Field, Kbd, TextArea, TextInput, Tile } from '@/components/ui'
import { X1_COPY } from '@/features/assistant'
import { Enter, findingIn, questionStage } from '@/lib/motion'
import { cn, priorityLabel } from '@/lib/utils'
import { parseA2uiSurface } from './A2uiClarification'
import { entryEvidence, entryId, entryTitle, questionQueue, type QueueEntry } from './order'

type Status = { tone: 'error' | 'info'; text: string; retry?: () => void }
type Run = <T>(fn: () => Promise<T>, done?: string) => Promise<T | undefined>

export const CONFLICT_COPY = "This changed meanwhile — here's the latest."

// HttpError and the mock both prefix revision conflicts with "409 ".
const isConflict = (err: unknown) => err instanceof Error && err.message.startsWith('409')

export function QuestionStage({
  snapshot,
  activeId,
  onActiveChange,
  onDone,
}: {
  snapshot: SiteSnapshot
  /** A finding or clarification id (`?view=question:<id>`); unknown or answered ids fall back to the first in the queue. */
  activeId?: string
  onActiveChange?: (id: string) => void
  onDone: () => void
}) {
  const siteId = snapshot.site.id
  const qc = useQueryClient()
  const queue = questionQueue(snapshot)
  const [localId, setLocalId] = useState<string>()
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)

  const index = Math.max(0, queue.findIndex((e) => entryId(e) === (activeId ?? localId)))
  const current = queue[index]

  const select = (id: string) => {
    setStatus(null)
    setLocalId(id)
    onActiveChange?.(id)
  }

  // Failures stay on the card; a revision conflict refetches the snapshot instead of offering a stale retry.
  const run: Run = async (fn, done) => {
    setStatus(null)
    setBusy(true)
    try {
      const result = await fn()
      if (done) setStatus({ tone: 'info', text: done })
      return result
    } catch (err) {
      if (isConflict(err)) {
        void qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
        setStatus({ tone: 'info', text: CONFLICT_COPY })
      } else {
        const reason = err instanceof Error ? err.message : 'Unknown error.'
        setStatus({ tone: 'error', text: X1_COPY.saveFailed(reason), retry: () => void run(fn, done) })
      }
      return undefined
    } finally {
      setBusy(false)
    }
  }

  if (!current)
    return (
      <section className="grid min-h-80 place-content-center justify-items-center gap-4 rounded-tile bg-sand p-8 text-center">
        {status && <StatusLine status={status} />}
        <h2 className="font-display text-3xl font-extrabold tracking-tight">Nothing needs you right now.</h2>
        <Button variant="sun" onClick={onDone}>Open the report</Button>
      </section>
    )

  const next = queue[index + 1] ?? (queue.length > 1 ? queue[0] : undefined)
  const skip = () => {
    if (next) select(entryId(next))
    setStatus({ tone: 'info', text: next ? 'Left open. It still needs you; here is the next one.' : 'Left open. It still needs you.' })
  }
  const blocks = current.kind === 'finding' && current.finding.blocksReadiness
  const refs = entryEvidence(snapshot, current)
  const shown = backdropRef(snapshot, refs)
  const others = refs.filter((r) => r !== shown).slice(0, 2)
  const waiting = snapshot.clarifications.filter((c) => c.respondent === 'homeowner' && c.state === 'open')

  return (
    <section aria-label="Questions" className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Enter key={entryId(current)} preset={questionStage.stage} className="relative grid h-[34rem] overflow-hidden rounded-tile bg-deep">
        <Backdrop key={shown ? `${shown.evidenceId}-${shown.tSeconds ?? ''}` : 'none'} snapshot={snapshot} evidenceRef={shown} />
        <div className="relative z-10 m-[18px] flex flex-wrap items-end gap-x-4 gap-y-3 self-end rounded-tile bg-bg/94 px-5 py-[18px] shadow-[0_18px_40px_-14px_rgb(0_0_0/45%)] backdrop-blur-[14px]">
          <div className="min-w-0 flex-[1_1_15rem]">
            <p className={cn('text-xs font-bold', blocks ? 'text-coral-text' : 'text-muted')}>
              {index + 1} of {queue.length} · {blocks ? 'Blocks planning' : current.kind === 'finding' && current.finding.kind === 'quality' ? 'Photo quality' : 'Needs you'}
            </p>
            <h2 className="font-display text-[30px] leading-[1.05] tracking-[-0.02em]">{entryTitle(current)}</h2>
          </div>
          {current.kind === 'finding' ? (
            <FindingControls key={current.finding.id} siteId={siteId} finding={current.finding} run={run} busy={busy} onSkip={skip} />
          ) : (
            <ClarificationControls key={current.clarification.id} siteId={siteId} clarification={current.clarification} run={run} busy={busy} />
          )}
          {status && <StatusLine status={status} />}
        </div>
      </Enter>
      <Enter as="aside" preset={questionStage.tray} className="flex flex-col gap-3.5 lg:h-[34rem]">
        {current.kind === 'finding' && (
          <Tile>
            <Eyebrow as="h3" caps={false} className="mb-2.5">Why I'm asking</Eyebrow>
            <p className="text-[13.5px]">{current.finding.whyItMatters}</p>
            <p className="mt-2 text-[13px] text-muted">Next step: {current.finding.nextStep}</p>
          </Tile>
        )}
        {current.kind === 'clarification' && current.clarification.example && (
          <Tile>
            <Eyebrow as="h3" caps={false} className="mb-2.5">Example</Eyebrow>
            <p className="text-[13.5px]">{current.clarification.example}</p>
          </Tile>
        )}
        {others.length > 0 && (
          <Tile className="min-h-24 overflow-y-auto">
            <Eyebrow as="h3" caps={false} className="mb-2.5">Other evidence</Eyebrow>
            <ul className="grid gap-2">
              {others.map((ref) => (
                <OtherEvidence key={`${ref.evidenceId}-${ref.tSeconds ?? ''}-${ref.segmentIndex ?? ''}`} snapshot={snapshot} evidenceRef={ref} />
              ))}
            </ul>
          </Tile>
        )}
        <Tile className="flex min-h-44 shrink-0 grow basis-0 flex-col gap-2 overflow-y-auto">
          <nav aria-label="Up next" className="contents">
            <Eyebrow as="h3" caps={false} className="mb-0.5">Up next</Eyebrow>
            <ul className="grid gap-2">
              {queue.map((e) => {
                const now = e === current
                return (
                  <Enter as="li" preset={findingIn} key={entryId(e)}>
                    <button type="button" aria-current={now ? 'step' : undefined} onClick={() => select(entryId(e))}
                      className={cn('flex w-full items-center gap-2.5 rounded-[13px] px-3 py-2.5 text-left text-[13px] font-medium',
                        now ? 'bg-surface outline-2 -outline-offset-2 outline-ink' : 'bg-sand hover:bg-sun-soft')}>
                      <NeedIcon entry={e} />
                      <span className="min-w-0 grow">
                        {entryTitle(e)}
                        <small className="block text-xs font-normal text-muted">{needLine(e)}</small>
                      </span>
                      {now && <span className="text-xs font-bold">Now</span>}
                    </button>
                  </Enter>
                )
              })}
              {waiting.map((c) => (
                <li key={c.id} className="flex items-center gap-2.5 rounded-[13px] bg-sand px-3 py-2.5 text-[13px] font-medium">
                  <span aria-hidden className="grid size-[26px] shrink-0 place-items-center rounded-lg bg-leaf font-display text-xs text-white">↗</span>
                  <span className="min-w-0 grow">
                    {c.question}
                    <small className="block text-xs font-normal text-muted">Asked the homeowner</small>
                  </span>
                  <span className="text-xs font-bold">Waiting</span>
                </li>
              ))}
            </ul>
          </nav>
        </Tile>
      </Enter>
    </section>
  )
}

/** Board `.need i`: a 26 px tile coloured by kind; the line under the title says the same in words. */
function NeedIcon({ entry }: { entry: QueueEntry }) {
  const c = entry.kind === 'clarification' ? entry.clarification.control : undefined
  const [glyph, tone] =
    entry.kind === 'finding'
      ? ['!', entry.finding.blocksReadiness ? 'bg-coral text-white' : 'bg-sun text-ink']
      : [c?.type === 'number' ? c.unit.slice(0, 3) : '?', 'bg-sky text-white']
  return <span aria-hidden className={cn('grid size-[26px] shrink-0 place-items-center rounded-lg font-display text-xs', tone)}>{glyph}</span>
}

const CONTROL: Record<Clarification['control']['type'], string> = { choice: 'Choice', number: 'Number', upload: 'Photo', text: 'In words' }

function needLine(e: QueueEntry): string {
  if (e.kind === 'finding') {
    const { actor, blocksReadiness, severity } = e.finding
    return `${actor === 'consultant' ? 'You' : `${actor[0].toUpperCase()}${actor.slice(1)}`} · ${blocksReadiness ? 'blocks planning' : priorityLabel(severity)}`
  }
  const c = e.clarification.control
  return c.type === 'number' ? `Number in ${c.unit} · for you` : `${CONTROL[c.type]} · for you`
}

function StatusLine({ status }: { status: Status }) {
  return (
    <div role={status.tone === 'error' ? 'alert' : 'status'} className={cn('flex basis-full flex-wrap items-center gap-2 text-sm font-semibold', status.tone === 'error' && 'text-coral-text')}>
      {status.text}
      {status.retry && <Button variant="secondary" onClick={status.retry}>{X1_COPY.retry}</Button>}
    </div>
  )
}

const keyframeOf = (ev: Evidence, ref: EvidenceRef) => ev.keyframes?.find((k) => k.tSeconds === ref.tSeconds) ?? ev.keyframes?.[0]

/** The picture for a cited source: the photo, or the cited video still; text sources have none. */
function imageOf(snapshot: SiteSnapshot, ref: EvidenceRef) {
  const ev = snapshot.evidence.find((e) => e.id === ref.evidenceId)
  const src = ev?.kind === 'photo' ? ev.url ?? ev.thumbUrl : ev?.kind === 'video' ? keyframeOf(ev, ref)?.url ?? ev.thumbUrl : undefined
  return { ev, src }
}

const quoteOf = (snapshot: SiteSnapshot, ref: EvidenceRef) =>
  ref.quote ?? snapshot.evidence.find((e) => e.id === ref.evidenceId)?.segments?.find((s) => s.index === ref.segmentIndex)?.text

/** The source the stage shows: the first photo or still, else the first quote. */
function backdropRef(snapshot: SiteSnapshot, refs: EvidenceRef[]) {
  return refs.find((r) => imageOf(snapshot, r).src) ?? refs.find((r) => quoteOf(snapshot, r))
}

/** The cited evidence is the screen (Q3): the photo full-bleed; a portrait shot is shown whole over its own blur. */
function Backdrop({ snapshot, evidenceRef }: { snapshot: SiteSnapshot; evidenceRef?: EvidenceRef }) {
  const [portrait, setPortrait] = useState(false)
  if (!evidenceRef) return null
  const { ev, src } = imageOf(snapshot, evidenceRef)
  return (
    <>
      {src ? (
        <>
          {portrait && <img src={src} alt="" aria-hidden className="absolute inset-0 size-full scale-110 object-cover blur-2xl" />}
          <img src={src} alt={ev?.label ?? evidenceRef.evidenceId}
            onLoad={(e) => setPortrait(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth)}
            className={cn('absolute inset-0 size-full', portrait ? 'object-contain' : 'object-cover')} />
        </>
      ) : (
        <blockquote className="absolute inset-x-8 top-20 font-display text-[28px] leading-snug text-white">“{quoteOf(snapshot, evidenceRef)}”</blockquote>
      )}
      <span className="absolute top-[18px] left-[18px] z-10 rounded-xl bg-ink/85 px-[11px] py-1.5 text-xs font-semibold text-white">{citeLabel(evidenceRef)}</span>
    </>
  )
}

/** Board "Other evidence": the thumbnail beside what the source says. */
function OtherEvidence({ snapshot, evidenceRef }: { snapshot: SiteSnapshot; evidenceRef: EvidenceRef }) {
  const { ev, src } = imageOf(snapshot, evidenceRef)
  const quote = quoteOf(snapshot, evidenceRef)
  const text = quote ? `“${quote}”` : evidenceRef.note ?? ev?.label
  return (
    <li className="flex gap-2">
      {src && <img src={src} alt={ev?.label ?? evidenceRef.evidenceId} className="h-[70px] w-20 shrink-0 rounded-[10px] object-cover" />}
      <div className="grid min-w-0 grow content-start justify-items-start gap-1 rounded-[10px] bg-sand p-2 text-[12.5px]">
        <Cite evidence={evidenceRef} />
        {text && <span className={cn(quote && 'italic')}>{text}</span>}
      </div>
    </li>
  )
}

const homeownerKind = (f: Finding) => (f.kind === 'quality' || /photo/i.test(`${f.title} ${f.nextStep}`) ? 'request_photo' : 'free_text')
const retakePrompt = (f: Finding) =>
  f.nextStep?.trim() || `Please send a clear, well-lit retake photo for: ${f.title}.`

function FindingControls({
  siteId, finding, run, busy, onSkip,
}: { siteId: string; finding: Finding; run: Run; busy: boolean; onSkip: () => void }) {
  const act = useFindingAction(siteId)
  const create = useCreateClarification(siteId)
  const draft = useDraftFollowup(siteId)
  const [mode, setMode] = useState<'dismiss' | 'ask' | null>(null)
  const [text, setText] = useState('')
  const isQuality = finding.kind === 'quality'

  // D26: an accepted blocker still blocks the handover; only a dismissed one unblocks it.
  const accept = () =>
    run(
      () => act.mutateAsync({ findingId: finding.id, cmd: { action: 'accept' } }),
      finding.blocksReadiness ? `Accepted: ${finding.title}. It still blocks planning until it is resolved.` : undefined,
    )
  const dismiss = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) void run(() => act.mutateAsync({ findingId: finding.id, cmd: { action: 'dismiss', note: text.trim() } }))
  }
  const ask = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const kind = homeownerKind(finding)
    const created = await run(() =>
      create.mutateAsync({ kind, question: text.trim(), options: [], respondent: 'homeowner', itemIds: finding.itemIds, findingId: finding.id }),
    )
    if (!created) return
    setMode(null)
    setText('')
    // Separate step so a failed draft retries without creating a second request.
    await run(() => draft.mutateAsync({ clarificationIds: [created.id] }), 'Asked the homeowner. The SMS draft is in the chat for you to approve.')
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={isQuality ? 'ghost' : 'sun'} disabled={busy} onClick={() => void accept()}>
          {finding.blocksReadiness ? 'Accept — still blocks until resolved' : 'Accept'}
        </Button>
        <Button variant="ghost" disabled={busy} aria-pressed={mode === 'dismiss'} onClick={() => setMode(mode === 'dismiss' ? null : 'dismiss')}>
          Dismiss
        </Button>
        <Button
          variant={isQuality ? 'sun' : 'ghost'}
          disabled={busy}
          aria-pressed={mode === 'ask'}
          onClick={() => {
            if (mode === 'ask') {
              setMode(null)
            } else {
              if (isQuality && !text.trim()) setText(retakePrompt(finding))
              setMode('ask')
            }
          }}
        >
          {isQuality ? 'Request a retake' : 'Ask homeowner'}
        </Button>
        <Button variant="link" className="text-[13px]" disabled={busy} onClick={onSkip}>I don't know</Button>
      </div>
      {mode && (
        <form className="flex basis-full flex-wrap items-end gap-2" onSubmit={mode === 'dismiss' ? dismiss : (e) => void ask(e)}>
          <Field className="min-w-0 flex-[1_1_18rem]"
            label={mode === 'dismiss' ? 'Why is this not an issue? (required)' : homeownerKind(finding) === 'request_photo' ? 'What should the homeowner photograph?' : 'What should the homeowner tell you?'}>
            <TextArea rows={2} required value={text} onChange={(e) => setText(e.target.value)} className="font-medium" />
          </Field>
          <Button type="submit" variant="ink" disabled={busy || !text.trim()}>
            {mode === 'dismiss' ? 'Dismiss finding' : 'Create request'}
          </Button>
        </form>
      )}
    </>
  )
}

function ClarificationControls({
  siteId, clarification, run, busy,
}: { siteId: string; clarification: Clarification; run: Run; busy: boolean }) {
  const answerMut = useAnswerClarification(siteId)
  const upload = useUploadEvidence(siteId)
  const a2uiQuery = useClarificationA2ui(siteId, clarification.id)
  const surface = parseA2uiSurface(a2uiQuery.data)
  const [value, setValue] = useState('')
  const [selectedChoices, setSelectedChoices] = useState<string[]>([])
  const [file, setFile] = useState<File>()
  const c = clarification.control
  const answer = (a: string | string[] | 'unknown') => run(() => answerMut.mutateAsync({ clarificationId: clarification.id, answer: a }))
  const sendFile = (f: File) =>
    run(async () => {
      const evidence = await upload.mutateAsync([f])
      return answerMut.mutateAsync({ clarificationId: clarification.id, answer: evidence.map((e) => e.id) })
    })
  const unit = c.type === 'number' ? c.unit : surface?.textField?.unit ?? ''
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (value.trim()) void answer(c.type === 'number' || surface?.textField?.number ? `${value.trim()}${unit ? ` ${unit}` : ''}` : value.trim())
  }
  const idk = (
    <Button variant="link" className="text-[13px]" disabled={busy} onClick={() => void answer('unknown')}>
      {surface?.unknownLabel ?? "I don't know"}
    </Button>
  )

  if (surface?.choice && surface.choice.multiple) {
    return (
      <div data-a2ui-surface={surface.surfaceId} role="group" aria-label="Your answer" className="flex basis-full flex-wrap items-center gap-2">
        {surface.choice.options.map((o) => {
          const picked = selectedChoices.includes(o.label)
          return (
            <Button
              key={o.value}
              variant={picked ? 'ink' : 'ghost'}
              aria-pressed={picked}
              disabled={busy}
              onClick={() => setSelectedChoices((prev) => (picked ? prev.filter((x) => x !== o.label) : [...prev, o.label]))}
            >
              {o.label}
            </Button>
          )
        })}
        <Button variant="sun" disabled={busy || selectedChoices.length === 0} onClick={() => void answer(selectedChoices.join(', '))}>
          {surface.submitLabel}
        </Button>
        {idk}
      </div>
    )
  }

  if (c.type === 'choice' || surface?.choice) {
    const options = surface?.choice ? surface.choice.options.map((o) => o.label) : c.type === 'choice' ? c.options : []
    return (
      <div data-a2ui-surface={surface?.surfaceId} role="group" aria-label="Your answer" className="flex flex-wrap items-center gap-2">
        {options.map((o, i) => (
          <Button key={o} variant={i === 0 ? 'sun' : 'ghost'} disabled={busy} onClick={() => void answer(o)}>
            {o}
            <Kbd className="border-current bg-transparent text-current opacity-70">{i + 1}</Kbd>
          </Button>
        ))}
        {idk}
      </div>
    )
  }

  if (c.type === 'upload' || surface?.upload) {
    const accept = c.type === 'upload' ? (c.accept === 'photo' ? 'image/*' : c.accept === 'video' ? 'video/*' : 'image/*,video/*') : 'image/*'
    const noun = c.type === 'upload' ? (c.accept === 'video' ? 'video' : c.accept === 'both' ? 'photo or video' : 'photo') : 'photo'
    return (
      <div data-a2ui-surface={surface?.surfaceId} className="flex flex-wrap items-center gap-2">
        <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-control border-2 border-ink bg-surface px-4 py-2 text-sm font-bold hover:bg-sand focus-within:outline-3 focus-within:outline-sky">
          {file ? file.name : `Choose a ${noun}`}
          <input type="file" accept={accept} className="sr-only" onChange={(e) => setFile(e.target.files?.[0])} />
        </label>
        {file && <Button variant="sun" disabled={busy} onClick={() => void sendFile(file)}>Send {noun}</Button>}
        {idk}
      </div>
    )
  }

  return (
    <form data-a2ui-surface={surface?.surfaceId} className="flex basis-full flex-wrap items-end gap-2" onSubmit={submit}>
      {c.type === 'number' || surface?.textField?.number ? (
        <Field label={`Your answer in ${unit}`} className="w-48">
          <span className="relative grid">
            <TextInput type="number" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)}
              className="pr-12 font-display text-2xl tabular" />
            <span aria-hidden className="absolute top-1/2 right-4 -translate-y-1/2 font-bold text-muted">{unit}</span>
          </span>
        </Field>
      ) : (
        <Field label="Your answer" className="min-w-0 flex-[1_1_18rem]">
          <TextArea rows={2} value={value} onChange={(e) => setValue(e.target.value)} className="font-medium" />
        </Field>
      )}
      <Button type="submit" variant="sun" disabled={busy || !value.trim()}>{surface?.submitLabel ?? 'Send'}</Button>
      {idk}
    </form>
  )
}
