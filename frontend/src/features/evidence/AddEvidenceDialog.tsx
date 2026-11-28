import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertCircle, FileText, ImagePlus, Loader2, RefreshCw, StickyNote, Upload, X } from 'lucide-react'
import { api } from '@/api'
import { keys } from '@/api/hooks'
import { cn } from '@/lib/utils'

const MAX_FILE_BYTES = 200 * 1024 * 1024 // 200 MB (D11)
const MAX_VIDEO_SECONDS = 120 // 2 min (D11)
const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm'])
const ALLOWED_VIDEO_EXTS = ['.mp4', '.mov', '.webm']

type TabKind = 'media' | 'transcript' | 'note'

function isVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true
  const lower = file.name.toLowerCase()
  return ALLOWED_VIDEO_EXTS.some((ext) => lower.endsWith(ext))
}

function isSupportedMediaFile(file: File): { ok: true; isVideo: boolean } | { ok: false; reason: string } {
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, reason: `${file.name}: exceeds 200 MB limit.` }
  }
  if (file.type.startsWith('image/')) {
    return { ok: true, isVideo: false }
  }
  const lower = file.name.toLowerCase()
  const isAllowedVideo =
    ALLOWED_VIDEO_TYPES.has(file.type) || ALLOWED_VIDEO_EXTS.some((ext) => lower.endsWith(ext))
  if (isAllowedVideo) {
    return { ok: true, isVideo: true }
  }
  if (isVideoFile(file)) {
    return { ok: false, reason: `${file.name}: only MP4, MOV, or WebM videos are supported.` }
  }
  return { ok: false, reason: `${file.name}: unsupported file format.` }
}

/** Measure local video duration via metadata; resolves null if browser cannot decode in-memory. */
function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      resolve(null)
      return
    }
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    let settled = false
    const done = (val: number | null) => {
      if (settled) return
      settled = true
      URL.revokeObjectURL(url)
      resolve(val)
    }
    const timer = window.setTimeout(() => done(null), 1500)
    video.preload = 'metadata'
    video.onloadedmetadata = () => {
      window.clearTimeout(timer)
      done(Number.isFinite(video.duration) ? video.duration : null)
    }
    video.onerror = () => {
      window.clearTimeout(timer)
      done(null)
    }
    video.src = url
  })
}

