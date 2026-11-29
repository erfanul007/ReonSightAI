// F2: the SMS as the homeowner will see it, plus a timeline that only marks what the data shows.
import { useEffect, useRef, type ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import type { Followup, SiteSnapshot } from '@/api/types'
import { IconButton } from '@/components/ui'
import { cn } from '@/lib/utils'

export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })

/** What the homeowner receives: the sent text (it already carries the link), else the draft plus the link if known. */
export function smsBody(followup: Followup, text = followup.draftText): string {
  if (followup.sentText) return followup.sentText
  return followup.inviteUrl ? `${text.trim()}\n${followup.inviteUrl}` : text
}

type Step = { label: string; detail: string; done: boolean; at?: string | null }

export function timelineSteps(followup: Followup, snapshot?: SiteSnapshot): Step[] {
  const sent = followup.state === 'sent'
  const asked = snapshot?.clarifications.filter((c) => followup.clarificationIds.includes(c.id)) ?? []
  const answered = asked.filter((c) => c.state === 'answered').length
  const steps: Step[] = [
    { label: 'Drafted from the template', detail: followup.clarificationIds.length === 1 ? '1 homeowner question' : `${followup.clarificationIds.length} homeowner questions`, done: true, at: followup.createdAt },
    {
      label: sent ? `Approved and sent to ${followup.phoneSuffix}` : 'Your approval',
      detail: sent ? 'The SMS provider accepted it' : followup.state === 'failed' ? "Approved, but the SMS didn't go out" : 'Waiting for you',
      done: sent,
      at: sent ? followup.sentAt : null,
    },
  ]
  // Answers are only known from a snapshot; without one the step is left out rather than guessed.
  if (snapshot && asked.length)
    steps.push({
      label: 'Homeowner answered',
      detail: `${answered} of ${asked.length} answered`,
      done: answered === asked.length,
    })
  return steps
}

/** The link in the bubble reads as a link, like on a phone. */
function linked(body: string): ReactNode[] {
  return body.split(/(https?:\/\/\S+)/).map((part, i) => (i % 2 ? <span key={i} className="break-all text-[#0A63D8]">{part}</span> : part))
}

/** Board `.phone`: 300×600, 40 px radius, 9 px device bezel, grey SMS bubble. */
function Phone({ body, time, sent }: { body: string; time: string; sent: boolean }) {
  return (
    <div className="mx-auto flex h-[600px] w-[300px] shrink-0 flex-col overflow-hidden rounded-[40px] border-[9px] border-[#111] bg-white">
      <div className="border-b border-[#eee] px-3.5 pt-[34px] pb-2.5 text-center text-xs text-[#666]">
        <b className="block text-sm text-[#111]">ReonSight AI</b>
        Text message
      </div>
      <div className="flex grow flex-col gap-1.5 px-3 py-3.5">
        <p className="text-center text-[11px] text-[#888]">{time}</p>
        <p className="rounded-[18px_18px_18px_4px] bg-[#E9E9EB] px-[13px] py-2.5 text-[13.5px] leading-[1.45] whitespace-pre-wrap text-[#111]">{linked(body)}</p>
        {sent && <p className="text-right text-[11px] text-[#888]">Accepted by the SMS provider</p>}
      </div>
    </div>
  )
}

/** Board `.tl`: 26 px dots on a line; done is leaf with a check, the next one is sun, the rest empty. */
function Timeline({ steps }: { steps: Step[] }) {
  const nextIndex = steps.findIndex((s) => !s.done)
  return (
    <ol className="grid">
      {steps.map((step, i) => (
        <li key={step.label} data-done={step.done}
          className="relative grid grid-cols-[26px_1fr_auto] gap-3 pb-4 text-sm before:absolute before:top-[26px] before:bottom-0 before:left-3 before:w-0.5 before:bg-line last:pb-0 last:before:hidden">
          <span aria-hidden className={cn('grid size-[26px] place-items-center rounded-full border-2',
            step.done ? 'border-leaf bg-leaf text-white' : i === nextIndex ? 'border-sun bg-sun' : 'border-line bg-surface')}>
            {step.done && <Check className="size-3.5" strokeWidth={3} />}
          </span>
          <span className={cn(!step.done && i !== nextIndex && 'text-muted')}>
            {step.label}
            <small className="block text-[12.5px] text-muted">{step.detail}</small>
          </span>
          {step.done && step.at ? <time dateTime={step.at} className="font-mono text-xs text-muted">{clock(step.at)}</time> : <span />}
        </li>
      ))}
    </ol>
  )
}

/** F2 canvas content: the phone beside what the homeowner gets (draft) or where it stands (sent). */
export function PhonePreview({ followup, text, snapshot }: { followup: Followup; text?: string; snapshot?: SiteSnapshot }) {
  const body = smsBody(followup, text)
  const sent = followup.state === 'sent'
  const asked = snapshot?.clarifications.filter((c) => followup.clarificationIds.includes(c.id)) ?? []
  return (
    <div className="grid gap-6 md:grid-cols-[330px_1fr]" data-testid="phone-preview">
      <Phone body={body} sent={sent} time={sent && followup.sentAt ? `Today ${clock(followup.sentAt)}` : 'Preview'} />
      <div className="grid content-start gap-3.5">
        {!sent && asked.length > 0 && (
          <>
            <h3 className="font-display text-[26px] leading-[1.05] tracking-[-0.02em]">What the homeowner gets</h3>
            {asked.map((c) => (
              <div key={c.id} className="rounded-xl bg-sand px-2.5 py-2 text-[13.5px]">
                {c.question}
                <small className="block text-xs text-muted">{c.control?.type === 'upload' ? 'A photo, on their house' : 'An answer, on their house'}</small>
              </div>
            ))}
          </>
        )}
        <h3 className="font-display text-[26px] leading-[1.05] tracking-[-0.02em]">Where it stands</h3>
        <Timeline steps={timelineSteps(followup, snapshot)} />
        {!followup.inviteUrl && !followup.sentText && <p className="text-xs text-muted">The invite link is added when you send.</p>}
      </div>
    </div>
  )
}

/** "Preview on a phone" opens the F2 phone in a modal over the canvas (native dialog: focus trap and Esc). */
export function PhoneDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    // shortcut: jsdom has no showModal, so tests get a plain open dialog; browsers get the modal
    if (d.showModal) d.showModal()
    else d.setAttribute('open', '')
    return () => d.close?.()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label="Phone preview"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-[min(900px,calc(100vw-32px))] rounded-tile border border-line bg-surface p-0 text-ink backdrop:bg-ink/40"
    >
      <div className="relative max-h-[90vh] overflow-y-auto px-5 py-[18px]">
        <IconButton label="Close" icon={X} onClick={onClose} autoFocus className="absolute top-3 right-3" />
        {children}
      </div>
    </dialog>
  )
}
