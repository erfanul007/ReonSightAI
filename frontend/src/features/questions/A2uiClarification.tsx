// Lightweight A2UI v0.9 surface parser (D29, backend `collaboration/a2ui.py`).
// Extracts the interactive control descriptor from the backend's A2UI messages so QuestionStage can drive the surface.
import type { A2uiComponent, A2uiMessage } from '@/api/types'

export type ParsedA2uiSurface = {
  surfaceId: string
  version: string
  choice?: { multiple: boolean; options: { label: string; value: string }[] }
  textField?: { label: string; number: boolean; unit: string }
  upload?: { label: string }
  submitLabel: string
  unknownLabel: string
}

export function parseA2uiSurface(messages: A2uiMessage[] | undefined): ParsedA2uiSurface | null {
  if (!messages?.length) return null
  let surfaceId = ''
  let version = 'v0.9'
  const byId = new Map<string, A2uiComponent>()

  for (const msg of messages) {
    if ('version' in msg && msg.version) version = msg.version
    if ('createSurface' in msg) surfaceId = msg.createSurface.surfaceId
    if ('updateComponents' in msg) {
      if (!surfaceId) surfaceId = msg.updateComponents.surfaceId
      for (const c of msg.updateComponents.components) byId.set(c.id, c)
    }
  }
  if (!surfaceId || byId.size === 0) return null

  const textOf = (id: string, fallback: string) => {
    const c = byId.get(id)
    return c?.component === 'Text' ? c.text : fallback
  }

  let choice: ParsedA2uiSurface['choice']
  let textField: ParsedA2uiSurface['textField']
  let upload: ParsedA2uiSurface['upload']
  let submitLabel = 'Send'
  let unknownLabel = "I don't know"

  for (const c of byId.values()) {
    if (c.component === 'ChoicePicker') {
      choice = { multiple: c.variant === 'multipleSelection', options: c.options }
    } else if (c.component === 'TextField') {
      const unitMatch = /\(([^)]+)\)\s*$/.exec(c.label)
      textField = { label: c.label, number: c.variant === 'number', unit: unitMatch?.[1] ?? '' }
    } else if (c.component === 'Button') {
      const label = textOf(c.child, c.id)
      const eventName = c.action.event.name
      if (eventName === 'upload_photo') upload = { label }
      else if (eventName === 'submit_response' && c.action.event.context.unknown === true) unknownLabel = label
      else if (eventName === 'submit_response') submitLabel = label
    }
  }

  return { surfaceId, version, choice, textField, upload, submitLabel, unknownLabel }
}
