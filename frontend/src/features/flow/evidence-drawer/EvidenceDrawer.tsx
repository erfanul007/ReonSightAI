import { useEffect, useRef, useState } from 'react'
import { TriangleAlert, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { Evidence, SiteSnapshot } from '@/api/types'
import { Button } from '@/components/Button'
import { ModalDialog } from './ModalDialog'
import { cn, formatTime } from '@/lib/utils'
import { findSegment, nearestStill, speakerLine, stillCaption } from './evidenceView'
import { useEvidenceDrawer, type EvidenceTarget } from './useEvidenceDrawer'

const KIND_LABELS: Record<Evidence['kind'], string> = {
  photo: 'Photo',
  video: 'Video',
  transcript: 'Transcript',
  note: 'Note',
  human: 'Note',
}

/** Last button or link the user pressed, so focus can return to it even where clicks do not focus (Safari). */
function useLastTrigger() {
  const ref = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const remember = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('button, a, [role="button"]') : null
      if (target) ref.current = target
    }
    document.addEventListener('click', remember, true)
    return () => document.removeEventListener('click', remember, true)
  }, [])
  return ref
}

/**
 * The one overlay of the flow: a right-hand sheet that shows a single piece of evidence at the cited spot.
 * Render it once per step; it opens whenever the URL carries `sel=evidence:…`.
 */
export function EvidenceDrawer({ snapshot }: { snapshot: SiteSnapshot }) {
  const { current, close } = useEvidenceDrawer()
  const trigger = useLastTrigger()
  if (!current) return null
  const evidence = snapshot.evidence.find((entry) => entry.id === current.id)
  return (
    <DrawerSheet
      key={current.id}
      title={evidence?.label ?? 'Source not found'}
      onClose={() => {
        close()
        const target = trigger.current
        // The native dialog restores focus itself; this covers browsers that do not focus buttons on click.
        setTimeout(() => {
          if (target?.isConnected && (!document.activeElement || document.activeElement === document.body)) target.focus()
        }, 0)
      }}
    >
      {evidence ? (
        <EvidenceBody evidence={evidence} target={current} />
      ) : (
        <p className="text-sm text-muted-foreground">This source is no longer part of the visit.</p>
      )}
    </DrawerSheet>
  )
}

function DrawerSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <ModalDialog
      onClose={onClose}
      aria-label={title}
      className="mr-0 ml-auto mt-0 mb-0 h-dvh max-h-dvh w-[min(30rem,100vw)] border-l border-border bg-surface shadow-none backdrop:bg-foreground/20 backdrop:backdrop-blur-none"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-start gap-3 border-b border-border px-6 py-4">
          <h2 className="min-w-0 flex-1 text-base font-semibold text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-background hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </ModalDialog>
  )
}

function EvidenceBody({ evidence, target }: { evidence: Evidence; target: EvidenceTarget }) {
  const { open } = useEvidenceDrawer()
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {KIND_LABELS[evidence.kind]}
        {evidence.contributor === 'homeowner' && ' · From homeowner'}
      </p>

      {evidence.qualityIssues && evidence.qualityIssues.length > 0 && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Quality: {evidence.qualityIssues.join(', ')}</span>
        </p>
      )}

      {evidence.kind === 'photo' && <PhotoView evidence={evidence} />}
      {evidence.kind === 'photo' && evidence.derivedFrom && (
        <Button
          variant="link"
          onClick={() => open({ id: evidence.derivedFrom!.videoId, t: evidence.derivedFrom!.tSeconds })}
        >
          Seen in video at {formatTime(evidence.derivedFrom.tSeconds)}
        </Button>
      )}
      {evidence.kind === 'video' && <VideoView evidence={evidence} t={target.t} />}
      {evidence.kind === 'transcript' && <TranscriptView evidence={evidence} seg={target.seg} />}
      {(evidence.kind === 'note' || evidence.kind === 'human') && (
        <p className="text-[15px] leading-relaxed whitespace-pre-wrap text-foreground">{evidence.text}</p>
      )}
    </div>
  )
}

