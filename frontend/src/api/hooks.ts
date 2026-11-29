import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '.'
import type { FindingCommand, ReviewCommand, RunEvent, SiteSnapshot } from './types'

export const keys = {
  sites: ['sites'] as const,
  snapshot: (siteId: string) => ['snapshot', siteId] as const,
}

export const useSites = () => useQuery({ queryKey: keys.sites, queryFn: api.listSites })

export const useSnapshot = (siteId: string) =>
  useQuery({ queryKey: keys.snapshot(siteId), queryFn: () => api.getSnapshot(siteId) })

/** Events are notifications; the snapshot is the truth, so every event refetches it. */
export function useRunEvents(siteId: string, onEvent?: (e: RunEvent) => void) {
  const qc = useQueryClient()
  useEffect(
    () =>
      api.subscribe(siteId, 0, (e) => {
        onEvent?.(e)
        qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
      }),
    [siteId, qc, onEvent],
  )
}

function useSnapshotMutation<V>(siteId: string, fn: (v: V, revision: number) => Promise<SiteSnapshot>) {
  const qc = useQueryClient()
  const queryKey = keys.snapshot(siteId)
  return useMutation({
    mutationFn: (v: V) => fn(v, qc.getQueryData<SiteSnapshot>(queryKey)?.revision ?? 0),
    onSuccess: (snapshot) => {
      qc.setQueryData<SiteSnapshot>(queryKey, (cached) =>
        !cached || snapshot.revision >= cached.revision ? snapshot : cached,
      )
      void qc.invalidateQueries({ queryKey: keys.sites })
    },
    onSettled: () => qc.invalidateQueries({ queryKey }),
  })
}

export const useReviewAnswer = (siteId: string) =>
  useSnapshotMutation(siteId, (v: { itemId: string; cmd: ReviewCommand; expectedRevision?: number }, rev) =>
    api.reviewAnswer(siteId, v.itemId, v.cmd, v.expectedRevision ?? rev),
  )

export const useFindingAction = (siteId: string) =>
  useSnapshotMutation(siteId, (v: { findingId: string; cmd: FindingCommand }, rev) =>
    api.actOnFinding(siteId, v.findingId, v.cmd, rev),
  )

function useVisitMutation<V, Result>(siteId: string, fn: (value: V) => Promise<Result>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
      void qc.invalidateQueries({ queryKey: keys.sites })
    },
  })
}

export const useStartRun = (siteId: string) =>
  useVisitMutation(siteId, () => api.startRun(siteId))

export const useUploadEvidence = (siteId: string) =>
  useVisitMutation(siteId, (input: Parameters<typeof api.uploadEvidence>[1]) => api.uploadEvidence(siteId, input))

export const useAnswerClarification = (siteId: string) =>
  useSnapshotMutation(siteId, (input: { clarificationId: string; answer: Parameters<typeof api.answerClarification>[2] }) =>
    api.answerClarification(siteId, input.clarificationId, input.answer),
  )

export const useCreateInvitation = (siteId: string) =>
  useMutation({ mutationFn: () => api.createInvitation(siteId) })

const invitationKey = (token: string) => ['invitation', token] as const

export const useInvitation = (token: string) =>
  useQuery({ queryKey: invitationKey(token), queryFn: () => api.getInvitation(token), enabled: Boolean(token) })

export function useSubmitInvitation(token: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { clarificationId: string; answer: Parameters<typeof api.submitInvitation>[2] }) =>
      api.submitInvitation(token, input.clarificationId, input.answer),
    onSuccess: () => qc.invalidateQueries({ queryKey: invitationKey(token) }),
  })
}

export const useExport = (siteId: string) =>
  useMutation({ mutationFn: () => api.exportHandover(siteId) })

// ---------- copilot (D28) and follow-ups (D30)

export const useAskCopilot = (siteId: string) =>
  useMutation({ mutationFn: (question: string) => api.askCopilot(siteId, question) })

const followupsKey = (siteId: string) => ['followups', siteId] as const

export const useFollowups = (siteId: string) =>
  useQuery({ queryKey: followupsKey(siteId), queryFn: () => api.listFollowups(siteId) })

export function useDraftFollowup(siteId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (clarificationIds?: string[]) => api.draftFollowup(siteId, clarificationIds),
    onSuccess: () => qc.invalidateQueries({ queryKey: followupsKey(siteId) }),
  })
}

export function useSendFollowup(siteId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { id: string; text: string; phone: string }) => api.sendFollowup(siteId, v.id, v.text, v.phone),
    onSuccess: () => qc.invalidateQueries({ queryKey: followupsKey(siteId) }),
  })
}
