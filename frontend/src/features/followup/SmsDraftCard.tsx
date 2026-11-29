// F1: the SMS draft card in the chat; "Preview on a phone" opens the F2 phone. Nothing goes out until the professional
// approves (D30). After sending, the card becomes the one-line receipt.
import { useRef, useState } from 'react'
import { Check, Pencil } from 'lucide-react'
import type { Followup, SiteSnapshot } from '@/api/types'
import { useFollowups, useSendFollowup } from '@/api/hooks'
import { Button, Eyebrow, TextArea, TextInput } from '@/components/ui'
import { X1_COPY } from '@/features/assistant'
import { cn } from '@/lib/utils'
import { clock, PhoneDialog, PhonePreview, smsBody } from './PhonePreview'

/** Same rule as the backend (`FollowupSendIn.phone`): E.164 after dropping spaces, dashes and brackets. */
export const normalisePhone = (raw: string) => raw.replace(/[\s\-()/]/g, '')
export const isValidPhone = (phone: string) => /^\+[1-9]\d{7,14}$/.test(phone)

const CARD = 'grid gap-2.5 rounded-card bg-bg p-3.5 text-ink'

export function SmsDraftCard({ siteId, followupId, snapshot }: { siteId: string; followupId: string; snapshot?: SiteSnapshot }) {
  const list = useFollowups(siteId)
  const send = useSendFollowup(siteId)
  const [text, setText] = useState<string | null>(null)
  const [phone, setPhone] = useState('')
  const [touched, setTouched] = useState(false)
  const [preview, setPreview] = useState(false)
  const sending = useRef(false)

  // The send response carries `inviteUrl`, which listFollowups never does, so it wins over the list entry.
  const followup: Followup | undefined =
    send.data?.id === followupId ? send.data : list.data?.find((entry) => entry.id === followupId)

  if (!followup)
    return list.isPending ? (
      <div className="h-24 motion-safe:animate-pulse rounded-card bg-bg/20" />
    ) : list.isError ? (
      <div role="alert" className={cn(CARD, 'text-sm')}>
        {X1_COPY.smsLoadFailed}
        <Button variant="secondary" className="justify-self-start" onClick={() => void list.refetch()}>{X1_COPY.retry}</Button>
      </div>
    ) : (
      <p className={cn(CARD, 'text-sm')}>I can't find this text any more.</p>
    )

  const draft = text ?? followup.draftText
  const number = normalisePhone(phone)
  const valid = isValidPhone(number)
  const sent = followup.state === 'sent'

  const approve = () => {
    setTouched(true)
    if (sending.current || !valid || !draft.trim()) return
    sending.current = true
    send.mutate(
      { followupId, text: draft, phone: number },
      {
        onSuccess: () => setPhone(''), // the full number never stays on screen after sending
        onSettled: () => (sending.current = false),
      },
    )
  }
  const previewLink = (
    <Button variant="link" className={cn('text-[13px]', sent && 'justify-self-start text-sage enabled:hover:text-white')}
      onClick={() => setPreview((open) => !open)} aria-expanded={preview}>
      Preview on a phone
    </Button>
  )

  return (
    <div className={sent ? 'grid justify-items-start gap-1' : CARD} data-testid="sms-card">
      {followup.state === 'draft' ? (
        <>
          <Eyebrow as="p">SMS to the homeowner · draft</Eyebrow>
          <label className="relative grid">
            <span className="sr-only">Message text</span>
            <span aria-hidden className="absolute -top-2.5 right-2 z-10 inline-flex items-center gap-1 rounded-md bg-ink px-[7px] py-0.5 text-[10px] font-bold text-sun">
              <Pencil className="size-2.5" strokeWidth={3} />
              editable
            </span>
            <TextArea
              value={draft}
              onChange={(e) => setText(e.target.value)}
              disabled={send.isPending}
              maxLength={600}
              rows={5}
              className="px-[13px] text-[13.5px] leading-[1.45] font-normal"
            />
          </label>
          <div className="grid gap-1">
            <label htmlFor={`phone-${followupId}`} className="sr-only">Homeowner's mobile number</label>
            <span className="relative grid">
              <TextInput
                id={`phone-${followupId}`}
                aria-describedby={`phone-hint-${followupId}`}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                placeholder="+49 151 …"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => setTouched(true)}
                disabled={send.isPending}
                aria-invalid={touched && !valid}
                className={cn('rounded-xl pr-44 text-sm', touched && !valid ? 'border-coral' : 'border-line')}
              />
              {!(touched && !valid) && (
                <span id={`phone-hint-${followupId}`} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[11.5px] font-medium text-muted">
                  only the last 3 digits are kept
                </span>
              )}
            </span>
            {touched && !valid && (
              <span id={`phone-hint-${followupId}`} className="text-xs font-semibold text-coral-text">
                Enter the number in international format, e.g. +49 151 12345678.
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-mint px-[9px] py-1 text-[11.5px] font-semibold text-leaf">
              <Check aria-hidden className="size-3" strokeWidth={3} />
              From the template
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-mint px-[9px] py-1 text-[11.5px] font-semibold text-leaf">
              <Check aria-hidden className="size-3" strokeWidth={3} />
              Nothing goes out until you approve
            </span>
          </div>
          {send.isError && (
            <p role="alert" className="text-sm text-coral-text">
              {X1_COPY.smsSendFailed(send.error.message)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="sun" className="grow" onClick={approve} disabled={send.isPending || !draft.trim()}>
              {send.isPending ? 'Sending…' : send.isError ? 'Try again' : 'Approve and send'}
            </Button>
            {previewLink}
          </div>
        </>
      ) : sent ? (
        <>
          <div className="flex w-fit items-center gap-2 rounded-[14px] bg-ink-2 px-3 py-2 text-[13px] text-on-ink">
            <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-md bg-leaf text-white">
              <Check className="size-3" strokeWidth={3} />
            </span>
            <p>
              Sent to {followup.phoneSuffix}
              {followup.sentAt && ` at ${clock(followup.sentAt)}`}{' '}
              <small className="text-[13px] text-sage">· provider accepted</small>
            </p>
          </div>
          {previewLink}
        </>
      ) : (
        <CopyFallback followup={followup} />
      )}
      {preview && (
        <PhoneDialog onClose={() => setPreview(false)}>
          <PhonePreview followup={followup} text={draft} snapshot={snapshot} />
        </PhoneDialog>
      )}
    </div>
  )
}

/** D30: without a Vonage key (or any failed send) the professional copies the text and link instead. */
function CopyFallback({ followup }: { followup: Followup }) {
  const body = smsBody(followup)
  const [copied, setCopied] = useState<'yes' | 'manual' | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body)
      setCopied('yes')
    } catch {
      setCopied('manual') // no clipboard (insecure origin, denied): show the text to copy by hand
    }
  }
  return (
    <>
      <Eyebrow as="p" tone="coral">SMS to the homeowner · not sent</Eyebrow>
      <p className="font-display text-base leading-tight font-bold">
        {followup.error === 'vonage_unconfigured' ? "Not sent: SMS isn't set up. Copy the text and link" : `Not sent: ${followup.error ?? 'the SMS failed'}. Copy the text and link`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="sun" onClick={() => void copy()}>
          Copy text and link
        </Button>
        {copied === 'yes' && <span className="text-sm text-muted">Copied</span>}
      </div>
      {copied === 'manual' && (
        <label className="grid gap-1 text-sm">
          <span className="text-muted">Copying isn't available here. Select the text and copy it.</span>
          <TextArea readOnly value={body} rows={5} onFocus={(e) => e.currentTarget.select()} className="text-[13px] font-normal" />
        </label>
      )}
    </>
  )
}