function PhotoView({ evidence }: { evidence: Evidence }) {
  const [zoomed, setZoomed] = useState(false)
  const src = evidence.url ?? evidence.thumbUrl
  if (!src) return <p className="text-sm text-muted-foreground">No image is available for this photo.</p>
  return (
    <div className="space-y-2">
      <div className={cn('overflow-auto rounded-lg bg-background', zoomed ? 'max-h-[70vh]' : '')}>
        <img
          src={src}
          alt={evidence.label}
          onClick={() => setZoomed((z) => !z)}
          className={cn(
            'rounded-lg',
            zoomed ? 'w-[200%] max-w-none cursor-zoom-out' : 'max-h-80 w-full cursor-zoom-in object-contain',
          )}
        />
      </div>
      <Button variant="link" onClick={() => setZoomed((z) => !z)}>
        {zoomed ? <ZoomOut className="size-4" aria-hidden /> : <ZoomIn className="size-4" aria-hidden />}
        {zoomed ? 'Fit to width' : 'Zoom'}
      </Button>
    </div>
  )
}

function VideoView({ evidence, t }: { evidence: Evidence; t?: number }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  // The clip that failed to play; a new clip gets a fresh player.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  useEffect(() => {
    const video = videoRef.current
    if (!video || t == null) return
    const seek = () => {
      try {
        video.currentTime = t
      } catch {
        // Seeking before metadata is not possible in every environment; the clip then starts at 0:00.
      }
    }
    if (video.readyState >= 1) seek()
    else {
      video.addEventListener('loadedmetadata', seek, { once: true })
      return () => video.removeEventListener('loadedmetadata', seek)
    }
  }, [t, evidence.id])

  if (evidence.url && failedSrc !== evidence.url) {
    return (
      <div className="space-y-2">
        <video
          ref={videoRef}
          controls
          preload="metadata"
          src={evidence.url}
          onError={() => setFailedSrc(evidence.url ?? null)}
          className="max-h-72 w-full rounded-lg bg-black"
        />
        {t != null && <p className="text-sm text-muted-foreground tabular">Plays from {formatTime(t)}</p>}
      </div>
    )
  }
  const still = nearestStill(evidence, t)
  const reason = evidence.url ? 'The clip could not be played.' : 'The clip itself is not available here.'
  if (!still) {
    return (
      <p className="text-sm text-muted-foreground">
        {evidence.url ? `${reason} No still is available for this video.` : 'No clip or still is available for this video yet.'}
      </p>
    )
  }
  return (
    <figure className="space-y-2">
      <img
        src={still.url}
        alt={`${evidence.label}, still at ${formatTime(still.tSeconds)}`}
        className="max-h-80 w-full rounded-lg bg-background object-contain"
      />
      <figcaption className="text-sm text-muted-foreground tabular">{stillCaption(still.tSeconds, t)}</figcaption>
      <p className="text-sm text-muted-foreground">{reason}</p>
    </figure>
  )
}

function TranscriptView({ evidence, seg }: { evidence: Evidence; seg?: number }) {
  const segments = evidence.segments ?? []
  const found = findSegment(evidence, seg)
  const citedRef = useRef<HTMLLIElement>(null)
  useEffect(() => {
    citedRef.current?.scrollIntoView?.({ block: 'center' })
  }, [found?.position])

  if (segments.length === 0) return <p className="text-sm text-muted-foreground">This transcript has no text yet.</p>

  const lines = found
    ? segments.slice(Math.max(0, found.position - 2), found.position + 3)
    : segments.slice(0, 40)
  return (
    <div className="space-y-3">
      {found && (found.position > 2 || found.position + 3 < segments.length) && (
        <p className="text-sm text-muted-foreground">Around the cited line.</p>
      )}
      <ol className="space-y-4">
        {lines.map((segment) => {
          const cited = found?.segment === segment
          return (
            <li
              key={segment.index}
              ref={cited ? citedRef : undefined}
              aria-current={cited ? 'true' : undefined}
              className={cn('border-l-2 pl-4', cited ? 'border-primary' : 'border-transparent')}
            >
              <p className="text-sm text-muted-foreground tabular">{speakerLine(segment)}</p>
              <p className={cn('mt-0.5 text-[15px] leading-relaxed', cited ? 'font-medium text-foreground' : 'text-foreground/80')}>
                {segment.text}
              </p>
            </li>
          )
        })}
      </ol>
      {!found && segments.length > lines.length && (
        <p className="text-sm text-muted-foreground">Showing the first {lines.length} of {segments.length} lines.</p>
      )}
    </div>
  )
}
