import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Native modal `<dialog>`: `showModal()` makes the rest of the page inert (focus cannot escape), Escape and a click
 * on the backdrop close it, and focus returns to whatever opened it. Mount it only while open.
 * jsdom has no `showModal`; there it falls back to the `open` attribute so unit tests still run.
 */
export function ModalDialog({
  onClose,
  canClose = true,
  className,
  children,
  ...aria
}: {
  onClose: () => void
  /** False while a request is in flight: Escape and backdrop clicks are ignored. */
  canClose?: boolean
  className?: string
  children: ReactNode
  'aria-label'?: string
  'aria-labelledby'?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const closeRef = useRef({ onClose, canClose })
  useEffect(() => {
    closeRef.current = { onClose, canClose }
  })

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    try {
      dialog.showModal()
    } catch {
      dialog.setAttribute('open', '')
    }
    if (!dialog.contains(document.activeElement)) {
      const first = dialog.querySelector<HTMLElement>(FOCUSABLE)
      ;(first ?? dialog).focus()
    }
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close()
      else dialog.removeAttribute('open')
      if (trigger?.isConnected) trigger.focus()
    }
  }, [])

  const requestClose = () => {
    if (closeRef.current.canClose) closeRef.current.onClose()
  }

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      {...aria}
      onCancel={(e) => {
        e.preventDefault()
        requestClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          requestClose()
        }
      }}
      // A click on ::backdrop targets the dialog itself (it has no padding of its own).
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose()
      }}
      className={cn('m-auto max-h-[100dvh] max-w-[100vw] bg-transparent p-0 text-foreground backdrop:bg-canvas/70 backdrop:backdrop-blur-xs', className)}
    >
      {children}
    </dialog>
  )
}
