import { FileText, Film, Loader2, StickyNote } from 'lucide-react'
import type { Evidence } from '@/api/types'
import { Button } from '@/components/Button'
import type { PendingUpload } from './useUploads'

const KIND_LABEL: Record<Evidence['kind'], string> = {
  photo: 'Photo',
  video: 'Clip',
  transcript: 'Transcript',
  note: 'Note',
  human: 'Answer',
}

const PROCESSING_LABEL: Record<Evidence['processing'], string> = {
  uploaded: 'Not analysed',
  processing: 'Analysing',
  processed: 'Analysed',
  failed: 'Could not be read',
}

function Thumb({ item }: { item: Evidence }) {
  const src = item.thumbUrl ?? (item.kind === 'photo' ? item.url : undefined)
  if (src) return <img src={src} alt="" loading="lazy" className="size-12 shrink-0 rounded-md object-cover" />
  const Icon = item.kind === 'video' ? Film : item.kind === 'note' ? StickyNote : FileText
  return (
    <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-background text-muted-foreground">
      <Icon className="size-5" />
    </span>
  )
}

/** Keyframes pulled out of a clip are an internal detail; the clip itself is the evidence. */
export const visibleEvidence = (evidence: Evidence[]) => evidence.filter((item) => !item.derivedFrom)

/** What is already on the visit, plus uploads still on their way. Plain rows, no chips. */
export function EvidenceList({
  evidence,
  pending,
  onRetry,
  onSkip,
}: {
  evidence: Evidence[]
  pending: PendingUpload[]
  onRetry: (key: string) => void
  onSkip: (key: string) => void
}) {
  const shown = visibleEvidence(evidence)
  if (shown.length === 0 && pending.length === 0) return null
  return (
    <section aria-label="Evidence on this visit" className="mt-10">
      <h2 className="text-sm font-medium text-foreground">On this visit</h2>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {pending.map((item) => (
          <li key={item.key} className="flex items-center gap-3 py-3">
            <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-background text-muted-foreground">
              {item.status === 'failed' ? null : <Loader2 className="size-5 animate-spin motion-reduce:animate-none" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-foreground">{item.name}</p>
              <p role={item.status === 'failed' ? 'alert' : 'status'} className="text-[13px] text-muted-foreground">
                {item.status === 'queued' && 'Waiting to upload'}
                {item.status === 'uploading' && 'Uploading…'}
                {item.status === 'failed' && <span className="text-warning">Not uploaded. {item.error}</span>}
              </p>
            </div>
            {item.status === 'failed' && (
              <div className="flex items-center gap-4">
                <Button variant="link" onClick={() => onRetry(item.key)}>
                  Retry
                </Button>
                <Button variant="link" className="text-muted-foreground" onClick={() => onSkip(item.key)}>
                  Skip
                </Button>
              </div>
            )}
          </li>
        ))}
        {shown.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-3">
            <Thumb item={item} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-foreground">{item.label}</p>
              <p className="text-[13px] text-muted-foreground">
                {KIND_LABEL[item.kind]}
                {item.contributor === 'homeowner' && ' · From homeowner'}
              </p>
            </div>
            <span className="shrink-0 text-[13px] text-muted-foreground">{PROCESSING_LABEL[item.processing]}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
