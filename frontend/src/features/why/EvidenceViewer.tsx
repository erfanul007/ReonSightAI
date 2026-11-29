// One evidence item in a native modal <dialog> (focus trap and Esc come from the platform).
import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import type { SiteSnapshot } from '@/api/types'
import { IconButton } from '@/components/ui'
import { cn, formatTime } from '@/lib/utils'

export type EvidenceViewerProps = {
  snapshot: SiteSnapshot
  evidenceId: string
  tSeconds?: number
  segmentIndex?: number
  onClose: () => void
}

export function EvidenceViewer({ snapshot, evidenceId, tSeconds, segmentIndex, onClose }: EvidenceViewerProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const cited = useRef<HTMLLIElement>(null)
  const ev = snapshot.evidence.find((e) => e.id === evidenceId)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    // shortcut: jsdom has no showModal, so tests get a plain open dialog; browsers get the modal
    if (d.showModal) d.showModal()
    else d.setAttribute('open', '')
    cited.current?.scrollIntoView?.({ block: 'center' })
    return () => d.close?.()
  }, [evidenceId])

  const src = ev?.url ?? ev?.thumbUrl
  return (
    <dialog
      ref={ref}
      aria-label={ev?.label ?? evidenceId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="m-auto w-[min(720px,calc(100vw-32px))] rounded-tile border border-line bg-surface p-0 text-ink backdrop:bg-ink/40"
    >
      <div className="flex max-h-[85vh] flex-col gap-3 p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="grid justify-items-start gap-1.5">
            <h2 className="font-display text-2xl leading-none">{ev?.label ?? 'Source not found'}</h2>
            <span className="rounded-[7px] bg-sun px-1.5 py-px font-mono text-[11px] font-semibold">
              {evidenceId}
              {tSeconds !== undefined && ` · ${formatTime(tSeconds)}`}
            </span>
          </div>
          <IconButton label="Close" icon={X} onClick={onClose} autoFocus className="-mt-1.5 -mr-2" />
        </header>

        {!ev && <p className="text-sm text-muted">This source is not part of the visit.</p>}
        {ev?.kind === 'photo' && src && <img src={src} alt={ev.label} className="max-h-[65vh] w-full rounded-card object-contain" />}
        {ev?.kind === 'video' && ev.url && (
          <video src={tSeconds !== undefined ? `${ev.url}#t=${tSeconds}` : ev.url} controls className="max-h-[65vh] w-full rounded-card bg-ink" />
        )}
        {ev?.kind === 'video' && !ev.url && <p className="text-sm text-muted">The clip file is not available.</p>}
        {(ev?.kind === 'note' || ev?.kind === 'human' || (ev?.kind === 'voice_note' && !ev.segments?.length)) && <p className="whitespace-pre-wrap text-sm">{ev.text}</p>}
        {(ev?.kind === 'transcript' || (ev?.kind === 'voice_note' && !!ev.segments?.length)) && (
          <ol className="flex min-h-0 flex-col gap-1 overflow-y-auto text-sm">
            {(ev.segments ?? []).map((s) => {
              const hit = s.index === segmentIndex
              return (
                <li
                  key={s.index}
                  ref={hit ? cited : undefined}
                  data-cited={hit || undefined}
                  className={cn('grid grid-cols-[48px_1fr] gap-2 rounded-xl px-2 py-1', hit && 'bg-sun-soft')}
                >
                  <span className="tabular font-mono text-[11px] text-muted">{formatTime(s.timeSeconds)}</span>
                  <span>
                    <b className="text-xs text-muted">{s.speaker} </b>
                    {hit ? <mark className="bg-transparent font-semibold text-ink">{s.text}</mark> : s.text}
                  </span>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </dialog>
  )
}
