import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '.'
import type { ClarificationInput, FindingCommand, ReviewCommand, RunEvent, SiteSnapshot } from './types'

export const keys = {
  sites: ['sites'] as const,
  snapshot: (siteId: string) => ['snapshot', siteId] as const,
  followups: (siteId: string) => ['followups', siteId] as const,
  house: (siteId: string) => ['house', siteId] as const,
}

export const useSites = () => useQuery({ queryKey: keys.sites, queryFn: api.listSites })

export const useSnapshot = (siteId: string) =>
  useQuery({ queryKey: keys.snapshot(siteId), queryFn: () => api.getSnapshot(siteId) })

/** Events are notifications; the snapshot is the truth, so every event refetches it. */
export function useRunEvents(siteId: string, onEvent?: (e: RunEvent) => void) {
  const qc = useQueryClient()
  useEffect(() => {
    // Subscribing replays the site's whole event history; one refetch per burst, not one per event.
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = api.subscribe(siteId, 0, (e) => {
      onEvent?.(e)
      clearTimeout(timer)
      timer = setTimeout(() => void qc.invalidateQueries({ queryKey: keys.snapshot(siteId) }), 150)
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [siteId, qc, onEvent])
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

export const useAskCopilot = (siteId: string) =>
  useMutation({
    mutationFn: (input: { question: string; onThinking?: (topic: string) => void }) =>
      api.askCopilot(siteId, input.question, input.onThinking),
  })

export const useTranscribeQuestion = (siteId: string) =>
  useMutation({ mutationFn: (audio: File) => api.transcribeQuestion(siteId, audio) })

export function useCreateClarification(siteId: string) {
  const qc = useQueryClient()
  const queryKey = keys.snapshot(siteId)
  return useMutation({
    mutationFn: (input: ClarificationInput) =>
      api.createClarification(siteId, input, qc.getQueryData<SiteSnapshot>(queryKey)?.revision ?? 0),
    onSettled: () => qc.invalidateQueries({ queryKey }),
  })
}

export const useFollowups = (siteId: string) =>
  useQuery({ queryKey: keys.followups(siteId), queryFn: () => api.listFollowups(siteId) })

export function useDraftFollowup(siteId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof api.draftFollowup>[1]) => api.draftFollowup(siteId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.followups(siteId) }),
  })
}

export function useSendFollowup(siteId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (v: { followupId: string } & Parameters<typeof api.sendFollowup>[2]) =>
      api.sendFollowup(siteId, v.followupId, { text: v.text, phone: v.phone }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.followups(siteId) })
      void qc.invalidateQueries({ queryKey: keys.snapshot(siteId) })
    },
  })
}

export const useLookupReferences = (siteId: string) =>
  useMutation({ mutationFn: (entityId: string) => api.lookupReferences(siteId, entityId) })

export const useHouse = (siteId: string) =>
  useQuery({ queryKey: keys.house(siteId), queryFn: () => api.getHouse(siteId) })

export function useCreateSite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { name: string; address: string }) => api.createSite(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.sites }),
  })
}
