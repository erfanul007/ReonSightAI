// J3 site shell: one route, the layout follows the phase from the snapshot (phase.ts); `?view=` keeps the selection.
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { LayoutGroup, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useSnapshot, useStartRun } from '@/api/hooks'
import type { Evidence, RunStage, SiteSnapshot } from '@/api/types'
import { Button, Tile } from '@/components/ui'
import { Composer, evidenceCounts, plural, Suggestions, ThreadPanel, TopPill, useAssistantThread, X1_COPY } from '@/features/assistant'
import { bots, type Spot } from '@/features/bots'
import { flowCounts } from '@/features/evidence-flow'
import { reportModel } from '@/features/report'
import { botBuild, Enter, LiveScope, messageIn, runStarted } from '@/lib/motion'
import { cn, formatTime, isNotFound, SCOPE_LABEL } from '@/lib/utils'
import { renderCard } from './cards'
import { canStart, overlay, sitePhase, type SitePhase } from './phase'
import { CanvasSlot, LastResult } from './slots'
import { Pocket, useIsPhone } from './mobile'
import { PromiseEntryLink } from '@/features/promises'

/** What the home composer hands to a site through router state (no create-site API yet). */
export type SiteHandoff = { ask?: string; files?: File[] }


/** Which layout to show: the phase, unless `?view=` asks for the report or a question (never before a first run). */
export function layoutFor(phase: SitePhase, view: string, failed = false): SitePhase {
  if (phase === 'start') return phase
  if (view === 'report') return 'report'
  // X1: after a failed run the assistant must stay in view to explain it, so the report never hides the chat
  if (failed && phase === 'report') return 'working'
  if (view.startsWith('question:') && phase !== 'working') return 'needs-you'
  return phase
}

/** Below 768 px the site is the P2 assistant pocket (decision 8); one thread subscription either way. */
export function SitePage() {
  const { siteId = '' } = useParams()
  return useIsPhone() ? <Pocket siteId={siteId} /> : <DesktopSite siteId={siteId} />
}

