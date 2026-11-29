import type { Api, RunEvent, RunEventKind, RunStage } from '../types'
import { apiUrl, sitePath } from './client'
import type * as Wire from './schema'

const KINDS: RunEventKind[] = [
  'analysis.started', 'stage.started', 'evidence.processed', 'finding.proposed', 'finding.reviewed',
  'answer.published', 'clarification.required', 'analysis.completed', 'analysis.failed',
]
const STAGES: readonly string[] = ['planning', 'extracting', 'linking', 'analysing', 'verifying', 'publishing']

export function mapRunEvent(row: Wire.RunEvent, resolveEvidence: (id: string) => string): RunEvent {
  const { evidence_id, source_id, finding_id, clarification_id, item_id, item_ids, stage, message, error } = row.payload
  return {
    cursor: row.cursor, siteId: row.site_id, runId: row.run_id ?? '', revision: row.revision,
    kind: row.kind, at: row.created_at,
    payload: {
      evidenceId: typeof source_id === 'string' && source_id ? source_id
        : typeof evidence_id === 'string' ? resolveEvidence(evidence_id) : undefined,
      findingId: typeof finding_id === 'string' ? finding_id : undefined,
      clarificationId: typeof clarification_id === 'string' ? clarification_id : undefined,
      // the backend sends one `item_id` per answer.published; `item_ids` kept for batched events
      itemIds: Array.isArray(item_ids) ? item_ids.filter((id): id is string => typeof id === 'string')
        : typeof item_id === 'string' ? [item_id] : undefined,
      stage: typeof stage === 'string' && STAGES.includes(stage) ? stage as RunStage : undefined,
      message: typeof message === 'string' ? message : typeof error === 'string' ? error : undefined,
    },
  }
}

export function subscribeToEvents(evidenceId: (siteId: string, id: string) => string): Api['subscribe'] {
  return (siteId, afterCursor, onEvent) => {
    let cursor = afterCursor
    let delay = 500
    let stopped = false
    let source: EventSource | undefined
    let retry: ReturnType<typeof setTimeout> | undefined

    function connect() {
      const connection = new EventSource(apiUrl(sitePath(siteId) + '/events?after=' + cursor), { withCredentials: true })
      source = connection
      for (const kind of KINDS) {
        connection.addEventListener(kind, (event: MessageEvent<string>) => {
          if (stopped || source !== connection) return
          let row: Wire.RunEvent
          try {
            row = JSON.parse(event.data) as Wire.RunEvent
          } catch {
            return
          }
          if (row?.kind !== kind || row.site_id !== siteId || !Number.isSafeInteger(row.cursor) || row.cursor <= cursor ||
              !row.payload || typeof row.payload !== 'object') return
          cursor = row.cursor
          delay = 500
          onEvent(mapRunEvent(row, (id) => evidenceId(siteId, id)))
        })
      }
      connection.onerror = () => {
        if (stopped || source !== connection) return
        connection.close()
        source = undefined
        retry = setTimeout(connect, delay)
        delay = Math.min(delay * 2, 15_000)
      }
    }

    connect()
    return () => {
      stopped = true
      if (retry !== undefined) clearTimeout(retry)
      source?.close()
    }
  }
}

/** The stored event history in one request (`follow=false` ends the stream after the replay). */
export async function fetchEvents(siteId: string, evidenceId: (siteId: string, id: string) => string): Promise<RunEvent[]> {
  const response = await fetch(apiUrl(sitePath(siteId) + '/events?follow=false'), { credentials: 'include' })
  if (!response.ok) throw new Error(`${response.status} events`)
  const rows = (await response.text()).split('\n').filter((l) => l.startsWith('data: ')).flatMap((l) => {
    try { return [JSON.parse(l.slice(6)) as Wire.RunEvent] } catch { return [] }
  })
  return rows.filter((r) => r && typeof r.payload === 'object' && r.payload).map((r) => mapRunEvent(r, (id) => evidenceId(siteId, id)))
}
