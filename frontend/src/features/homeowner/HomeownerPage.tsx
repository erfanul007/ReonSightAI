import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Camera, CheckCircle2, HelpCircle, Info, RefreshCw, Trash2, Upload, Video } from 'lucide-react'
import { useParams } from 'react-router'
import { api } from '@/api'
import type { Clarification, ClarificationControl } from '@/api/types'
import { cn } from '@/lib/utils'
import { DEV_FALLBACK_INVITATION } from './devFallback'

// Mock mode keeps its store in this browser profile; a private window cannot reach it (D17 applies to http mode).
const IS_MOCK = import.meta.env.VITE_API_MODE !== 'http'

function isNotImplementedError(error: unknown): boolean {
  return error instanceof Error && /not implemented/i.test(error.message)
}

function acceptAttr(accept: 'photo' | 'video' | 'both'): string {
  if (accept === 'photo') return 'image/*'
  if (accept === 'video') return 'video/*'
  return 'image/*,video/*'
}

function uploadActionLabel(accept: 'photo' | 'video' | 'both'): string {
  if (accept === 'photo') return 'Take or choose photo'
  if (accept === 'video') return 'Record or choose video'
  return 'Take photo or video'
}

function FilePreviewItem({ file, onRemove }: { file: File; onRemove: () => void }) {
  const previewUrl = useMemo(() => URL.createObjectURL(file), [file])

  // Revoke on a timer that a StrictMode re-mount cancels: revoking synchronously would leave the dev preview broken.
  const pendingRevoke = useRef<{ url: string; timer: number } | null>(null)
  useEffect(() => {
    if (pendingRevoke.current?.url === previewUrl) window.clearTimeout(pendingRevoke.current.timer)
    return () => {
      pendingRevoke.current = { url: previewUrl, timer: window.setTimeout(() => URL.revokeObjectURL(previewUrl), 0) }
    }
  }, [previewUrl])

  const isVideo = file.type.startsWith('video/')
  const sizeLabel =
    file.size >= 1024 * 1024
      ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(file.size / 1024))} KB`

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background">
      <div className="relative aspect-video w-full bg-slate-900">
        {isVideo ? (
          <video src={previewUrl} controls preload="metadata" className="size-full object-contain" />
        ) : (
          <img src={previewUrl} alt={file.name} className="size-full object-cover" />
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{file.name}</p>
          <p className="text-muted-foreground tabular">{sizeLabel}</p>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${file.name}`}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}