function DesktopSite({ siteId }: { siteId: string }) {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const query = useSnapshot(siteId)
  const thread = useAssistantThread(siteId)
  const start = useStartRun(siteId)
  const [chatOpen, setChatOpen] = useState(false)
  // Files in flight, for "Uploading n files · m accepted"; starts with the home hand-off's files.
  const [uploading, setUploading] = useState(() => (location.state as SiteHandoff | null)?.files?.length ?? 0)

  const { send, sendFiles } = thread
  const upload = useCallback(
    (files: File[]) => sendFiles(files).finally(() => setUploading((n) => n - files.length)),
    [sendFiles],
  )
  const addFiles = (files: File[]) => {
    setUploading((n) => n + files.length)
    void upload(files)
  }

  // Consume the home composer's hand-off once, then drop it from history so a reload does not resend it.
  const handed = useRef(false)
  useEffect(() => {
    const handoff = location.state as SiteHandoff | null
    if (handed.current || !handoff) return
    handed.current = true
    navigate({ search: location.search }, { replace: true, state: null })
    if (handoff.files?.length) void upload(handoff.files) // counted in the initial `uploading`
    if (handoff.ask) void send(handoff.ask)
  }, [location.state, location.search, navigate, send, upload])

  const rawView = params.get('view') ?? ''
  // a Why trail opened from the report keeps the report layout
  const layoutView = rawView.startsWith('why:') && params.get('from') === 'report' ? 'report' : rawView
  useSiteBots(query.data, layoutView, uploading)

  if (query.isPending) return <SiteSkeleton />
  if (query.isError) {
    if (isNotFound(query.error))
      return (
        <main className="grid min-h-full place-items-center p-6">
          <div className="grid w-full max-w-[440px] gap-3 rounded-tile bg-ink p-6 text-white">
            <p className="text-[11.5px] font-bold text-coral">Not found</p>
            <h1 className="font-display text-[26px] leading-tight font-extrabold">There's nothing at this address.</h1>
            <p className="text-sm text-sage">The link may be old, or the site was removed. Your other sites are where you left them.</p>
            <Link to="/" className="mt-2 inline-flex min-h-11 justify-self-start items-center rounded-control bg-sun px-4 text-sm font-bold text-ink">
              All sites
            </Link>
          </div>
        </main>
      )
    return (
      <main className="grid min-h-full place-items-center p-6">
        <Tile role="alert" className="grid max-w-md gap-3">
          <p className="font-display text-xl">{X1_COPY.siteLoadFailed}</p>
          <p className="text-sm text-muted">{X1_COPY.siteLoadNext}</p>
          <Button variant="sun" className="justify-self-start" onClick={() => void query.refetch()}>{X1_COPY.retry}</Button>
        </Tile>
      </main>
    )
  }

  const s = query.data
  const layout = layoutFor(sitePhase(s), layoutView, overlay(s) === 'failed')
  const setView = (v: string | null) => setParams((p) => { if (v) p.set('view', v); else p.delete('view'); return p })

  const chat = (className?: string, status?: string) => (
    <motion.div layoutId="assistant" layout="position" transition={runStarted.transition} className={cn('relative z-10 min-h-0', className)}>
      <ThreadPanel
        className="h-full"
        status={status}
        messages={thread.messages}
        working={thread.working}
        renderCard={renderCard}
        onRetry={() => start.mutate()}
        onOpenReport={layout === 'report' ? undefined : () => setView('report')}
        footer={
          <div className="grid gap-2.5">
            {canStart(s) && <StartOffer snapshot={s} pending={start.isPending} failed={start.isError} onStart={() => start.mutate()} />}
            <Suggestions items={thread.suggestions} onPick={(t) => void send(t)} />
            <Composer onSend={(t) => void send(t)} onFiles={(f) => addFiles(f)} onVoice={(f) => void thread.sendVoice(f)}
              pending={thread.pending}
              placeholder={layout === 'report' ? 'Ask about this report…' : 'Drop files or ask…'} />
          </div>
        }
      />
    </motion.div>
  )

  const top = <TopBar snapshot={s} />
  const place = s.site.address.split(',')[0] || s.site.name

  let body: ReactNode
  if (layout === 'start' && !s.evidence.length && !thread.messages.length && !uploading) {
    // J3 start: the chat is the stage, a centred question over the dark drop composer.
    body = (
      <main data-layout="stage" className="grid min-h-full grid-rows-[auto_1fr] gap-4 p-4">
        <Crumb snapshot={s} />
        <div className="mx-auto grid w-full max-w-[760px] content-center pb-20 text-center">
          <h1 className="font-display text-5xl leading-[1.02] tracking-[-0.04em]">What did you see at {place}?</h1>
          <p className="mt-3 mb-[26px] text-base text-muted">Drop the photos, clips and transcript. I'll do the checklist and tell you only what needs you.</p>
          <motion.section layoutId="assistant" layout="position" transition={runStarted.transition} aria-label="Drop the visit" className="text-left">
            <Composer variant="drop" title="Drop the visit here" placeholder="Or tell me about the visit…"
              onSend={(t) => void send(t)} onFiles={(f) => addFiles(f)} pending={thread.pending} />
          </motion.section>
        </div>
      </main>
    )
  } else if (layout === 'start') {
    // S1 frame 2: the files land as cards on the left while the assistant sorts them on the right.
    body = (
      <main data-layout="stage" className="grid h-full gap-4 p-4 lg:grid-cols-[1fr_420px]">
        <div className="grid min-h-0 content-start gap-4 overflow-y-auto">
          <Crumb snapshot={s} />
          <h1 className="mt-4 font-display text-[40px] leading-none tracking-[-0.03em]">
            {uploading ? 'Reading the visit…' : `Anything else from ${place}?`}
          </h1>
          <UploadBar accepted={s.evidence.length} uploading={uploading} disabled={thread.pending} onFiles={(f) => addFiles(f)} />
          <FileCards evidence={s.evidence} />
        </div>
        {chat('h-[70vh] lg:h-full', uploading ? 'sorting files' : canStart(s) ? 'ready when you are' : undefined)}
      </main>
    )
  } else if (layout === 'report') {
    body = (
      <main data-layout="report" className="grid min-h-full content-start gap-4 p-4">
        {top}
        <Canvas snapshot={s} siteId={siteId} phase="report" onOpenChat={() => setChatOpen(true)} />
        {chatOpen ? (
          <Enter preset={messageIn} live className="fixed right-7 bottom-7 z-10 h-[70vh] w-[420px] max-w-[calc(100vw-32px)]">
            <button type="button" aria-label="Close the assistant" onClick={() => setChatOpen(false)}
              className="absolute top-3 right-3 z-10 grid size-11 place-items-center rounded-control text-sage hover:text-white">
              <X aria-hidden className="size-5" />
            </button>
            {chat('h-full')}
          </Enter>
        ) : (
          <motion.button initial={{ opacity: 0, scale: 0.9, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={messageIn.transition} type="button" onClick={() => setChatOpen(true)}
            className="fixed right-7 bottom-7 z-10 flex min-h-11 items-center gap-2.5 rounded-[20px] bg-ink py-3 pr-4 pl-3 text-sm text-on-ink shadow-[0_18px_40px_-12px_rgb(0_0_0/45%)]">
            <span aria-hidden data-bot-home className="grid size-[30px] place-items-center rounded-[10px] bg-sun text-ink">☀</span>
            Ask about this report
          </motion.button>
        )}
      </main>
    )
  } else {
    body = (
      <main data-layout="split" className="grid h-full gap-4 p-4 lg:grid-cols-[420px_1fr]">
        <div className={cn('min-h-0', chatOpen ? 'max-lg:fixed max-lg:inset-x-4 max-lg:bottom-4 max-lg:z-40 max-lg:h-[70vh]' : 'max-lg:hidden')}>
          <button type="button" aria-label="Close the assistant" onClick={() => setChatOpen(false)}
            className="absolute top-3 right-3 z-10 grid size-11 place-items-center rounded-control text-sage hover:text-white lg:hidden">
            <X aria-hidden className="size-5" />
          </button>
          {chat('h-full', s.run.status === 'running' ? 'working for you' : undefined)}
        </div>
        {!chatOpen && (
          <button type="button" onClick={() => setChatOpen(true)}
            className="fixed right-7 bottom-7 z-10 flex min-h-11 items-center gap-2.5 rounded-[20px] bg-ink py-3 pr-4 pl-3 text-sm text-on-ink shadow-[0_18px_40px_-12px_rgb(0_0_0/45%)] lg:hidden">
            <span aria-hidden data-bot-home className="grid size-[30px] place-items-center rounded-[10px] bg-sun text-ink">☀</span>
            Assistant
          </button>
        )}
        <Enter preset={runStarted.canvas} className="grid min-h-0 content-start gap-3.5 overflow-y-auto">
          {top}
          <Canvas snapshot={s} siteId={siteId} phase={layout} />
        </Enter>
      </main>
    )
  }

  return (
    <LiveScope>
      <LayoutGroup>{body}</LayoutGroup>
    </LiveScope>
  )
}

const CANVAS = '[data-bot-target="canvas"]'
const NODE = (id: string) => `[data-testid="evidence-flow"] g[data-node="${id}"]`

/**
 * D44: where the crew is and what each one says, decided from the snapshot alone, so a bot is only ever on work the
 * page is really showing and its line carries the real numbers. Returns the steady crew and the one-beat crew that
 * builds a new layout.
 */
export function crewFor(s: SiteSnapshot, layout: SitePhase, uploading: number): { steady: Spot[]; rebuild: Spot[] } {
  const c = flowCounts(s)
  const { run } = s
  const m = reportModel(s)
  const rig = (say: string): Spot => ({ name: 'Rig', sel: CANVAS, at: 'top', say }) // top centre: clear of the title and the status pill
  let steady: Spot[] = []
  if (run.status === 'failed') steady = []
  else if (uploading && layout === 'start') {
    const last = s.evidence.at(-1)
    steady = [last
      ? { name: 'Sort', sel: 'ul[aria-label="Accepted files"] > li:last-child', at: 'top', say: `Filed ${last.id} · ${uploading} to go` }
      : { name: 'Sort', sel: 'section[aria-label="Drop the visit"]', at: 'top-right', say: `Catching ${plural(uploading, 'file')}` }]
  } else if (run.status === 'running' && layout === 'working') {
    const seen = c.sources.photos + c.sources.videos
    const heard = c.sources.statements + c.sources.notes
    const first = (['photos', 'videos', 'statements', 'notes'] as const).find((g) => c.sources[g])
    const by: Record<RunStage, Spot[]> = {
      planning: first ? [{ name: 'Scout', sel: NODE(first), at: 'top', say: run.totalSources ? `Sizing up ${plural(run.totalSources, 'source')}` : 'Sizing up the visit' }] : [],
      extracting: [
        ...(seen ? [{ name: 'Lens', sel: NODE(c.sources.photos ? 'photos' : 'videos'), at: 'top', say: `Looking: ${run.processedSources} of ${run.totalSources} read` } satisfies Spot] : []),
        ...(heard ? [{ name: 'Echo', sel: NODE(c.sources.statements ? 'statements' : 'notes'), at: 'top', say: 'Listening to what was said' } satisfies Spot] : []),
      ],
      linking: [{ name: 'Link', sel: NODE('components'), at: 'top', say: c.facts ? `${plural(c.facts, 'fact')} → ${plural(c.components, 'component')}` : 'Grouping what was noticed' }],
      analysing: [{ name: 'Tick', sel: NODE('answers'), at: 'top', say: `${c.answered} answered · ${c.open} to go` }],
      verifying: [{ name: 'Doubt', sel: NODE('checks'), at: 'top', say: c.flagged ? `${c.flagged} flagged · ${c.blockers} blocking` : 'Checking every answer against its photo' }],
      publishing: [{ name: 'Tick', sel: NODE('answers'), at: 'top', say: `Publishing ${plural(c.answered, 'answer')}` }],
    }
    steady = by[run.stage ?? 'planning']
  }
  const rebuild: Spot[] =
    layout === 'working' ? [rig('Opening the workspace')]
      : layout === 'needs-you' ? [{ name: 'Doubt', sel: 'section[aria-label="Questions"]', at: 'top-left', say: 'This one needs you', build: true }]
        : layout === 'report' ? [
            // the report's own numbers (reportModel), so a line never disagrees with the tile it stands on
            ...(m.provenance.facts ? [{ name: 'Link', sel: 'section[aria-label="The house"]', at: 'top', say: `${plural(m.provenance.facts, 'fact')} into one house`, build: true } satisfies Spot] : []),
            { name: 'Tick', sel: 'ul[aria-label="Checklist by block"]', at: 'top', say: `${c.answered} of ${c.answered + c.open} answered`, build: true },
            { name: 'Doubt', sel: 'ol[aria-label="Needs attention"]', at: 'top-right', say: m.verdict.left ? `${plural(m.verdict.left, 'item')} block planning` : 'Nothing blocks planning', build: true },
          ]
          : []
  return { steady, rebuild }
}

/**
 * D41: sends the assistant's bots where the page is really changing. A layout change gets a rebuild crew for one
 * beat; uploads and a running analysis keep bots on the work until it ends. A first render never plays a rebuild.
 */
function useSiteBots(s: SiteSnapshot | undefined, view: string, uploading: number) {
  const layout = s ? layoutFor(sitePhase(s), view, overlay(s) === 'failed') : null
  const crew = s && layout ? crewFor(s, layout, uploading) : null
  const key = JSON.stringify(crew) // a new line or place, not a new render, is what moves a bot
  const prev = useRef(layout)
  useEffect(() => {
    const was = prev.current
    prev.current = layout
    const crew = JSON.parse(key) as ReturnType<typeof crewFor> | null
    const steady = () => (crew?.steady.length ? bots.work(crew.steady) : bots.home())
    if (!was || !layout || was === layout || !crew?.rebuild.length) return steady()
    bots.work(crew.rebuild)
    const t = setTimeout(steady, 1500)
    return () => clearTimeout(t)
  }, [layout, key])
  useEffect(() => () => bots.home(), [])
}

/** J3/E2 `.top`: the site as a 28 px title, where and what below it, the phase pill on the right. */
function TopBar({ snapshot }: { snapshot: SiteSnapshot }) {
  const { address, name, scope, visitLabel } = snapshot.site
  const [street, ...rest] = address.split(',').map((p) => p.trim())
  const sub = [rest.join(', '), scope.map((k) => SCOPE_LABEL[k]).join(', '), visitLabel].filter(Boolean).join(' · ')
  return (
    <header className="flex min-h-16 flex-wrap items-center gap-3.5">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] leading-none tracking-[-0.03em]">{street || name}</h1>
        <p className="mt-[3px] text-[13px] text-muted">{sub}</p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <PromiseEntryLink siteId={snapshot.site.id} />
        <TopPill snapshot={snapshot} />
      </div>
    </header>
  )
}

/** Start phase: no title bar on the board, only the way back and the phase pill. */
function Crumb({ snapshot }: { snapshot: SiteSnapshot }) {
  return (
    <header className="flex flex-wrap items-center gap-2.5">
      <Link to="/" className="rounded-control text-[13px] font-semibold text-muted hover:text-ink">Sites</Link>
      <span aria-hidden className="text-stone">/</span>
      <span className="text-[13px] font-semibold">{snapshot.site.name}</span>
      <div className="ml-auto flex items-center gap-2">
        <PromiseEntryLink siteId={snapshot.site.id} />
        <TopPill snapshot={snapshot} />
      </div>
    </header>
  )
}

function Canvas({ snapshot, siteId, phase, onOpenChat }: { snapshot: SiteSnapshot; siteId: string; phase: Exclude<SitePhase, 'start'>; onOpenChat?: () => void }) {
  return (
    <LastResult snapshot={snapshot}>
      <Enter key={phase} preset={botBuild} data-bot-target="canvas" className="origin-top-left">
        <CanvasSlot phase={phase} snapshot={snapshot} siteId={siteId} onOpenChat={onOpenChat} />
      </Enter>
    </LastResult>
  )
}

function StartOffer({ snapshot, pending, failed, onStart }: { snapshot: SiteSnapshot; pending: boolean; failed: boolean; onStart: () => void }) {
  const text = snapshot.run.status === 'stale'
    ? 'There is new evidence I have not looked at yet.'
    : `I have ${evidenceCounts(snapshot.evidence)}. Start when you've added everything.`
  return (
    <div className="grid gap-2 rounded-card bg-bg p-3.5 text-ink">
      <p>{text}</p>
      {failed && <p role="alert" className="text-xs font-semibold text-coral-text">{X1_COPY.startFailed}</p>}
      <Button variant="sun" className="justify-self-start" disabled={pending} onClick={onStart}>Start</Button>
    </div>
  )
}

/** S1 frame 2's slim live composer: one dashed line with the real counts; the ring turns while files upload (M3). */
function UploadBar({ accepted, uploading, disabled, onFiles }: { accepted: number; uploading: number; disabled: boolean; onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  function drop(e: DragEvent) {
    e.preventDefault()
    setOver(false)
    const files = [...e.dataTransfer.files]
    if (!disabled && files.length) onFiles(files)
  }
  const label = uploading ? `Uploading ${plural(uploading, 'file')} · ${accepted} accepted` : accepted ? `${plural(accepted, 'file')} accepted · drop more here` : 'Drop more files here'
  return (
    <section
      aria-label="Drop the visit"
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      data-dragging={over || undefined}
      className={cn('rounded-[28px] bg-line p-0.5', (over || uploading > 0) && 'composer-live')}
    >
      <div className="rounded-[26px] bg-ink p-[18px]">
        <button type="button" disabled={disabled} onClick={() => input.current?.click()}
          className={cn('tabular w-full rounded-card border-[2.5px] border-dashed border-ink-line p-3.5 text-[15px] font-bold text-on-ink transition enabled:hover:border-sage disabled:cursor-progress', over && 'border-sun')}>
          {label}
        </button>
        <input ref={input} type="file" multiple hidden data-testid="dropzone-files"
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f) }} />
      </div>
    </section>
  )
}

