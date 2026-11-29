import type { CopilotReply } from '@/api/types'

/** What a chat message carries besides its text. Later tasks render these through `ThreadPanel.renderCard`. */
export type MessageCard =
  | { kind: 'question'; clarificationId: string }
  | { kind: 'blocker'; findingId: string }
  | { kind: 'sms'; followupId: string }
  | { kind: 'retry' }
  | { kind: 'summary'; revision: number }
  | { kind: 'copilot'; reply: CopilotReply }
  | { kind: 'uploads'; evidenceIds: string[] }

/**
 * One chat message. `id` is deterministic per trigger (`blocker:<findingId>`, `summary:<runId>`, …), so the same
 * event, a replayed event and the snapshot rebuild all land on one message.
 */
export type AssistantMessage = {
  id: string
  from: 'assistant' | 'user'
  text: string
  at: string // ISO UTC
  card?: MessageCard
  trigger?: string // the event kind or 'snapshot' / 'user' / 'copilot' / 'upload' / 'followup'
}

/** `live` = arrived this session (animate it); restored messages came from the first snapshot (no replay). */
export type ThreadMessage = AssistantMessage & { live: boolean }
