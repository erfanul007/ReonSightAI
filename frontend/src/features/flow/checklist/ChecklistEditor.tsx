import { useCallback, useState } from 'react'
import type { AnswerValue, Evidence } from '@/api/types'
import { Button } from '@/components/Button'
import type { ChecklistItem, ImageItem } from '@/lib/checklist.types'

function editableValue(item: ChecklistItem, current: AnswerValue | null | undefined): AnswerValue | null {
  switch (item.type) {
    case 'Radio':
      return { type: 'radio', partId: current?.type === 'radio' ? current.partId : null }
    case 'Checkbox':
      return {
        type: 'checkbox',
        partIds: current?.type === 'checkbox'
          ? item.parts.filter((part) => current.partIds.includes(part.id)).map((part) => part.id)
          : [],
      }
    case 'Freetext':
      return { type: 'text', text: current?.type === 'text' ? current.text : '' }
    case 'Image':
      return { type: 'image', slots: current?.type === 'image' ? current.slots : {} }
    default:
      return null
  }
}

function canSave(item: ChecklistItem, value: AnswerValue): boolean {
  switch (value.type) {
    case 'radio':
      return item.type === 'Radio' && item.parts.some((part) => part.id === value.partId)
    case 'checkbox':
      return item.type === 'Checkbox' && item.parts.every((part) => !part.required || value.partIds.includes(part.id))
    case 'text':
      return value.text.trim().length > 0
    case 'image':
      return item.type === 'Image'
        && item.parts.some((part) => value.slots[part.id]?.length > 0)
        && item.parts.every((part) => {
          const count = value.slots[part.id]?.length ?? 0
          return count <= part.maxAttachments && (!part.required || count > 0)
        })
  }
}

const optionClass = 'flex items-start gap-2 py-1 text-sm'
const inputClass = 'mt-0.5 size-4 shrink-0 accent-foreground'

export function ChecklistEditor({
  item,
  initialValue,
  evidence,
  busy,
  stale,
  waitingForRevision,
  onSave,
  onCancel,
}: {
  item: ChecklistItem
  initialValue: AnswerValue | null | undefined
  evidence: Evidence[]
  busy: boolean
  stale: boolean
  waitingForRevision: boolean
  onSave: (value: AnswerValue) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(() => editableValue(item, initialValue))
  const focusEditor = useCallback((node: HTMLFieldSetElement | null) => {
    node?.querySelector<HTMLElement>('input:not(:disabled), textarea')?.focus()
  }, [])

  if (!value) return null
  const saveEnabled = !busy && !waitingForRevision && canSave(item, value)

  return (
    <form
      className="mt-3 space-y-3 border-l border-border pl-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (saveEnabled) onSave(value.type === 'text' ? { type: 'text', text: value.text.trim() } : value)
      }}
    >
      <fieldset ref={focusEditor} disabled={busy}>
        <legend className="sr-only">{item.title}</legend>
        {item.type === 'Radio' && value.type === 'radio' && item.parts.map((part) => (
          <label className={optionClass} key={part.id}>
            <input
              className={inputClass}
              type="radio"
              name={item.id}
              checked={value.partId === part.id}
              onChange={() => setValue({ type: 'radio', partId: part.id })}
            />
            {part.text}
          </label>
        ))}

        {item.type === 'Checkbox' && value.type === 'checkbox' && item.parts.map((part) => {
          const checked = value.partIds.includes(part.id)
          return (
            <label className={optionClass} key={part.id}>
              <input
                className={inputClass}
                type="checkbox"
                checked={checked}
                onChange={() => setValue({
                  type: 'checkbox',
                  partIds: checked ? value.partIds.filter((id) => id !== part.id) : [...value.partIds, part.id],
                })}
              />
              <span>
                {part.text}
                {part.required && <span className="text-muted-foreground"> · Required</span>}
              </span>
            </label>
          )
        })}

        {item.type === 'Freetext' && value.type === 'text' && (
          <textarea
            aria-label={item.title}
            rows={Math.max(2, item.rows || 3)}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm"
            value={value.text}
            onChange={(event) => setValue({ type: 'text', text: event.target.value })}
          />
        )}

        {item.type === 'Image' && value.type === 'image' && (
          <ImageChoices
            item={item}
            evidence={evidence}
            slots={value.slots}
            onChange={(slots) => setValue({ type: 'image', slots })}
          />
        )}
      </fieldset>
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={!saveEnabled}>
          {busy ? 'Saving…' : stale ? 'Save my draft' : 'Save'}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          {stale ? 'Discard draft' : 'Cancel'}
        </Button>
      </div>
    </form>
  )
}

function ImageChoices({
  item,
  evidence,
  slots,
  onChange,
}: {
  item: ImageItem
  evidence: Evidence[]
  slots: Record<string, string[]>
  onChange: (slots: Record<string, string[]>) => void
}) {
  return item.parts.map((part) => {
    const assigned = slots[part.id] ?? []
    const choices = evidence.filter((entry) => assigned.includes(entry.id)
      || (entry.kind === 'photo' && ['Image', 'Both', 'All'].includes(part.allowedAttachmentType))
      || (entry.kind === 'video' && ['Video', 'All'].includes(part.allowedAttachmentType)))
    const missing = assigned.filter((id) => !choices.some((entry) => entry.id === id))
    const toggle = (id: string) => {
      const next = assigned.includes(id) ? assigned.filter((existing) => existing !== id) : [...assigned, id]
      onChange({ ...slots, [part.id]: next })
    }

    return (
      <fieldset key={part.id} className="mb-3 last:mb-0">
        <legend className="mb-1.5 text-sm">
          {part.title}
          <span className="text-xs text-muted-foreground">
            {' · '}{assigned.length} of {part.maxAttachments} assigned{part.required && ' · Required'}
          </span>
        </legend>
        {!choices.length && !missing.length && (
          <p className="text-sm text-muted-foreground">No matching evidence yet.</p>
        )}
        <div className="flex flex-wrap gap-3">
          {choices.map((entry) => {
            const selected = assigned.includes(entry.id)
            const thumbnail = entry.thumbUrl ?? entry.keyframes?.[0]?.url
              ?? (entry.kind === 'photo' ? entry.url : undefined)
            return (
              <label key={entry.id} className="flex w-28 flex-col gap-1 text-xs text-muted-foreground">
                {thumbnail && (
                  <img src={thumbnail} alt="" loading="lazy" className="h-16 w-full rounded-sm object-cover" />
                )}
                <span className="flex items-start gap-1.5">
                  <input
                    className={inputClass}
                    type="checkbox"
                    checked={selected}
                    disabled={!selected && assigned.length >= part.maxAttachments}
                    onChange={() => toggle(entry.id)}
                  />
                  {entry.label}
                </span>
              </label>
            )
          })}
          {missing.map((id) => (
            <label key={id} className={optionClass}>
              <input type="checkbox" className={inputClass} checked onChange={() => toggle(id)} />
              {id} (unavailable)
            </label>
          ))}
        </div>
      </fieldset>
    )
  })
}
