// Chat cards for ThreadPanel: each card kind renders its feature's component.
// Returning undefined hands the card to ThreadPanel's own default (retry, summary on reload, uploads).
import type { ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { useCreateClarification, useDraftFollowup, useReviewAnswer, useSnapshot } from '@/api/hooks'
import type { CopilotAction, CopilotReply } from '@/api/types'
import { Button } from '@/components/ui'
import { X1_COPY, type MessageCard, type ThreadMessage } from '@/features/assistant'
import { CopilotBrief, CopilotBriefSkeleton, useCompletionSummary } from '@/features/copilot'
import { SmsDraftCard } from '@/features/followup'
import { useOpenEvidence } from './slots'

function useView() {
  const [params, setParams] = useSearchParams()
  const set = (key: string, value: string) => setParams((p) => { p.set(key, value); return p })
  return { params, set }
}

function OpenView({ view }: { view: string }) {
  const { params, set } = useView()
  return (
    <Button variant="secondary" className="justify-self-start" aria-pressed={params.get('view') === view}
      onClick={() => set('view', view)}>
      Open
    </Button>
  )
}

/** Typed copilot actions (D28): navigation sets the URL, proposals go through the normal revision-checked commands. */
function useCopilotActions(siteId: string) {
  const { set } = useView()
  const review = useReviewAnswer(siteId)
  const clarify = useCreateClarification(siteId)
  const followup = useDraftFollowup(siteId)
  const openEvidence = useOpenEvidence()
  const onAction = (a: CopilotAction) => {
    switch (a.type) {
      case 'focus_item': return set('view', `why:${a.itemId}`)
      case 'open_evidence': return openEvidence(a.evidence)
      case 'highlight_entity': return set('highlight', a.entityId)
      case 'propose_correction': return review.mutate({ itemId: a.itemId, cmd: { action: 'correct', value: a.value } })
      case 'propose_clarification':
        return clarify.mutate(a.draft, {
          onSuccess: (c) => { if (a.draft.respondent === 'homeowner') followup.mutate({ clarificationIds: [c.id] }) },
        })
      case 'lookup_references': return // the brief fetches references itself
    }
  }
  return { onAction, openEvidence, failed: review.isError || clarify.isError }
}

function Brief({ reply }: { reply: CopilotReply }) {
  const { siteId = '' } = useParams()
  const snapshot = useSnapshot(siteId).data
  const { onAction, openEvidence, failed } = useCopilotActions(siteId)
  if (!snapshot) return null
  return (
    <>
      <CopilotBrief siteId={siteId} reply={reply} snapshot={snapshot} onAction={onAction} onOpenEvidence={openEvidence} />
      {failed && <p role="alert" className="text-xs text-coral-soft">{X1_COPY.actionFailed}</p>}
    </>
  )
}

/** Decision 3: one copilot summary per revision, only when `analysis.completed` arrived live (restored = template only). */
function LiveSummary({ revision }: { revision: number }) {
  const { siteId = '' } = useParams()
  const { set } = useView()
  const summary = useCompletionSummary(siteId, revision, true)
  return (
    <div className="grid gap-2">
      {summary.isPending ? <CopilotBriefSkeleton topic={summary.topic} /> : summary.data ? <Brief reply={summary.data} />
        : summary.isError && (
          <p role="status" className="flex flex-wrap items-center gap-2 text-xs text-sage">
            {X1_COPY.copilotFailed}
            <Button variant="secondary" onClick={() => void summary.refetch()}>{X1_COPY.retry}</Button>
          </p>
        )}
      <Button variant="sun" className="justify-self-start" onClick={() => set('view', 'report')}>Open the report</Button>
    </div>
  )
}

function Sms({ followupId }: { followupId: string }) {
  const { siteId = '' } = useParams()
  const snapshot = useSnapshot(siteId).data
  return <SmsDraftCard siteId={siteId} followupId={followupId} snapshot={snapshot} />
}

export function renderCard(card: MessageCard, message: ThreadMessage): ReactNode {
  switch (card.kind) {
    case 'question':
      return <OpenView view={`question:${card.clarificationId}`} />
    case 'blocker':
      return <OpenView view={`question:${card.findingId}`} />
    case 'copilot':
      return <Brief reply={card.reply} />
    case 'sms':
      return <Sms followupId={card.followupId} />
    case 'summary':
      return message.live ? <LiveSummary revision={card.revision} /> : undefined
    default:
      return undefined
  }
}
