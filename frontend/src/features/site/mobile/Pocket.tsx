// P2 assistant pocket (Decision 8): the whole site on a phone. Same data as the desktop shell, one column.
import { Link } from 'react-router'
import { useSnapshot, useStartRun } from '@/api/hooks'
import type { SiteSnapshot } from '@/api/types'
import { CircleDashed, CircleHelp, OctagonAlert } from 'lucide-react'
import { Button, Eyebrow, LogoMark } from '@/components/ui'
import { Composer, evidenceCounts, Suggestions, ThreadPanel, TopPill, useAssistantThread, X1_COPY } from '@/features/assistant'
import { renderCard } from '../cards'
import { canStart } from '../phase'
import { LastResult } from '../slots'
import { LiveScope } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { VoiceNote } from './VoiceNote'

type Need = { id: string; title: string; sub?: string; kind: 'blocker' | 'question' | 'missing' }

/** What still needs the professional: open blockers, open professional questions, missing required items. */
function stillNeeded(s: SiteSnapshot): Need[] {
  const titles = new Map(
    s.checklist.blocks.flatMap((b) => b.segments.flatMap((g) => g.items.map((i) => [i.id, (i as { title?: string }).title] as const))),
  )
  return [
    ...s.findings.filter((f) => s.readiness.blockers.includes(f.id))
      .map((f) => ({ id: f.id, title: f.title, sub: f.state === 'accepted' ? 'Booked, still blocks' : f.nextStep, kind: 'blocker' as const })),
    ...s.clarifications.filter((c) => c.respondent === 'professional' && c.state === 'open').map((c) => ({ id: c.id, title: c.question, kind: 'question' as const })),
    ...s.readiness.missingRequired.map((id) => ({ id, title: titles.get(id) ?? id, sub: 'Required answer missing', kind: 'missing' as const })),
  ]
}

const ICON = { blocker: OctagonAlert, question: CircleHelp, missing: CircleDashed }
const ICON_TONE = { blocker: 'bg-coral-soft text-coral-text', question: 'bg-sky-soft text-sky', missing: 'bg-sand text-muted' }

