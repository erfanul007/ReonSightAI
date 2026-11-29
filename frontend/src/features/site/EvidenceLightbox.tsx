import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { X } from 'lucide-react'
import type { SiteSnapshot } from '@/api/types'
import { Cite } from '@/components/ui'
import { citeLabel, evidenceById } from '@/lib/domain'
import { formatTime } from '@/lib/utils'

/** One evidence item, full size. Photos fill the stage; transcripts show the cited lines. */
export function EvidenceLightbox({
  snapshot,
  evidenceId,
  segmentIndex,
  onClose,
}: {
  snapshot: SiteSnapshot
  evidenceId: string | null
  segmentIndex?: number
  onClose: () => void
}) {
  const reduce = useReducedMotion()
  const close = useRef<HTMLButtonElement>(null)
  const e = evidenceId ? evidenceById(snapshot, evidenceId) : undefined
  useEffect(() => {
    if (!evidenceId) return
    const back = document.activeElement as HTMLElement | null
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    close.current?.focus()
    return () => {
      window.removeEventListener('keydown', key)
      back?.focus?.()
    }
  }, [evidenceId, onClose])

  const segs = e?.segments
  const around = segs && segmentIndex !== undefined ? segs.slice(Math.max(0, segmentIndex - 2), segmentIndex + 3) : segs?.slice(0, 6)
  return (
    <AnimatePresence>
      {e && (
        <motion.div
          className="no-print fixed inset-0 z-50 grid place-items-center p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label={e.label}
        >
          <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/70 backdrop-blur-[2px]" onClick={onClose} />
          <motion.figure
            className="relative max-h-full max-w-[min(1100px,100%)] overflow-hidden rounded-tile bg-surface"
            initial={reduce ? false : { scale: 0.96, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 28 }}
          >
            {e.kind === 'photo' && (e.url || e.thumbUrl) ? (
              <img src={e.url ?? e.thumbUrl} alt={e.label} className="max-h-[78vh] w-auto object-contain" />
            ) : segs ? (
              <ol className="grid max-w-[640px] gap-2 p-6">
                {around?.map((seg) => (
                  <li key={seg.index} className={seg.index === segmentIndex ? 'rounded-[12px] bg-sun-soft p-3' : 'p-3'}>
                    <span className="text-[11.5px] font-semibold text-muted">
                      {seg.role === 'unknown' ? seg.speaker : seg.role} · {formatTime(seg.timeSeconds)}
                    </span>
                    <p className="mt-0.5 text-[15px]">“{seg.text}”</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="max-w-[560px] p-6 text-[15px]">{e.text ?? e.label}</p>
            )}
            <figcaption className="flex items-center justify-between gap-4 border-t border-line px-5 py-3">
              <span className="flex items-center gap-2 text-[13.5px] font-semibold">
                <Cite>{citeLabel(snapshot, { evidenceId: e.id, sourceKind: 'seen', segmentIndex })}</Cite>
                {e.label}
              </span>
              <span className="text-[12px] text-muted">{e.contributor === 'homeowner' ? 'From the homeowner' : 'From the visit'}</span>
            </figcaption>
            <button
              ref={close}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-ink/70 text-white hover:bg-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </motion.figure>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