export function AddEvidenceDialog({
  siteId,
  open,
  onClose,
}: {
  siteId: string
  open: boolean
  onClose: () => void
}) {
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<TabKind>('media')
  const [files, setFiles] = useState<File[]>([])
  const [transcriptText, setTranscriptText] = useState('')
  const [noteText, setNoteText] = useState('')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, submitting, onClose])

  if (!open) return null

  const acceptFiles = async (incoming: FileList | File[]) => {
    setValidationError(null)
    setSubmitError(null)
    const nextValid: File[] = []
    const errors: string[] = []

    for (const file of Array.from(incoming)) {
      const check = isSupportedMediaFile(file)
      if (!check.ok) {
        errors.push(check.reason)
        continue
      }
      if (check.isVideo) {
        const duration = await readVideoDuration(file)
        if (duration !== null && duration > MAX_VIDEO_SECONDS) {
          errors.push(`${file.name}: video exceeds 2 minute limit.`)
          continue
        }
      }
      nextValid.push(file)
    }

    if (errors.length > 0) setValidationError(errors.join(' '))
    if (nextValid.length > 0) setFiles((prev) => [...prev, ...nextValid])
  }

  const handleUpload = async () => {
    setValidationError(null)
    setSubmitError(null)

    try {
      setSubmitting(true)
      if (tab === 'media') {
        if (files.length === 0) {
          setValidationError('Select at least one photo or video to upload.')
          return
        }
        await api.uploadEvidence(siteId, files)
      } else if (tab === 'transcript') {
        if (!transcriptText.trim()) {
          setValidationError('Paste or load transcript text first.')
          return
        }
        await api.uploadEvidence(siteId, { kind: 'transcript', text: transcriptText.trim() })
      } else {
        if (!noteText.trim()) {
          setValidationError('Write a site note first.')
          return
        }
        await api.uploadEvidence(siteId, { kind: 'note', text: noteText.trim() })
      }

      await qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
      setFiles([])
      setTranscriptText('')
      setNoteText('')
      onClose()
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleTranscriptFile = async (file: File | undefined) => {
    if (!file) return
    const text = await file.text()
    setTranscriptText(text)
    setValidationError(null)
    setSubmitError(null)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-evidence-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/60 p-4 backdrop-blur-xs"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 id="add-evidence-title" className="text-base font-semibold text-foreground">
              Add site evidence
            </h2>
            <p className="text-xs text-muted-foreground">
              Photos, short walkthrough clips, meeting transcripts, or field notes.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close add evidence dialog"
            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground disabled:opacity-50"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="flex gap-1 border-b border-border bg-background/60 px-5 py-2">
          {(
            [
              { id: 'media', label: 'Photos & video', Icon: ImagePlus },
              { id: 'transcript', label: 'Transcript', Icon: FileText },
              { id: 'note', label: 'Site note', Icon: StickyNote },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id)
                setValidationError(null)
                setSubmitError(null)
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[var(--radius-input)] px-3 py-1.5 text-xs font-medium transition-colors',
                tab === id
                  ? 'bg-surface text-foreground shadow-xs ring-1 ring-border'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-4 p-5">
          {tab === 'media' && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  void acceptFiles(e.dataTransfer.files)
                }}
                className={cn(
                  'flex flex-col items-center justify-center rounded-[var(--radius-card)] border-2 border-dashed px-4 py-7 text-center transition-colors',
                  dragging ? 'border-primary bg-primary/5' : 'border-border bg-background/40',
                )}
              >
                <Upload className="size-6 text-muted-foreground" aria-hidden />
                <p className="mt-2 text-sm font-medium text-foreground">Drop photos or videos here</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Photos or MP4 / MOV / WebM clips (up to 2 min, 200 MB each)
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/mp4,video/quicktime,video/webm"
                  onChange={(e) => {
                    if (e.target.files) void acceptFiles(e.target.files)
                    e.target.value = ''
                  }}
                  className="sr-only"
                  aria-label="Choose photos or videos"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-3 rounded-[var(--radius-input)] border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-background"
                >
                  Choose files
                </button>
              </div>

              {files.length > 0 && (
                <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                  {files.map((file, idx) => (
                    <li
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-border bg-background/60 px-3 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium text-foreground">{file.name}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-muted-foreground tabular">
                          {(file.size / (1024 * 1024)).toFixed(1)} MB
                        </span>
                        <button
                          type="button"
                          onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove ${file.name}`}
                          className="text-muted-foreground hover:text-danger"
                        >
                          <X className="size-3.5" aria-hidden />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'transcript' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="transcript-input" className="text-xs font-medium text-foreground">
                  Transcript text
                </label>
                <label className="cursor-pointer text-xs font-medium text-primary hover:underline">
                  Load from file
                  <input
                    type="file"
                    accept=".txt,.json,.vtt,.srt"
                    className="sr-only"
                    onChange={(e) => void handleTranscriptFile(e.target.files?.[0])}
                  />
                </label>
              </div>
              <textarea
                id="transcript-input"
                rows={6}
                value={transcriptText}
                onChange={(e) => setTranscriptText(e.target.value)}
                placeholder="Paste conversation transcript or speaker notes…"
                className="w-full rounded-[var(--radius-input)] border border-border bg-surface p-2.5 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>
          )}

          {tab === 'note' && (
            <div className="space-y-2">
              <label htmlFor="note-input" className="text-xs font-medium text-foreground">
                Field note
              </label>
              <textarea
                id="note-input"
                rows={5}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="e.g. Homeowner prefers outdoor unit on the north gable wall…"
                className="w-full rounded-[var(--radius-input)] border border-border bg-surface p-2.5 text-sm text-foreground placeholder:text-muted-foreground"
              />
            </div>
          )}

          {validationError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--radius-input)] border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>{validationError}</span>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>Upload failed: {submitError}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleUpload()}
                disabled={submitting}
                className="inline-flex shrink-0 items-center gap-1 rounded border border-danger/30 bg-surface px-2 py-1 text-xs font-medium text-danger hover:bg-danger/10"
              >
                <RefreshCw className="size-3" aria-hidden />
                Retry
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border bg-background/50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-[var(--radius-input)] border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-background disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleUpload()}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-input)] bg-primary px-3.5 py-1.5 text-xs font-medium text-white hover:bg-primary/90 disabled:opacity-60"
          >
            {submitting && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
            {submitting ? 'Uploading…' : 'Upload evidence'}
          </button>
        </div>
      </div>
    </div>
  )
}
