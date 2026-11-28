import { useState } from 'react'
import { Button } from '@/components/Button'

type Kind = 'note' | 'transcript'

/** The quiet alternative to media: paste a transcript (JSON or plain text) or write a note. */
export function TextEvidenceForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (input: { kind: Kind; text: string }) => void
  onCancel: () => void
}) {
  const [kind, setKind] = useState<Kind>('note')
  const [text, setText] = useState('')
  const [touched, setTouched] = useState(false)
  const empty = text.trim() === ''

  return (
    <form
      className="mt-4 space-y-3 rounded-[var(--radius-card)] border border-border bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault()
        setTouched(true)
        if (empty) return
        onSubmit({ kind, text: text.trim() })
      }}
    >
      <fieldset className="flex items-center gap-5 text-sm">
        <legend className="sr-only">What are you adding?</legend>
        {(['note', 'transcript'] as const).map((value) => (
          <label key={value} className="inline-flex items-center gap-2 text-foreground">
            <input type="radio" name="text-evidence-kind" checked={kind === value} onChange={() => setKind(value)} />
            {value === 'note' ? 'A note' : 'A transcript'}
          </label>
        ))}
      </fieldset>
      <div>
        <label htmlFor="text-evidence" className="sr-only">
          {kind === 'note' ? 'Note' : 'Transcript'}
        </label>
        <textarea
          id="text-evidence"
          rows={6}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={
            kind === 'note' ? 'e.g. Homeowner wants the outdoor unit on the north wall.' : 'Paste the transcript here, as JSON or plain text.'
          }
          aria-invalid={touched && empty}
          className="w-full rounded-[var(--radius-input)] border border-border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground"
        />
        {touched && empty && <p className="mt-1 text-sm text-warning">Write or paste something first.</p>}
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit">{kind === 'note' ? 'Add note' : 'Add transcript'}</Button>
        <Button variant="link" className="text-muted-foreground" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
