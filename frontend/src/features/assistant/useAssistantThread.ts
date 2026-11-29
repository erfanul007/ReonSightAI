import { useCallback, useMemo, useState } from 'react'
import { useAskCopilot, useFollowups, useRunEvents, useSnapshot, useTranscribeQuestion, useUploadEvidence } from '@/api/hooks'
import type { RunEvent } from '@/api/types'
import type { AssistantMessage, ThreadMessage } from './messages'
import { evidenceCounts, messageForEvent, messagesFromSnapshot, smsMessage, suggestionsFor, X1_COPY } from './templates'

const now = () => new Date().toISOString()
const uid = () => crypto.randomUUID()

/**
 * Clara's thread: derived, not persisted. The first snapshot gives the restored messages (`live: false`); anything
 * seen later (events, user input, copilot replies, new snapshot state) is appended in arrival order (`live: true`).
 * A message keeps its place once seen, even when the snapshot no longer produces it (e.g. a blocker was accepted).
 */
export function useAssistantThread(siteId: string) {
  const { data: snapshot } = useSnapshot(siteId)
  const { data: followups } = useFollowups(siteId)
  const ask = useAskCopilot(siteId)
  const upload = useUploadEvidence(siteId)
  const transcribe = useTranscribeQuestion(siteId)
  const [events, setEvents] = useState<RunEvent[]>([])
  const [log, setLog] = useState<AssistantMessage[]>([])
  const [restored, setRestored] = useState<Set<string> | null>(null)
  const [topic, setTopic] = useState<string | null>(null) // what the copilot is thinking about right now (D47)

  const onEvent = useCallback((e: RunEvent) => setEvents((prev) => [...prev, e]), [])
  useRunEvents(siteId, onEvent)

  const derived = useMemo(() => {
    if (!snapshot) return []
    const all = [
      ...messagesFromSnapshot(snapshot),
      ...events.map((e) => messageForEvent(e, snapshot)).filter((m) => m !== null),
      ...(followups ?? []).filter((f) => f.state === 'draft').map(smsMessage),
    ]
    return [...new Map(all.map((m) => [m.id, m])).values()]
  }, [snapshot, events, followups])

  // Adjust state while rendering (React's "store info from previous renders" pattern): no effect, no extra paint.
  if (snapshot && restored === null) {
    const first = messagesFromSnapshot(snapshot)
    setRestored(new Set(first.map((m) => m.id)))
    setLog((prev) => [...first, ...prev])
  } else if (restored !== null) {
    const known = new Set(log.map((m) => m.id))
    const fresh = derived.filter((m) => !known.has(m.id))
    if (fresh.length) setLog((prev) => [...prev, ...fresh.filter((m) => !prev.some((p) => p.id === m.id))])
  }

  const messages: ThreadMessage[] = useMemo(() => {
    const latest = new Map(derived.map((m) => [m.id, m]))
    return log.map((m) => {
      const now = latest.get(m.id) ?? m
      // the summary keeps the revision it arrived with: a later edit must not trigger a new paid summary (decision 3)
      return { ...now, card: m.card?.kind === 'summary' ? m.card : now.card, live: !restored?.has(m.id) }
    })
  }, [log, derived, restored])

  const add = (m: AssistantMessage) => setLog((prev) => [...prev, m])

  async function send(text: string) {
    const question = text.trim()
    if (!question) return
    add({ id: `user:${uid()}`, from: 'user', text: question, at: now(), trigger: 'user' })
    try {
      setTopic(null)
      const reply = await ask.mutateAsync({ question, onThinking: setTopic })
      add({ id: `copilot:${uid()}`, from: 'assistant', text: reply.answer || X1_COPY.noEvidence, at: now(),
        trigger: 'copilot', card: { kind: 'copilot', reply } })
    } catch {
      add({ id: `copilot-error:${uid()}`, from: 'assistant', text: X1_COPY.copilotFailed, at: now(), trigger: 'copilot' })
    }
  }

  /** A spoken question (D46): shown as the user's message once heard, then asked like typed text. */
  async function sendVoice(audio: File) {
    let heard: string
    try {
      heard = await transcribe.mutateAsync(audio)
    } catch {
      return add({ id: `voice-error:${uid()}`, from: 'assistant', text: X1_COPY.voiceNotHeard, at: now(), trigger: 'voice' })
    }
    await send(heard)
  }

  async function sendFiles(files: File[]) {
    if (!files.length) return
    add({ id: `user:${uid()}`, from: 'user', at: now(), trigger: 'user',
      text: files.length === 1 ? files[0].name : `${files.length} files` })
    try {
      const added = await upload.mutateAsync(files)
      add({ id: `uploads:${added.map((e) => e.id).join(',')}`, from: 'assistant', at: now(), trigger: 'upload',
        text: added.length ? `Got ${evidenceCounts(added)}.` : X1_COPY.uploadFailed,
        card: added.length ? { kind: 'uploads', evidenceIds: added.map((e) => e.id) } : undefined })
    } catch {
      add({ id: `upload-error:${uid()}`, from: 'assistant', text: X1_COPY.uploadFailed, at: now(), trigger: 'upload' })
    }
  }

  const pending = ask.isPending || upload.isPending || transcribe.isPending
  // One honest line while the user waits; never a silent spinner.
  const working = transcribe.isPending ? X1_COPY.hearing
    : ask.isPending ? (topic ? `${topic}…` : X1_COPY.reading)
    : upload.isPending ? X1_COPY.adding
    : null
  const last = messages.at(-1)
  const followUps = last?.card?.kind === 'copilot' ? last.card.reply.suggestions : []
  const suggestions = pending || !snapshot ? [] : followUps.length ? followUps : suggestionsFor(snapshot)

  return { messages, send, sendVoice, sendFiles, pending, working, snapshot, suggestions }
}