function RequestControl({
  control,
  files,
  textValue,
  isUnknown,
  onFilesChange,
  onTextChange,
}: {
  control: ClarificationControl
  files: File[]
  textValue: string
  isUnknown: boolean
  onFilesChange: (next: File[]) => void
  onTextChange: (next: string) => void
}) {
  const inputId = useId()

  if (control.type === 'upload') {
    const UploadIcon = control.accept === 'video' ? Video : Camera
    return (
      <div className="space-y-3">
        <label
          htmlFor={inputId}
          className={cn(
            'flex min-h-14 cursor-pointer items-center justify-center gap-2.5 rounded-xl border-2 border-dashed px-4 py-3 text-sm font-medium transition-colors',
            isUnknown
              ? 'border-border bg-background text-muted-foreground'
              : 'border-primary/45 bg-primary/5 text-primary hover:bg-primary/10',
          )}
        >
          <UploadIcon className="size-5 shrink-0" aria-hidden />
          <span>{files.length > 0 ? 'Replace selection' : uploadActionLabel(control.accept)}</span>
          <Upload className="size-4 shrink-0 opacity-70" aria-hidden />
        </label>
        <input
          id={inputId}
          type="file"
          accept={acceptAttr(control.accept)}
          capture="environment"
          className="sr-only"
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : []
            if (list.length > 0) onFilesChange(list)
            e.target.value = ''
          }}
        />
        {files.length > 0 && (
          <div className="space-y-2">
            {files.map((file, idx) => (
              <FilePreviewItem
                key={`${file.name}-${idx}`}
                file={file}
                onRemove={() => onFilesChange(files.filter((_, i) => i !== idx))}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  if (control.type === 'choice') {
    return (
      <div className="space-y-2" role="group" aria-label="Answer options">
        {control.options.map((option) => {
          const selected = !isUnknown && textValue === option
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              onClick={() => onTextChange(option)}
              className={cn(
                'flex min-h-11 w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition-colors',
                selected
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border bg-background text-foreground hover:border-slate-300',
              )}
            >
              <span>{option}</span>
              {selected && <CheckCircle2 className="size-4 shrink-0" aria-hidden />}
            </button>
          )
        })}
      </div>
    )
  }

  if (control.type === 'number') {
    return (
      <div>
        <label htmlFor={inputId} className="sr-only">
          Numeric value in {control.unit}
        </label>
        <div className="flex items-stretch overflow-hidden rounded-xl border border-border bg-background focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
          <input
            id={inputId}
            type="number"
            inputMode="decimal"
            step="any"
            placeholder="Enter a number"
            value={isUnknown ? '' : textValue}
            onChange={(e) => onTextChange(e.target.value)}
            className="min-h-11 flex-1 bg-transparent px-3.5 py-2 text-base text-foreground outline-none tabular"
          />
          <span className="flex items-center border-l border-border bg-surface px-3.5 text-sm font-medium text-muted-foreground">
            {control.unit}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div>
      <label htmlFor={inputId} className="sr-only">
        Your answer
      </label>
      <textarea
        id={inputId}
        rows={3}
        placeholder="Write a short answer…"
        value={isUnknown ? '' : textValue}
        onChange={(e) => onTextChange(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
      />
    </div>
  )
}

export function HomeownerPage() {
  const { token = '' } = useParams()

  const query = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => api.getInvitation(token),
    enabled: token.length > 0,
    retry: false,
  })

  const usingDevFallback = query.isError && isNotImplementedError(query.error)
  const data = usingDevFallback ? DEV_FALLBACK_INVITATION : query.data

  const [stepIndex, setStepIndex] = useState(0)
  const [files, setFiles] = useState<File[]>([])
  const [textValue, setTextValue] = useState('')
  const [isUnknown, setIsUnknown] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [completed, setCompleted] = useState(false)
  const [simulated, setSimulated] = useState(false)
  const [submittedIds, setSubmittedIds] = useState<Set<string>>(() => new Set())

  const requests: Clarification[] = useMemo(() => data?.requests ?? [], [data])
  const openRequests = useMemo(
    () => requests.filter((r) => r.state === 'open' && !submittedIds.has(r.id)),
    [requests, submittedIds],
  )
  const totalCount = requests.length
  const currentRequest = openRequests[0] ?? null
  const displayStep = Math.min(totalCount, Math.max(1, totalCount - openRequests.length + 1 + stepIndex * 0))

  const hasAnswer =
    isUnknown ||
    (currentRequest?.control.type === 'upload' ? files.length > 0 : textValue.trim().length > 0)

  const handleSubmit = async () => {
    if (!currentRequest || !hasAnswer || submitting) return
    setSubmitError(null)
    setSubmitting(true)

    const payload: string | File[] | 'unknown' = isUnknown
      ? 'unknown'
      : currentRequest.control.type === 'upload'
        ? files
        : textValue.trim()

    try {
      await api.submitInvitation(token, currentRequest.id, payload)
    } catch (err) {
      // Only the labelled dev fallback (invitation endpoint missing at load) may pretend the send worked.
      // Any other rejection is an error: keep the input and offer Retry.
      if (!(usingDevFallback && isNotImplementedError(err))) {
        setSubmitError(err instanceof Error ? err.message : 'Could not send your response. Please try again.')
        setSubmitting(false)
        return
      }
      setSimulated(true)
    }

    const nextSubmitted = new Set(submittedIds)
    nextSubmitted.add(currentRequest.id)
    setSubmittedIds(nextSubmitted)
    setFiles([])
    setTextValue('')
    setIsUnknown(false)
    setStepIndex((i) => i + 1)
    setSubmitting(false)

    const remaining = requests.filter((r) => r.state === 'open' && !nextSubmitted.has(r.id))
    if (remaining.length === 0) {
      setCompleted(true)
    }
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-surface shadow-xs sm:my-0 sm:border-x sm:border-border">
        <header className="border-b border-border px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold tracking-tight text-foreground">ReonSight</span>
            {data && totalCount > 0 && !completed && currentRequest && (
              <span className="rounded-full bg-background px-2.5 py-0.5 text-xs font-medium text-muted-foreground tabular">
                {displayStep} of {totalCount}
              </span>
            )}
          </div>
          {data && (
            <div className="mt-2">
              <h1 className="text-lg font-semibold leading-snug text-foreground">{data.siteName}</h1>
              <p className="mt-0.5 text-xs text-muted-foreground">Asked by {data.askedBy}</p>
            </div>
          )}
        </header>

        <main className="flex-1 space-y-4 px-4 py-5">
          {usingDevFallback && (
            <div
              role="note"
              className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs text-warning"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div>
                <p className="font-medium">Local preview fallback</p>
                <p className="mt-0.5 opacity-90">
                  The invitation endpoint returned &ldquo;not implemented&rdquo;, so sample homeowner questions are
                  shown for local development.
                </p>
              </div>
            </div>
          )}

          {query.isLoading && (
            <div className="space-y-3 py-8 text-center">
              <p className="text-sm text-muted-foreground">Loading your invitation…</p>
            </div>
          )}

          {query.isError && !usingDevFallback && (
            <div className="rounded-2xl border border-border bg-background p-5 text-center">
              <p className="text-sm font-medium text-foreground">We couldn&rsquo;t open this invitation link</p>
              <p className="mt-1 text-xs text-muted-foreground">
                The link may have expired or is temporarily unavailable.
              </p>
              <button
                type="button"
                onClick={() => void query.refetch()}
                className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-medium text-white"
              >
                <RefreshCw className="size-4" aria-hidden />
                Try again
              </button>
            </div>
          )}

          {data && (completed || (totalCount > 0 && !currentRequest)) && (
            <div className="rounded-2xl border border-supported/25 bg-supported/5 p-6 text-center">
              <CheckCircle2 className="mx-auto size-10 text-supported" aria-hidden />
              <h2 className="mt-3 text-lg font-semibold text-foreground">
                Submitted, thank you. The installer will check it.
              </h2>
              {simulated ? (
                <p className="mt-2 text-sm text-warning">
                  Preview only: nothing was sent, because the invitation endpoint is not available yet.
                </p>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  Your response has been sent to {data.askedBy}. Nothing is confirmed until the installer reviews it.
                </p>
              )}
            </div>
          )}

          {data && totalCount === 0 && (
            <div className="rounded-2xl border border-border bg-background p-6 text-center">
              <p className="text-sm font-medium text-foreground">No items requested right now</p>
              <p className="mt-1 text-xs text-muted-foreground">
                You don&rsquo;t need to add anything else at the moment.
              </p>
            </div>
          )}

          {data && !completed && currentRequest && (
            <div className="space-y-4">
              {totalCount > 1 && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-background" aria-hidden>
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-200"
                    style={{ width: `${Math.round((displayStep / totalCount) * 100)}%` }}
                  />
                </div>
              )}

              <section aria-labelledby="homeowner-question" className="space-y-3">
                <h2 id="homeowner-question" className="text-lg font-semibold leading-snug text-foreground">
                  {currentRequest.question}
                </h2>

                {currentRequest.example && (
                  <div className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Tip: </span>
                    {currentRequest.example}
                  </div>
                )}

                <RequestControl
                  control={currentRequest.control}
                  files={files}
                  textValue={textValue}
                  isUnknown={isUnknown}
                  onFilesChange={(next) => {
                    setFiles(next)
                    if (next.length > 0) setIsUnknown(false)
                  }}
                  onTextChange={(next) => {
                    setTextValue(next)
                    if (next.length > 0) setIsUnknown(false)
                  }}
                />

                <button
                  type="button"
                  aria-pressed={isUnknown}
                  onClick={() => {
                    setIsUnknown((prev) => !prev)
                    setFiles([])
                    setTextValue('')
                  }}
                  className={cn(
                    'flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors',
                    isUnknown
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border bg-surface text-muted-foreground hover:border-slate-300 hover:text-foreground',
                  )}
                >
                  <HelpCircle className="size-4 shrink-0" aria-hidden />
                  I don&rsquo;t know
                </button>
              </section>

              {submitError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-xs text-danger"
                >
                  <span>Not sent: {submitError}</span>
                  <button
                    type="button"
                    onClick={() => void handleSubmit()}
                    disabled={submitting}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-danger/30 bg-surface px-3 font-medium text-danger disabled:opacity-60"
                  >
                    <RefreshCw className="size-3.5" aria-hidden />
                    Retry
                  </button>
                </div>
              )}
            </div>
          )}
          {IS_MOCK && (
            <p className="pt-2 text-center text-[11px] text-muted-foreground">
              Demo replay · open this link in a normal window of the same browser
            </p>
          )}
        </main>

        {data && !completed && currentRequest && (
          <footer className="sticky bottom-0 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur-xs">
            <button
              type="button"
              disabled={!hasAnswer || submitting}
              onClick={() => void handleSubmit()}
              className="flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting ? 'Sending…' : displayStep < totalCount ? 'Send and continue' : 'Send response'}
            </button>
          </footer>
        )}
      </div>
    </div>
  )
}
