import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/api'

/** The one fixed question behind the C3 completion summary (spec decision 3). */
export const SUMMARY_QUESTION =
  'Summarise this visit: what blocks planning, what is still open and who acts on it, and what is not known. Cite the evidence.'

/**
 * One copilot-written summary per revision, cached for the whole session (decision 3).
 * Pass `enabled` true only when `analysis.completed` arrived live this session; restored messages pass false, so a
 * reload shows the template summary and never makes a new paid call. `topic` is what it is thinking about meanwhile.
 */
export function useCompletionSummary(siteId: string, revision: number, enabled: boolean) {
  const [topic, setTopic] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['copilot-summary', siteId, revision],
    queryFn: () => api.askCopilot(siteId, SUMMARY_QUESTION, setTopic),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false, // each attempt is a paid call
    enabled,
  })
  return { ...query, topic }
}
