import { useCallback, useEffect, useSyncExternalStore } from 'react'

/**
 * What the installer did in this sitting, per site: the picked question, the ones skipped with
 * "I don't know" and the ones decided. Shared so QuestionStage and UpNext stay in step without
 * the page wiring state between them. Not persisted: the snapshot is the truth, this is only focus.
 */
export type QuestionSession = { currentId: string | null; skipped: string[]; decided: string[] }

const EMPTY: QuestionSession = { currentId: null, skipped: [], decided: [] }
const sessions = new Map<string, QuestionSession>()
const listeners = new Set<() => void>()

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function updateSession(siteId: string, patch: (s: QuestionSession) => Partial<QuestionSession>) {
  const prev = sessions.get(siteId) ?? EMPTY
  sessions.set(siteId, { ...prev, ...patch(prev) })
  listeners.forEach((fn) => fn())
}

export function useQuestionSession(siteId: string) {
  const session = useSyncExternalStore(subscribe, () => sessions.get(siteId) ?? EMPTY)
  const update = useCallback((patch: (s: QuestionSession) => Partial<QuestionSession>) => updateSession(siteId, patch), [siteId])
  return [session, update] as const
}

/** Test helper: forget every sitting. */
export function resetQuestionSessions() {
  sessions.clear()
  listeners.forEach((fn) => fn())
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

/**
 * Digits 1–9 pick an option or action (UI_UX §8), Enter submits the pick. Never while typing,
 * never with a modifier, and Enter on a different focused button keeps its native meaning.
 */
export function usePickKeys({
  count,
  onPick,
  onEnter,
  enabled = true,
}: {
  count: number
  onPick: (index: number) => void
  onEnter?: (e: KeyboardEvent) => boolean
  enabled?: boolean
}) {
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return
      if (/^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1
        if (i < count) {
          e.preventDefault()
          onPick(i)
        }
      } else if (e.key === 'Enter' && onEnter?.(e)) {
        e.preventDefault()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [count, onPick, onEnter, enabled])
}
