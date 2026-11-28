import { useId } from 'react'
import type { Clarification } from '@/api/types'
import { Button } from '@/components/Button'
import type { ProfessionalAnswerState } from './useProfessionalAnswer'

const fieldClass =
  'mt-2 block w-full rounded-lg border border-border bg-surface px-3 py-2 text-[15px] text-foreground'
const uploadTypes = { photo: 'image/*', video: 'video/*', both: 'image/*,video/*' }

/**
 * Fields only. The submit button lives in the card's action row and points at this form by `formId`,
 * so the card keeps its three controls.
 */
export function ProfessionalAnswerFields({
  clarification,
  state,
  formId,
  onSaved,
}: {
  clarification: Clarification
  state: ProfessionalAnswerState
  formId: string
  onSaved: () => void
}) {
  const { control, question, example } = clarification
  const noteId = useId()
  const disabled = state.saving || state.unknown
  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.preventDefault()
        if (state.canSubmit && !state.saving) void state.submit().then((ok) => ok && onSaved())
      }}
      className="space-y-3"
    >
      <label className="block text-[15px] font-medium text-foreground">
        {question}
        {control.type === 'choice' && (
          <select className={fieldClass} disabled={disabled} value={state.value} onChange={(e) => state.setValue(e.target.value)}>
            <option value="">Select an answer</option>
            {control.options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        )}
        {control.type === 'number' && (
          <span className="mt-2 flex items-center gap-2">
            <input
              className={`${fieldClass} mt-0 max-w-40`}
              type="number"
              step="any"
              disabled={disabled}
              value={state.value}
              onChange={(e) => state.setValue(e.target.value)}
            />
            <span className="text-muted-foreground">{control.unit}</span>
          </span>
        )}
        {control.type === 'text' && (
          <textarea className={fieldClass} rows={2} disabled={disabled} value={state.value} onChange={(e) => state.setValue(e.target.value)} />
        )}
        {control.type === 'upload' && (
          <input
            className={fieldClass}
            type="file"
            multiple
            disabled={disabled}
            accept={uploadTypes[control.accept]}
            onChange={(e) => {
              state.setFiles(Array.from(e.target.files ?? []))
              state.setUploadedIds([])
            }}
          />
        )}
      </label>
      {example && <p id={noteId} className="text-sm text-muted-foreground">{example}</p>}
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" checked={state.unknown} onChange={(e) => state.setUnknown(e.target.checked)} />
        I don’t know
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  )
}

/** The submit control, rendered in the action row. */
export function ProfessionalAnswerSubmit({ state, formId }: { state: ProfessionalAnswerState; formId: string }) {
  return (
    <Button type="submit" form={formId} disabled={!state.canSubmit || state.saving}>
      {state.saving ? 'Saving…' : 'Save answer'}
    </Button>
  )
}
