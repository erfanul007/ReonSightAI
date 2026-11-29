import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Sparkles, X } from 'lucide-react'

/** The floating "Ask about this report" bubble (J3 phase 4). */
export function AskBubble({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="no-print absolute right-10 bottom-10 z-20 flex items-center gap-3 rounded-full bg-ink py-2 pr-5 pl-2 text-[13.5px] font-semibold text-white shadow-float transition-transform hover:-translate-y-0.5"
    >
      <span className="grid size-8 place-items-center rounded-full bg-sun text-ink">
        <Sparkles className="size-4" strokeWidth={2.4} aria-hidden />
      </span>
      {label}
    </button>
  )
}

/** The assistant as a sheet over the canvas; Escape closes and focus returns to where it was. */
export function ChatDrawer({
  open,
  onClose,
  children,
  side = 'left',
  label = 'Assistant',
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  side?: 'left' | 'right'
  label?: string
}) {
  const reduce = useReducedMotion()
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const back = document.activeElement as HTMLElement | null
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    panel.current?.focus()
    return () => {
      window.removeEventListener('keydown', key)
      back?.focus?.()
    }
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="no-print fixed inset-0 z-40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button type="button" aria-label="Close the assistant" className="absolute inset-0 cursor-default bg-ink/25" onClick={onClose} />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            tabIndex={-1}
            className={`absolute top-4 bottom-4 flex w-[440px] max-w-[calc(100vw-32px)] flex-col outline-none ${side === 'left' ? 'left-4' : 'right-4'}`}
            initial={reduce ? false : { x: side === 'left' ? -40 : 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduce ? undefined : { x: side === 'left' ? -40 : 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 30 }}
          >
            {children}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute top-4 right-4 grid size-8 place-items-center rounded-full text-sage hover:bg-ink-2 hover:text-white"
            >
              <X className="size-4" aria-hidden />
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
