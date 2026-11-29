import { useState } from 'react'
import { Check, Copy, Pencil, Smartphone, Send, ShieldCheck } from 'lucide-react'
import type { Followup } from '@/api/types'
import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import { clock } from '@/lib/domain'

/** Show only the last three digits, ever (D30). */
export const maskedPhone = (suffix: string | null) => (suffix ? `••• ${suffix}` : '•••')

/**
 * F1: the SMS draft as a card in the chat. Editable text, the number with "last 3 digits kept",
 * template safety checks, approve and send once. Without a Vonage key: copy the text and the link.
 */
export function FollowupCard({
  followup,
  sending,
  sendError,
  onSend,
  onPreview,
}: {
  followup: Followup
  sending: boolean
  sendError: string | null
  onSend: (text: string, phone: string) => void
  onPreview: (text: string) => void
}) {
  const [text, setText] = useState(followup.sentText ?? followup.draftText)
  const [phone, setPhone] = useState('')
  const [copied, setCopied] = useState(false)
  const e164 = phone.replace(/[\s()-]/g, '')
  const validPhone = /^\+[1-9]\d{7,14}$/.test(e164)

  if (followup.state === 'sent')
    return (
      <div className="rounded-card bg-deep p-3.5 text-[13px] text-chat-text">
        <p className="flex items-center gap-2 font-semibold">
          <span className="grid size-6 place-items-center rounded-full bg-leaf text-white"><Check className="size-3.5" aria-hidden /></span>
          SMS sent to {maskedPhone(followup.phoneSuffix)}
          <span className="text-[11.5px] font-normal text-sage">· {clock(followup.sentAt)}</span>
        </p>
        <ol className="mt-3 grid grid-cols-3 gap-1 text-[11.5px]" aria-label="Follow-up timeline">
          {['Sent', 'Link opened', 'Answered'].map((step, i) => (
            <li key={step} className={cn('rounded-[8px] px-2 py-1.5', i === 0 ? 'bg-sky text-white' : 'bg-ink-2 text-sage')}>{step}</li>
          ))}
        </ol>
        <p className="mt-3 text-sage">When they open the link, their tasks show on their house. Every answer lands here and gets checked.</p>
      </div>
    )

  const failed = followup.state === 'failed'
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text} ${followup.inviteUrl ?? ''}`.trim())
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="rounded-card bg-bg p-3.5 text-ink">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-[10.5px] font-bold tracking-[0.06em] text-muted uppercase">SMS to the homeowner · draft</h4>
        <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold text-white">
          <Pencil className="size-2.5" aria-hidden /> editable
        </span>
      </div>
      <label htmlFor={`sms-${followup.id}`} className="sr-only">Message text</label>
      <textarea
        id={`sms-${followup.id}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        maxLength={600}
        className="w-full resize-none rounded-[14px] border-2 border-ink bg-surface p-3 text-[13px] leading-relaxed outline-none focus:border-sky"
      />
      <p className="-mt-1 mb-2 px-1 text-[11.5px] text-sky">+ a private link to their tasks</p>
      <label className="flex min-h-11 items-center gap-2 rounded-[12px] border border-line bg-surface px-3 focus-within:border-ink">
        <span className="sr-only">Homeowner mobile number</span>
        <input
          inputMode="tel"
          autoComplete="off"
          placeholder="+49 151 2345 6789"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[13.5px] font-semibold tabular outline-none"
          style={{ outline: 'none' }}
        />
        <span className="shrink-0 text-[11px] text-muted">only the last 3 digits are kept</span>
      </label>
      <ul className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold text-leaf">
        {['From the template', 'No unsafe request', 'Link works for this site only'].map((c) => (
          <li key={c} className="inline-flex items-center gap-1 rounded-full bg-mint px-2 py-0.5">
            <ShieldCheck className="size-3" aria-hidden /> {c}
          </li>
        ))}
      </ul>
      {(failed || sendError) && (
        <p className="mt-3 rounded-[11px] border-l-4 border-coral bg-coral-soft px-3 py-2 text-[12.5px] text-coral-text" role="alert">
          {failed ? "Not sent: SMS isn't set up here. Copy the text and the link and send it yourself." : sendError}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {failed ? (
          <Button variant="sun" size="sm" onClick={() => void copy()}>
            {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied ? 'Copied' : 'Copy text and link'}
          </Button>
        ) : (
          <Button variant="sun" size="sm" disabled={!validPhone || sending || !text.trim()} onClick={() => onSend(text.trim(), e164)}>
            <Send className="size-3.5" aria-hidden />
            {sending ? 'Sending…' : 'Approve and send'}
          </Button>
        )}
        <Button variant="link" size="sm" onClick={() => onPreview(text)}>
          <Smartphone className="size-3.5" aria-hidden /> Preview on a phone
        </Button>
      </div>
      {!validPhone && phone.length > 4 && !failed && (
        <p className="mt-1.5 text-[11.5px] text-muted">Use the country code, like +49 151 2345 6789.</p>
      )}
    </div>
  )
}

/** F2: how the text lands on the homeowner's phone. */
export function PhonePreview({ text, street }: { text: string; street: string }) {
  return (
    <div className="mx-auto w-[300px] rounded-[44px] border-[10px] border-ink bg-ink shadow-float">
      <div className="overflow-hidden rounded-[34px] bg-[#f2f2f4]">
        <div className="flex items-center justify-center gap-2 border-b border-black/5 bg-white/80 py-3">
          <span className="grid size-7 place-items-center rounded-full bg-ink text-[10px] font-bold text-sun">RS</span>
          <span className="text-[12px] font-semibold text-ink">Your installer</span>
        </div>
        <div className="flex min-h-[380px] flex-col justify-end gap-2 p-4">
          <p className="text-center text-[10.5px] text-black/40">Today</p>
          <div className="max-w-[86%] rounded-[18px] rounded-bl-[6px] bg-white px-3.5 py-2.5 text-[13px] leading-snug text-ink shadow-[0_1px_0_rgb(0_0_0/4%)]">
            {text}{' '}
            <span className="text-sky underline">reonsight.app/i/…</span>
          </div>
          <div className="max-w-[86%] overflow-hidden rounded-[14px] bg-white text-[11.5px] text-ink">
            <div className="h-16 bg-[linear-gradient(160deg,#fff8ec,#ffe8b8)]" />
            <p className="px-3 py-2"><b className="block">Your home · {street}</b><span className="text-muted">2 minutes · no app needed</span></p>
          </div>
        </div>
      </div>
    </div>
  )
}
