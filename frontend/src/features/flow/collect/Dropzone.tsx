import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { cn } from '@/lib/utils'
import { validateMedia } from './fileChecks'

/** One large target for photos and clips: drop, click, Enter or Space. Only valid files are handed on. */
export function Dropzone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [problems, setProblems] = useState<string[]>([])

  const handle = async (list: FileList | null) => {
    const files = Array.from(list ?? [])
    if (files.length === 0) return
    const { accepted, problems: rejected } = await validateMedia(files)
    setProblems(rejected)
    if (accepted.length > 0) onFiles(accepted)
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void handle(event.dataTransfer.files)
        }}
        className={cn(
          'flex w-full flex-col items-center rounded-[var(--radius-card)] border border-dashed px-6 py-14 text-center transition-colors',
          dragging ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:border-muted-foreground/50',
        )}
      >
        <Upload className="size-6 text-muted-foreground" aria-hidden />
        <span className="mt-4 text-base font-medium text-foreground">Drop photos and clips here</span>
        <span className="mt-1 text-sm text-primary">or choose files</span>
        <span className="mt-4 text-[13px] text-muted-foreground">
          Photos, or MP4, MOV and WebM clips up to 2 minutes and 200 MB.
        </span>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept="image/*,video/mp4,video/quicktime,video/webm"
        aria-label="Choose photos or clips"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          void handle(event.target.files)
          event.target.value = ''
        }}
      />
      {problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1 text-sm text-warning">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
