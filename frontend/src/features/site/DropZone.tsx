import { useRef, useState, type DragEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowUp, CloudUpload } from 'lucide-react'
import { cn } from '@/lib/utils'

const ACCEPT = 'image/*,video/*,.txt,.json,.md,text/plain,application/json'
const KINDS = ['Photos', 'Clips ≤ 2 min', 'Transcript', 'Notes']

/** The ink drop-or-ask composer from S1 / J3 start: drop files anywhere on it, or type. */
export function DropZone({
  onFiles,
  onAsk,
  placeholder = 'Or tell me about the visit…',
  busy,
  className,
}: {
  onFiles: (files: File[]) => void
  onAsk?: (text: string) => void
  placeholder?: string
  busy?: boolean
  className?: string
}) {
  const reduce = useReducedMotion()
  const [over, setOver] = useState(false)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    const files = [...e.dataTransfer.files]
    if (files.length) onFiles(files)
  }

  return (
    <motion.div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false)
      }}
      onDrop={drop}
      animate={over && !reduce ? { scale: 1.012 } : { scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      className={cn(
        'relative rounded-[24px] bg-ink p-3 text-white shadow-[0_30px_80px_-40px_rgb(16_36_28/70%)]',
        over && 'ring-4 ring-sun/40',
        className,
      )}
    >
      {/* The sun-edge glow while files hover over it. */}
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute -inset-px rounded-[25px] opacity-0 transition-opacity duration-300',
          'bg-[conic-gradient(from_180deg,rgb(255_176_32/0%),rgb(255_176_32/70%),rgb(229_83_61/40%),rgb(255_176_32/0%))] [mask:linear-gradient(#000,#000)_content-box,linear-gradient(#000,#000)] [mask-composite:exclude] p-px',
          over && 'opacity-100',
        )}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className="group flex w-full flex-col items-center gap-3 rounded-[18px] border-[1.5px] border-dashed border-sage/40 px-6 py-8 transition-colors hover:border-sun/70 hover:bg-deep focus-visible:border-sun"
      >
        <span className="grid size-11 place-items-center rounded-full bg-deep text-sun transition-transform group-hover:-translate-y-0.5">
          <CloudUpload className="size-5" aria-hidden />
        </span>
        <span className="font-display text-[19px] font-extrabold tracking-[-0.02em]">
          {over ? 'Let go to hand it over' : 'Drop the visit here'}
        </span>
        <span className="flex flex-wrap justify-center gap-1.5">
          {KINDS.map((k) => (
            <span key={k} className="rounded-full bg-deep px-2.5 py-1 text-[11.5px] font-semibold text-sage">{k}</span>
          ))}
        </span>
        <span className="text-[12.5px] text-sage/90">or click to choose files</span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose visit files"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          if (files.length) onFiles(files)
          e.target.value = ''
        }}
      />
      {onAsk && (
        <form
          className="mt-2 flex items-center gap-2 px-2 pt-1"
          onSubmit={(e) => {
            e.preventDefault()
            if (!text.trim()) return
            onAsk(text.trim())
            setText('')
          }}
        >
          <label htmlFor="drop-ask" className="sr-only">{placeholder}</label>
          <input
            id="drop-ask"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            className="min-h-10 flex-1 bg-transparent text-[14px] text-white placeholder:text-sage/80"
            style={{ outline: 'none' }}
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={!text.trim()}
            className="grid size-9 place-items-center rounded-[10px] bg-sun text-ink transition-opacity disabled:opacity-40"
          >
            <ArrowUp className="size-4" strokeWidth={2.6} aria-hidden />
          </button>
        </form>
      )}
    </motion.div>
  )
}