/** Board P2 `.brief`: white card, caps eyebrow with the count, one 40 px icon row per need. */
function StillNeeded({ snapshot }: { snapshot: SiteSnapshot }) {
  const needs = stillNeeded(snapshot)
  return (
    <section aria-label="Still needed" className="grid gap-2 rounded-card border border-line bg-surface p-3 text-[13.5px]">
      <Eyebrow as="h2">Still needed{needs.length > 0 && <span className="tabular"> · {needs.length}</span>}</Eyebrow>
      {needs.length === 0 ? (
        <p className="text-muted">Nothing needed right now</p>
      ) : (
        <ul className="grid gap-2">
          {needs.map((n) => {
            const Icon = ICON[n.kind]
            return (
              <li key={n.id} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-2.5">
                <span aria-hidden className={cn('grid h-8 w-10 place-items-center rounded-lg', ICON_TONE[n.kind])}>
                  <Icon className="size-4" strokeWidth={2.25} />
                </span>
                <span className="min-w-0">
                  <b className="block leading-snug font-semibold">{n.title}</b>
                  {n.sub && <small className="block text-xs text-muted">{n.sub}</small>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ThreadPanel is the ink desktop panel; P2 draws the same thread light: white assistant bubbles, ink user bubbles.
const LIGHT_THREAD = cn(
  'rounded-none bg-transparent p-0 text-ink [&>header]:sr-only',
  '[&_li.self-stretch>p]:max-w-[94%] [&_li.self-stretch>p]:justify-self-start [&_li.self-stretch>p]:rounded-[18px_18px_18px_4px] [&_li.self-stretch>p]:border [&_li.self-stretch>p]:border-line [&_li.self-stretch>p]:bg-surface [&_li.self-stretch>p]:px-[13px] [&_li.self-stretch>p]:py-2.5 [&_li.self-stretch>p]:text-[14.5px]',
  '[&_li.self-end]:rounded-[18px_18px_4px_18px] [&_li.self-end]:bg-ink [&_li.self-end]:text-[14.5px] [&_li.self-end]:text-white',
  '[overflow-wrap:anywhere]',
)

export function Pocket({ siteId }: { siteId: string }) {
  const thread = useAssistantThread(siteId)
  const start = useStartRun(siteId)
  const query = useSnapshot(siteId)
  const s = query.data
  if (query.isError)
    return (
      <main className="flex min-h-dvh flex-col gap-4 bg-bg px-[22px] pt-[68px] pb-8 text-center">
        <h1 role="alert" className="font-display text-[30px] leading-[1.05] tracking-[-0.03em]">{X1_COPY.siteLoadFailed}</h1>
        <p className="text-[15.5px] text-muted">Nothing changed. Check your connection, then try again.</p>
        <Button variant="ink" className="mt-auto min-h-14 rounded-card border-[2.5px] text-base" onClick={() => void query.refetch()}>{X1_COPY.retry}</Button>
      </main>
    )
  if (!s)
    return (
      <main aria-busy="true" className="grid gap-3 p-4">
        <span className="sr-only">Loading the site…</span>
        <div className="h-11 motion-safe:animate-pulse rounded-full bg-sand" />
        <div className="h-48 motion-safe:animate-pulse rounded-card bg-sand" />
      </main>
    )

  const sendFiles = (files: File[]) => void thread.sendFiles(files)
  return (
    <LiveScope>
      <main data-layout="pocket" className="flex min-h-dvh min-w-0 flex-col overflow-x-clip bg-bg">
        {/* Board P2 `.hd`: logo (back to the sites), site name, "Assistant", the live status pill. */}
        <header className="flex flex-none items-center gap-2.5 px-[18px] pt-4 pb-2.5">
          <Link to="/" aria-label="Sites" className="grid size-11 flex-none place-items-center rounded-control">
            <LogoMark className="size-[30px]" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-lg leading-none">{s.site.address.split(',')[0] || s.site.name}</h1>
            <p className="mt-1 text-xs text-muted">Assistant</p>
          </div>
          <TopPill snapshot={s} className="flex-none px-2.5 py-[5px] text-[11.5px] font-bold" />
        </header>
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 px-4 pt-1">
          <LastResult snapshot={s}>
            <StillNeeded snapshot={s} />
          </LastResult>
          <ThreadPanel
            messages={thread.messages}
            working={thread.working}
            renderCard={renderCard}
            onRetry={() => start.mutate()}
            className={cn('flex-1', LIGHT_THREAD)}
            footer={
              <div className="sticky bottom-0 -mx-4 mt-auto grid grid-cols-[minmax(0,1fr)] gap-2.5 bg-[linear-gradient(transparent,var(--color-bg)_30%)] px-3 pt-2.5 pb-[max(22px,env(safe-area-inset-bottom))]">
                {canStart(s) && (
                  <div className="grid gap-2 rounded-card border border-line bg-surface p-3 text-[13.5px]">
                    <p>{s.run.status === 'stale' ? 'There is new evidence I have not looked at yet.' : `I have ${evidenceCounts(s.evidence)}.`}</p>
                    {start.isError && <p role="alert" className="text-xs font-semibold text-coral-text">{X1_COPY.startFailed}</p>}
                    <Button variant="sun" className="min-h-14 justify-self-start" disabled={start.isPending} onClick={() => start.mutate()}>Start</Button>
                  </div>
                )}
                <Suggestions light items={thread.suggestions} onPick={(t) => void thread.send(t)} />
                <VoiceNote onRecorded={(f) => sendFiles([f])} disabled={thread.pending}>
                  {/* UI_UX §1: 56 px targets on phones; the shared Composer is 44 px, so size it up here. */}
                  {(recording) => (
                    <Composer onSend={(t) => void thread.send(t)} onFiles={sendFiles} onVoice={(f) => void thread.sendVoice(f)}
                      pending={thread.pending || recording}
                      placeholder="Message…" className="bg-transparent p-0 text-[14.5px] [&_button]:size-14 [&_input]:min-h-14" />
                  )}
                </VoiceNote>
              </div>
            }
          />
        </div>
      </main>
    </LiveScope>
  )
}