const STATE: Record<Evidence['processing'], string> = { uploaded: 'accepted', processing: 'reading', processed: 'read', failed: "couldn't read" }
const GLYPH: Partial<Record<Evidence['kind'], string>> = { transcript: '“', note: '✎', voice_note: '●', human: '✎' }

/** `.fc`: one card per accepted file, the photo itself as the thumbnail. */
function FileCards({ evidence }: { evidence: Evidence[] }) {
  if (!evidence.length) return null
  return (
    <ul aria-label="Accepted files" className="grid grid-cols-3 items-start gap-2.5 md:grid-cols-6">
      {evidence.map((e) => {
        const src = e.kind === 'photo' ? (e.thumbUrl ?? e.url) : undefined
        return (
          <Enter as="li" preset={messageIn} key={e.id} className="overflow-hidden rounded-control border border-line bg-surface text-[11.5px]">
            {src ? <img src={src} alt="" className="block h-[72px] w-full object-cover" />
              : <span aria-hidden className={cn('grid h-[72px] place-items-center font-display text-[26px]', e.kind === 'video' ? 'bg-ink text-sun' : 'bg-sand')}>{e.kind === 'video' ? '▶' : (GLYPH[e.kind] ?? '·')}</span>}
            <span className="block px-2 py-1.5 text-muted">
              <b className="block truncate text-xs text-ink" title={e.label}>{e.id}</b>
              {e.durationSeconds !== undefined && `${formatTime(e.durationSeconds)} · `}{STATE[e.processing]}
            </span>
            <span aria-hidden className="block h-1 bg-sand"><i className={cn('block h-full', e.processing === 'failed' ? 'bg-coral' : 'bg-leaf')} /></span>
          </Enter>
        )
      })}
    </ul>
  )
}

function SiteSkeleton() {
  return (
    <main aria-busy="true" className="grid h-full gap-4 p-4 lg:grid-cols-[420px_1fr]">
      <span className="sr-only">Loading the site…</span>
      <div className="motion-safe:animate-pulse rounded-panel bg-sand" />
      <div className="grid content-start gap-4">
        <div className="h-9 w-64 motion-safe:animate-pulse rounded-full bg-sand" />
        <div className="h-80 motion-safe:animate-pulse rounded-tile bg-sand" />
      </div>
    </main>
  )
}
