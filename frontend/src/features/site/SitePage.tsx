import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import type { RunEvent, SiteSnapshot } from '@/api/types'
import { useRunEvents, useSnapshot, useStartRun, useUploadEvidence } from '@/api/hooks'
import { isDegraded, phaseOf, shortName, type Phase } from '@/lib/domain'
import { buildHouseModel, IsoHouse } from '@/features/house'
import { buildThread, pillState } from '@/features/assistant/templates'
import { ChatPanel } from '@/features/assistant/ChatPanel'
import { EvidenceFlow } from '@/features/evidence-flow/EvidenceFlow'
import { TeamTiles } from '@/features/evidence-flow/TeamTiles'
import { SiteHeader } from './SiteHeader'
import { PromiseEntryLink } from '@/features/promises'
import { StartStage } from './StartStage'
import { AskBubble, ChatDrawer } from './ChatDrawer'
import { SiteSkeleton, SiteError } from './SiteStates'
import { isNotFound } from '@/lib/utils'
import { EvidenceLightbox } from './EvidenceLightbox'
import { useSiteAssistant } from './useSiteAssistant'
import { Pocket } from './mobile/Pocket'
import { useIsPhone } from './useIsPhone'
import { LongWait } from './LongWait'
import { PhonePreview } from '@/features/followup/FollowupCard'
import { ChatDrawer as Sheet } from './ChatDrawer'
import { QuestionStage, ReportView, UpNext, WhyPanel } from './slots'

const SPRING = { type: 'spring', stiffness: 170, damping: 26, mass: 0.9 } as const

/** One route per site; the phase comes from the snapshot, the view from the URL (UI_UX §3–§4). */
export function SitePage() {
  const { siteId = '' } = useParams()
  const { data: snapshot, isPending, isError, error, refetch } = useSnapshot(siteId)
  if (isPending) return <SiteSkeleton />
  if (isError || !snapshot) return <SiteError notFound={isNotFound(error)} onRetry={() => void refetch()} />
  return <SiteWorkspace key={siteId} siteId={siteId} snapshot={snapshot} />
}

