import { useState } from 'react'
import { useAnswerClarification, useUploadEvidence } from '@/api/hooks'
import type { Clarification } from '@/api/types'

const fieldClass = 'mt-1 block w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-foreground'

const uploadTypes = {
  photo: 'image/*',
  video: 'video/*',
  both: 'image/*,video/*',
}

export function ProfessionalClarification({
  siteId,
  clarification,
}: {
  siteId: string
  clarification: Clarification
}) {
  const answerMutation = useAnswerClarification(siteId)
  const uploadMutation = useUploadEvidence(siteId)
  const [value, setValue] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [uploadedIds, setUploadedIds] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const { control, question, state } = clarification
  const saving = answerMutation.isPending || uploadMutation.isPending

  async function submit(unknown = false) {
    setError(null)
    try {
      let answer: string | string[] = unknown ? 'unknown' : value.trim()
      if (!unknown && control.type === 'upload') {
        const ids = uploadedIds.length
          ? uploadedIds
          : (await uploadMutation.mutateAsync(files)).map(({ id }) => id)
        setUploadedIds(ids)
        answer = ids
      }
      await answerMutation.mutateAsync({ clarificationId: clarification.id, answer })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save the answer')
    }
  }

  if (state !== 'open') {
    const answer = clarification.answer
    return (
      <p>
        <span className="font-medium text-foreground">{question}</span>{' '}
        <span className="text-muted-foreground">
          {state === 'unknown' ? 'I don’t know' :
            Array.isArray(answer) ? 'Evidence supplied' : [answer, control.type === 'number' && control.unit].filter(Boolean).join(' ')}
        </span>
      </p>
    )
  }

  const canSubmit = control.type === 'upload' ? files.length > 0 : Boolean(value.trim())
  return (
    <form onSubmit={(event) => {
      event.preventDefault()
      if (canSubmit && !saving) void submit()
    }}>
      <fieldset disabled={saving} className="space-y-2">
        <legend className="mb-1 font-medium text-foreground">Professional clarification</legend>
        <label className="block text-foreground">
          {question}
          {control.type === 'choice' && (
            <select className={fieldClass} required value={value} onChange={(e) => setValue(e.target.value)}>
              <option value="">Select an answer</option>
              {control.options.map((option) => <option key={option}>{option}</option>)}
            </select>
          )}
          {control.type === 'number' && (
            <span className="flex items-center gap-2">
              <input className={fieldClass} type="number" step="any" required value={value} onChange={(e) => setValue(e.target.value)} />
              <span className="shrink-0">{control.unit}</span>
            </span>
          )}
          {control.type === 'text' && (
            <textarea className={fieldClass} rows={2} required value={value} onChange={(e) => setValue(e.target.value)} />
          )}
          {control.type === 'upload' && (
            <input className={fieldClass} type="file" multiple accept={uploadTypes[control.accept]} onChange={(e) => {
              setFiles(Array.from(e.target.files ?? []))
              setUploadedIds([])
            }} />
          )}
        </label>
        {clarification.example && <p className="text-muted-foreground">{clarification.example}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={!canSubmit} className="rounded-md bg-primary px-3 py-1.5 font-medium text-white disabled:opacity-50">
            {saving ? 'Saving…' : 'Save answer'}
          </button>
          <button type="button" onClick={() => void submit(true)} className="rounded-md border border-border bg-surface px-3 py-1.5 font-medium">
            I don’t know
          </button>
        </div>
      </fieldset>
      {error && <p role="alert" className="mt-1 text-danger">{error}</p>}
    </form>
  )
}
