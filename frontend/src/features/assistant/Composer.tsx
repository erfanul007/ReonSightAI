import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { ArrowUp, Paperclip } from 'lucide-react'
import { cn } from '@/lib/utils'

const ACCEPT = 'image/*,video/*,.txt,.json,.md,text/plain,application/json'

/** One input for everything: type to ask, drop or attach files to hand over evidence. */
export function Composer({
  onAsk,
  onFiles,
  placeholder,
  dark,
  disabled,
}: {
  onAsk?: (q: string) => void
  onFiles?: (files: File[]) => void
  placeholder: string
  dark?: boolean
  disabled?: boolean
}) {
  const [value, setValue] = useState('')
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const q = value.trim()
    if (!q || !onAsk) return
    onAsk(q)
    setValue('')
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    const files = [...e.dataTransfer.files]
    if (files.length && onFiles) onFiles(files)
  }

  return (
    <form
      onSubmit={submit}
      onDragOver={(e) => {
        if (!onFiles) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cn(
        'flex items-center gap-1.5 rounded-[16px] border p-1.5 pl-3 transition-colors',
        dark ? 'border-ink-2 bg-deep focus-within:border-sage/60' : 'border-line bg-surface focus-within:border-ink',
        over && 'border-sun ring-4 ring-sun/25',
      )}
    >
      {onFiles && (
        <>
          <button
            type="button"
            onClick={() => file.current?.click()}
            className={cn('grid size-9 shrink-0 place-items-center rounded-[10px] transition-colors', dark ? 'text-sage hover:bg-ink-2 hover:text-white' : 'text-muted hover:bg-sand hover:text-ink')}
            aria-label="Attach photos, clips or notes"
          >
            <Paperclip className="size-4" aria-hidden />
          </button>
          <input
            ref={file}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              if (files.length) onFiles(files)
              e.target.value = ''
            }}
          />
        </>
      )}
      <label className="sr-only" htmlFor="composer">{placeholder}</label>
      <input
        id="composer"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        disabled={disabled || !onAsk}
        autoComplete="off"
        className={cn(
          'min-h-10 min-w-0 flex-1 bg-transparent text-[14px] outline-none',
          dark ? 'text-white placeholder:text-sage/80' : 'text-ink placeholder:text-muted',
        )}
        style={{ outline: 'none' }}
      />
      <button
        type="submit"
        disabled={!value.trim()}
        aria-label="Send"
        className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-sun text-ink transition-[transform,opacity] hover:-translate-y-px disabled:opacity-40 disabled:hover:translate-y-0"
      >
        <ArrowUp className="size-4" strokeWidth={2.6} aria-hidden />
      </button>
    </form>
  )
}
