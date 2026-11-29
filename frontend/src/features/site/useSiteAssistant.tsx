import { useCallback, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import type { CopilotReply, SiteSnapshot } from '@/api/types'
import { useAskCopilot, useDraftFollowup, useFollowups, useSendFollowup } from '@/api/hooks'
import { CopilotBrief, type BriefHandlers } from '@/features/copilot/CopilotBrief'
import { FollowupCard } from '@/features/followup/FollowupCard'
import { Thinking } from '@/features/assistant/ChatPanel'
import { openHomeownerRequests } from '@/lib/domain'

type Turn = { id: number; question: string; reply?: CopilotReply; error?: string }

/**
 * The parts of the thread that come from Clara this session: free questions to the copilot (C3) and the
 * SMS draft (F1). Template messages stay derived from the snapshot (templates.ts).
 */
export function useSiteAssistant(siteId: string, snapshot: SiteSnapshot, brief: BriefHandlers & { onPreview: (text: string) => void }) {
  const reduce = useReducedMotion()
  const [turns, setTurns] = useState<Turn[]>([])
  const ask = useAskCopilot(siteId)
  const followups = useFollowups(siteId)
  const draft = useDraftFollowup(siteId)
  const send = useSendFollowup(siteId)
  const [smsRequested, setSmsRequested] = useState(false)

  const askQuestion = useCallback(
    (question: string) => {
      const id = Date.now()
      setTurns((t) => [...t, { id, question }])
      ask.mutate(question, {
        onSuccess: (reply) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, reply } : x))),
        onError: () =>
          setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: "I couldn't answer just now. The evidence is fine; try asking again." } : x))),
      })
    },
    [ask],
  )

  const requestSms = useCallback(() => {
    setSmsRequested(true)
    const hasDraft = followups.data?.some((f) => f.state !== 'sent')
    if (!hasDraft && openHomeownerRequests(snapshot).length > 0 && !draft.isPending) draft.mutate(undefined)
  }, [followups.data, snapshot, draft])

  const current = followups.data?.filter((f) => f.state !== 'draft' || smsRequested).at(-1)
  const sendError = send.error instanceof Error ? send.error.message.replace(/^\d{3}\s/, '') : null

  const rise = (key: string | number, node: ReactNode) => (
    <motion.div key={key} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}>
      {node}
    </motion.div>
  )

  const extra = (
    <>
      {turns.map((t) => (
        <div key={t.id} className="flex flex-col gap-3">
          <div className="max-w-[85%] self-end rounded-[16px_16px_4px_16px] bg-ink-2 px-3.5 py-2.5 text-[14px] text-white">{t.question}</div>
          {t.reply ? rise(`r${t.id}`, <CopilotBrief snapshot={snapshot} reply={t.reply} handlers={brief} />) : null}
          {t.error && <p className="text-[13.5px] text-coral" role="alert">{t.error}</p>}
          {!t.reply && !t.error && <Thinking />}
        </div>
      ))}
      {smsRequested && draft.isPending && <Thinking label="Drafting the text" />}
      {smsRequested && draft.isError && (
        <p className="text-[13.5px] text-coral" role="alert">There is nothing open to ask the homeowner right now.</p>
      )}
      {current &&
        rise(
          current.id,
          <div className="flex flex-col gap-2">
            {current.state === 'draft' && (
              <p className="text-[14px] text-chat-text">Here's the text. Nothing goes out until you approve it.</p>
            )}
            <FollowupCard
              key={current.id + current.state}
              followup={current}
              sending={send.isPending}
              sendError={sendError}
              onSend={(text, phone) => send.mutate({ id: current.id, text, phone })}
              onPreview={brief.onPreview}
            />
          </div>,
        )}
    </>
  )

  return { extra, askQuestion, requestSms, thinking: ask.isPending, smsStarted: smsRequested || (followups.data?.some((f) => f.state !== 'draft') ?? false) }
}
