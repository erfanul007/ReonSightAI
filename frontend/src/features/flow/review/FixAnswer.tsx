import { useState } from 'react'
import { useReviewAnswer } from '@/api/hooks'
import type { AnswerValue, ItemAnswer } from '@/api/types'
import { Button } from '@/components/Button'
import type { CheckboxItem, ChecklistItem, FreetextItem, RadioItem } from '@/lib/checklist.types'

export type EditableItem = RadioItem | CheckboxItem | FreetextItem

export const isEditable = (item: ChecklistItem | undefined): item is EditableItem =>
  item?.type === 'Radio' || item?.type === 'Checkbox' || item?.type === 'Freetext'

const initialValue = (item: EditableItem, answer?: ItemAnswer): AnswerValue => {
  const current = answer?.value
  if (item.type === 'Radio') return { type: 'radio', partId: current?.type === 'radio' ? current.partId : null }
  if (item.type === 'Checkbox') return { type: 'checkbox', partIds: current?.type === 'checkbox' ? current.partIds : [] }
  return { type: 'text', text: current?.type === 'text' ? current.text : '' }
}

const hasValue = (value: AnswerValue) =>
  value.type === 'radio' ? value.partId !== null : value.type === 'checkbox' ? true : value.type === 'text' ? Boolean(value.text.trim()) : false

/**
 * Inline editor for the checklist item behind a finding. Only the item's permitted options can be chosen.
 * A 409 means the snapshot moved on while editing: the user re-applies once the fresh snapshot has arrived.
 */
export function FixAnswer({
  siteId,
  item,
  answer,
  revision,
  onSaved,
  onCancel,
}: {
  siteId: string
  item: EditableItem
  answer?: ItemAnswer
  revision: number
  onSaved: () => void
  onCancel: () => void
}) {
  const mutation = useReviewAnswer(siteId)
  const [openedAt] = useState(revision)
  const [value, setValue] = useState<AnswerValue>(() => initialValue(item, answer))
  const [staleRevision, setStaleRevision] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canSave = (staleRevision === null || revision > staleRevision) && hasValue(value) && !mutation.isPending

  async function save() {
    const expectedRevision = staleRevision === null ? openedAt : revision
    setError(null)
    try {
      await mutation.mutateAsync({ itemId: item.id, cmd: { action: 'correct', value }, expectedRevision })
      onSaved()
    } catch (err) {
      if (err instanceof Error && /^409\b/.test(err.message)) setStaleRevision(expectedRevision)
      else setError(err instanceof Error ? err.message : 'Could not save the answer')
    }
  }

  return (
    <form
      aria-label={`Fix answer: ${item.title}`}
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) void save()
      }}
      className="space-y-3"
    >
      <fieldset disabled={mutation.isPending} className="space-y-2">
        <legend className="text-[15px] font-medium text-foreground">{item.title}</legend>
        {item.type === 'Radio' &&
          item.parts.map((part) => (
            <label key={part.id} className="flex items-center gap-2 text-[15px] text-foreground">
              <input
                type="radio"
                name={`fix-${item.id}`}
                checked={value.type === 'radio' && value.partId === part.id}
                onChange={() => setValue({ type: 'radio', partId: part.id })}
              />
              {part.text}
            </label>
          ))}
        {item.type === 'Checkbox' &&
          item.parts.map((part) => (
            <label key={part.id} className="flex items-center gap-2 text-[15px] text-foreground">
              <input
                type="checkbox"
                checked={value.type === 'checkbox' && value.partIds.includes(part.id)}
                onChange={(event) =>
                  setValue((current) => {
                    const ids = current.type === 'checkbox' ? current.partIds : []
                    return { type: 'checkbox', partIds: event.target.checked ? [...ids, part.id] : ids.filter((id) => id !== part.id) }
                  })
                }
              />
              {part.text}
            </label>
          ))}
        {item.type === 'Freetext' && (
          <textarea
            aria-label={item.title}
            rows={Math.min(Math.max(item.rows || 2, 2), 5)}
            value={value.type === 'text' ? value.text : ''}
            onChange={(event) => setValue({ type: 'text', text: event.target.value })}
            className="block w-full rounded-lg border border-border bg-surface px-3 py-2 text-[15px] text-foreground"
          />
        )}
      </fieldset>
      {staleRevision !== null && (
        <p role="alert" className="text-sm text-muted-foreground">
          {revision > staleRevision
            ? 'This answer changed while you were editing. Check it and save again.'
            : 'This answer changed while you were editing. Loading the latest version…'}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={!canSave}>
          {mutation.isPending ? 'Saving…' : 'Save answer'}
        </Button>
        <Button variant="link" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