function SiteWorkspace({ siteId, snapshot }: { siteId: string; snapshot: SiteSnapshot }) {
  const reduce = useReducedMotion()
  const [params, setParams] = useSearchParams()
  const [seen, setSeen] = useState<RunEvent[]>([])
  const [chatOpen, setChatOpen] = useState(false)
  const upload = useUploadEvidence(siteId)
  const start = useStartRun(siteId)

  const onEvent = useCallback((e: RunEvent) => setSeen((prev) => (prev.some((p) => p.cursor === e.cursor) ? prev : [...prev, e])), [])
  useRunEvents(siteId, onEvent)

  // A run on a site with no answers yet is the show: it gets the working canvas. A follow-up run (a homeowner photo,
  // a note added after the report) updates the screen the installer is on, in place; the pill says it is live.
  // Answers publish only when a run completes, so "no answers" also holds after a reload mid-way through a first run.
  const [runShape, setRunShape] = useState<{ id: string; first: boolean } | null>(null)
  const running = snapshot.run.status === 'running'
  if (running && runShape?.id !== snapshot.run.id) setRunShape({ id: snapshot.run.id, first: snapshot.readiness.answered === 0 })
  const followUp = running && runShape?.id === snapshot.run.id && !runShape.first

  const view = params.get('view') ?? ''
  const natural = followUp ? phaseOf({ ...snapshot, run: { ...snapshot.run, status: 'completed' } }) : phaseOf(snapshot)
  const phase: Phase = view === 'report' && natural !== 'start' && natural !== 'working' ? 'report' : natural
  const whyItem = params.get('why')
  const setParam = (key: string, v: string | null) =>
    setParams((p) => {
      const next = new URLSearchParams(p)
      if (v) next.set(key, v)
      else next.delete(key)
      return next
    })
  const setView = (v: string | null) => setParam('view', v)
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [highlight, setHighlight] = useState<string[]>([])
  const [preview, setPreview] = useState<string | null>(null)

  const assistant = useSiteAssistant(siteId, snapshot, {
    onOpenEvidence: setLightbox,
    onHighlight: (id) => setHighlight([id]),
    onFocusItem: (id) => setParam('why', id),
    onPreview: setPreview,
  })

  // A question typed on the home page arrives as ?ask=… and is asked once.
  const asked = useRef(false)
  const pendingAsk = params.get('ask')
  useEffect(() => {
    if (!pendingAsk || asked.current) return
    asked.current = true
    assistant.askQuestion(pendingAsk)
    setChatOpen(true)
    setParam('ask', null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAsk])

  const messages = useMemo(() => buildThread(snapshot, seen), [snapshot, seen])
  const model = useMemo(() => buildHouseModel(snapshot.entities, snapshot.findings), [snapshot.entities, snapshot.findings])
  const dimmed = isDegraded(snapshot)

  const handlers = {
    onStart: () => start.mutate(),
    onRetry: () => start.mutate(),
    onNeed: () => setView(null),
    onReport: () => setView('report'),
    onSms: assistant.smsStarted
      ? undefined
      : () => {
          assistant.requestSms()
          if (phase !== 'working') setChatOpen(true)
        },
    onCite: setLightbox,
    busy: start.isPending,
  }
  const status = pillState(snapshot).text
  const phone = useIsPhone()
  if (phone)
    return (
      <>
        <Pocket siteId={siteId} snapshot={snapshot} messages={messages} extra={assistant.extra} onAsk={assistant.askQuestion} />
        <EvidenceLightbox snapshot={snapshot} evidenceId={lightbox} onClose={() => setLightbox(null)} />
      </>
    )

  return (
    <div className="daylight flex h-dvh min-h-[640px] flex-col overflow-hidden">
      <SiteHeader
        snapshot={snapshot}
        right={<PromiseEntryLink siteId={siteId} />}
        onRun={phase === 'start' ? undefined : () => start.mutate()}
        running={start.isPending}
      />
      <LayoutGroup>
        <main className="relative flex min-h-0 flex-1 gap-4 px-6 pb-6">
          <AnimatePresence mode="popLayout" initial={false}>
            {phase === 'start' && (
              <motion.div
                key="start"
                className="flex min-h-0 flex-1 gap-4"
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reduce ? undefined : { opacity: 0, x: -40 }}
                transition={{ duration: 0.4 }}
              >
                <StartStage
                  snapshot={snapshot}
                  uploading={upload.isPending}
                  uploadError={upload.error ? 'Some files did not upload. Try them again.' : null}
                  onFiles={(files) => upload.mutate(files)}
                  onNote={(text) => upload.mutate({ kind: 'note', text })}
                  onStart={() => start.mutate()}
                  starting={start.isPending}
                  messages={messages}
                  handlers={handlers}
                />
              </motion.div>
            )}

            {phase === 'working' && (
              <motion.div key="working" className="flex min-h-0 flex-1 gap-4" initial={false}>
                <motion.div
                  layoutId="assistant"
                  className="flex w-[400px] shrink-0 xl:w-[420px]"
                  transition={reduce ? { duration: 0 } : SPRING}
                >
                  <ChatPanel
                    className="flex-1"
                    snapshot={snapshot}
                    messages={messages}
                    handlers={handlers}
                    status={status}
                    thinking={assistant.thinking || !snapshot.run.stage}
                    extra={assistant.extra}
                    onAsk={assistant.askQuestion}
                    onFiles={(files) => upload.mutate(files)}
                  />
                </motion.div>
                <motion.section
                  aria-label="What the team is doing"
                  className="scroll-quiet flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto"
                  initial={reduce ? false : { opacity: 0, x: 60 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={reduce ? { duration: 0 } : { ...SPRING, delay: 0.08 }}
                >
                  <div className="grid h-[clamp(280px,calc(100dvh-420px),420px)] shrink-0 grid-cols-[1fr_230px] grid-rows-[minmax(0,1fr)] gap-4">
                    <div className="relative overflow-hidden rounded-tile border border-line bg-surface">
                      <IsoHouse model={model} size="hero" reveal dimmed={dimmed} highlightIds={highlight} className="absolute inset-0" />
                    </div>
                    <div className="scroll-quiet min-h-0 overflow-y-auto rounded-tile border border-line bg-surface p-4">
                      <h2 className="mb-3 text-[12px] font-semibold text-muted">The team on your visit</h2>
                      <TeamTiles snapshot={snapshot} vertical />
                    </div>
                  </div>
                  <div className="shrink-0 rounded-tile border border-line bg-surface px-5 pt-4 pb-5">
                    <h2 className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-muted">
                      From evidence to answers
                      {snapshot.run.status === 'running' && <span className="rounded-full bg-sun-soft px-2 py-px text-[10.5px] font-bold text-sun-text">live</span>}
                    </h2>
                    <EvidenceFlow snapshot={snapshot} />
                    {snapshot.run.status === 'running' && <LongWait startedAt={snapshot.run.startedAt} />}
                  </div>
                </motion.section>
              </motion.div>
            )}

            {phase === 'needs_you' && (
              <motion.div
                key="needs"
                className="flex min-h-0 flex-1 gap-4"
                initial={reduce ? false : { opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              >
                <section aria-label="What needs you" className="flex min-h-0 min-w-0 flex-1">
                  <QuestionStage siteId={siteId} snapshot={snapshot} onAllDone={() => setView('report')} />
                </section>
                <aside className="scroll-quiet flex w-[360px] shrink-0 flex-col gap-4 overflow-y-auto xl:w-[400px]">
                  <div className="relative aspect-[5/4] shrink-0 overflow-hidden rounded-tile border border-line bg-surface">
                    <IsoHouse model={model} size="card" dimmed={dimmed} highlightIds={highlight} className="absolute inset-0" />
                  </div>
                  <UpNext snapshot={snapshot} />
                </aside>
              </motion.div>
            )}

            {phase === 'report' && (
              <motion.div
                key="report"
                className="scroll-quiet min-h-0 flex-1 overflow-y-auto"
                initial={reduce ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              >
                <ReportView snapshot={snapshot} onAsk={() => setChatOpen(true)} embedded />
              </motion.div>
            )}
          </AnimatePresence>

          {phase === 'needs_you' && (
            <AskBubble
              label={`Ask about ${shortName(snapshot.site.name)}`}
              onOpen={() => setChatOpen(true)}
            />
          )}
        </main>
      </LayoutGroup>

      <ChatDrawer open={chatOpen} onClose={() => setChatOpen(false)}>
        <ChatPanel
          className="h-full"
          snapshot={snapshot}
          messages={messages}
          extra={assistant.extra}
          onAsk={assistant.askQuestion}
          onFiles={(files) => upload.mutate(files)}
          handlers={{
            ...handlers,
            onNeed: () => {
              setChatOpen(false)
              setView(null)
            },
            onReport: () => {
              setChatOpen(false)
              setView('report')
            },
          }}
          status={assistant.thinking ? 'answering' : status}
          onClose={() => setChatOpen(false)}
        />
      </ChatDrawer>

      {whyItem && <WhyPanel snapshot={snapshot} itemId={whyItem} onClose={() => setParam('why', null)} />}
      <EvidenceLightbox snapshot={snapshot} evidenceId={lightbox} onClose={() => setLightbox(null)} />
      <Sheet open={preview !== null} onClose={() => setPreview(null)} side="right" label="Preview on a phone">
        <div className="relative grid h-full place-items-center rounded-chat bg-bg p-6">
          <button type="button" onClick={() => setPreview(null)} className="absolute top-4 right-5 text-[13px] font-semibold text-muted underline underline-offset-4 hover:text-ink">Close</button>
          <div>
            <p className="mb-4 text-center text-[12px] font-semibold text-muted">How it lands on their phone</p>
            <PhonePreview text={preview ?? ''} street={shortName(snapshot.site.name)} />
          </div>
        </div>
      </Sheet>
    </div>
  )
}
