import { useState } from 'react'
import { X, ZoomIn, ZoomOut } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ModalDialog } from './ModalDialog'

export function PhotoLightbox({
  open,
  src,
  alt,
  caption,
  onClose,
}: {
  open: boolean
  src: string
  alt: string
  caption?: string
  onClose: () => void
}) {
  const [zoomed, setZoomed] = useState(false)

  if (!open) return null

  return (
    <ModalDialog onClose={onClose} aria-label={alt} className="w-[min(56rem,calc(100vw-2rem))]">
      <div className="relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-canvas-muted bg-surface shadow-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{alt}</p>
            {caption && <p className="truncate text-xs text-muted-foreground">{caption}</p>}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
              className="inline-flex items-center gap-1 rounded-[var(--radius-input)] border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground hover:bg-background"
            >
              {zoomed ? <ZoomOut className="size-3.5" aria-hidden /> : <ZoomIn className="size-3.5" aria-hidden />}
              {zoomed ? 'Fit' : 'Zoom 2×'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photo preview"
              className="inline-flex size-8 items-center justify-center rounded-[var(--radius-input)] border border-border bg-surface text-muted-foreground hover:bg-background hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-canvas p-4">
          <img
            src={src}
            alt={alt}
            onClick={() => setZoomed((z) => !z)}
            className={cn(
              'mx-auto rounded-md transition-transform duration-200',
              zoomed ? 'max-w-none cursor-zoom-out scale-150 origin-top' : 'max-h-[72vh] w-auto cursor-zoom-in object-contain',
            )}
          />
        </div>
      </div>
    </ModalDialog>
  )
}
