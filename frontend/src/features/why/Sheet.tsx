import { useEffect, useId, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowLeft, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type SheetProps = {
  open: boolean
  onClose: () => void
  /** Small line above the title: "Meter cabinet · component". */
  eyebrow?: ReactNode
  title: ReactNode
  /** Right of the title: a status chip, a tag. */
  aside?: ReactNode
  onBack?: () => void
  backLabel?: string
  children: ReactNode
  className?: string
}

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** Right-hand side sheet: a modal dialog with Escape, a focus trap and focus return to the opener. */
export function Sheet({ open, onClose, eyebrow, title, aside, onBack, backLabel = 'Back', children, className }: SheetProps) {
  const reduce = useReducedMotion()
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const opener = useRef<Element | null>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })

  useEffect(() => {
    if (!open) return
    opener.current = document.activeElement
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        close.current()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (!items.length) return
      const [first, last] = [items[0], items[items.length - 1]]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      const back = opener.current
      if (back instanceof HTMLElement && back.isConnected) back.focus()
    }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <div className="no-print fixed inset-0 z-50">
          <motion.div
            aria-hidden
            className="absolute inset-0 bg-ink/15"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={cn(
              'absolute inset-y-3 right-3 flex w-[min(480px,calc(100vw-24px))] flex-col overflow-hidden rounded-tile border border-line bg-surface shadow-float',
              className,
            )}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: 32 }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
          >
            <header className="flex items-start gap-3 border-b border-line px-6 pb-5 pt-5">
              <div className="min-w-0 flex-1">
                {onBack && (
                  <button
                    type="button"
                    onClick={onBack}
                    className="-ml-1 mb-2 inline-flex items-center gap-1 rounded-full px-1 text-[12px] font-semibold text-muted transition-colors hover:text-ink"
                  >
                    <ArrowLeft aria-hidden className="size-3.5" strokeWidth={2.4} />
                    {backLabel}
                  </button>
                )}
                {eyebrow && <p className="text-[12px] font-semibold text-muted">{eyebrow}</p>}
                <h2 id={titleId} tabIndex={-1} className="mt-1 font-display text-[28px] font-extrabold leading-[1.05] text-ink outline-none">
                  {title}
                </h2>
                {aside && <div className="mt-3 flex flex-wrap items-center gap-2">{aside}</div>}
              </div>
              <button
                type="button"
                data-autofocus
                onClick={onClose}
                aria-label="Close"
                className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors hover:border-stone hover:bg-sand hover:text-ink"
              >
                <X aria-hidden className="size-4.5" strokeWidth={2.2} />
              </button>
            </header>
            <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
