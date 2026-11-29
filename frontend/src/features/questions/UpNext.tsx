import type { ReactNode } from 'react'
import { Check, Send } from 'lucide-react'
import type { Clarification, Finding, SiteSnapshot } from '@/api/types'
import { citeLabel } from '@/lib/domain'
import { cn } from '@/lib/utils'
import { entityLabel, rowLabel, stageItems, type StageItem } from './model'
import { useQuestionSession } from './session'

type Tone = 'coral' | 'sun' | 'sky' | 'leaf' | 'ink' | 'stone'

const BADGE: Record<Tone, string> = {
  coral: 'bg-coral text-white',
  sun: 'bg-sun text-ink',
  sky: 'bg-sky text-white',
  leaf: 'bg-leaf text-white',
  ink: 'bg-ink text-white',
  stone: 'border border-stone bg-surface text-muted',
}

/**
 * "Up next" beside the question stage: what needs you in order (blockers first), what waits on
 * the homeowner, and what you decided in this sitting. Picking a row puts it on the stage.
 */
export function UpNext({
  snapshot,
  currentId,
  onPick,
}: {
  snapshot: SiteSnapshot
  currentId?: string | null
  onPick?: (id: string) => void
}) {
  const siteId = snapshot.site.id
  const [session, update] = useQuestionSession(siteId)
  const items = stageItems(snapshot)
  const askable = items.filter((i) => !session.skipped.includes(i.id) && !i.waitingOnHomeowner)
  const nowId = currentId ?? (items.some((i) => i.id === session.currentId) ? session.currentId : askable[0]?.id ?? null)
  const homeowner = snapshot.clarifications.filter(
    (c) => c.state === 'open' && c.respondent === 'homeowner' && !items.some((i) => i.id === c.findingId),
  )
  const decided = decidedRows(snapshot)

  const pick = (id: string) => {
    update((s) => ({ currentId: id, skipped: s.skipped.filter((x) => x !== id) }))
    onPick?.(id)
  }

  return (
    <nav aria-label="Up next" className="grid content-start gap-5 rounded-tile border border-line bg-surface p-4">
      <Group title="Up next" aside={items.length ? `${items.length} need${items.length === 1 ? 's' : ''} you` : 'All clear'}>
        {items.length === 0 && <p className="px-1 text-[13px] text-muted">Nothing needs you right now.</p>}
        {items.map((item, i) => {
          const now = item.id === nowId
          const state = now
            ? 'Now'
            : item.waitingOnHomeowner
              ? 'Asked'
              : session.skipped.includes(item.id)
                ? 'Left open'
                : undefined
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => pick(item.id)}
                aria-current={now ? 'step' : undefined}
                className={cn(
                  'group flex min-h-14 w-full items-center gap-3 rounded-card border-2 px-3 py-2 text-left transition-[background-color,border-color,box-shadow,transform] duration-150',
                  now
                    ? 'border-ink bg-surface shadow-sticker-sm'
                    : 'border-transparent bg-sand hover:border-line hover:bg-surface active:translate-y-px',
                )}
              >
                <Badge tone={toneOf(item, session.skipped.includes(item.id))}>{i + 1}</Badge>
                <RowText title={rowLabel(snapshot, item)} meta={metaOf(snapshot, item)} clamp />
                {state && (
                  <span
                    className={cn(
                      'shrink-0 text-[12px] font-bold',
                      state === 'Now' ? 'text-ink' : state === 'Asked' ? 'text-sky' : 'text-muted',
                    )}
                  >
                    {state}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </Group>

      {homeowner.length > 0 && (
        <Group title="Waiting on the homeowner">
          {homeowner.map((c) => (
            <li key={c.id} className="flex min-h-14 items-center gap-3 rounded-card bg-sky-soft/60 px-3 py-2">
              <Badge tone="sky">
                <Send className="size-3.5" strokeWidth={2.4} aria-hidden />
              </Badge>
              <RowText title={homeownerLabel(snapshot, c)} meta="Homeowner can send it" />
            </li>
          ))}
        </Group>
      )}

      {decided.length > 0 && (
        <Group title="Decided">
          {decided.map((row) => (
            <li key={row.id} className="flex min-h-12 items-center gap-3 rounded-card px-3 py-1.5">
              <Badge tone="leaf">
                <Check className="size-3.5" strokeWidth={2.8} aria-hidden />
              </Badge>
              <RowText title={row.title} meta={row.meta} quiet />
            </li>
          ))}
        </Group>
      )}
    </nav>
  )
}

function Group({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <header className="flex items-baseline justify-between px-1">
        <h3 className="text-[12px] font-semibold text-muted">{title}</h3>
        {aside && <span className="tabular text-[12px] font-semibold text-muted">{aside}</span>}
      </header>
      <ol className="grid gap-1.5">{children}</ol>
    </section>
  )
}

function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span aria-hidden className={cn('tabular grid size-7 shrink-0 place-items-center rounded-[9px] text-[12px] font-bold', BADGE[tone])}>
      {children}
    </span>
  )
}

function RowText({ title, meta, quiet, clamp }: { title: string; meta: string; quiet?: boolean; clamp?: boolean }) {
  return (
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span className={cn('text-[13.5px] font-bold leading-tight', clamp ? 'line-clamp-2' : 'truncate', quiet ? 'text-muted' : 'text-ink')}>
        {title}
      </span>
      <span className="truncate text-[12px] leading-tight text-muted">{meta}</span>
    </span>
  )
}

function toneOf(item: StageItem, skipped: boolean): Tone {
  if (skipped) return 'stone'
  if (item.waitingOnHomeowner) return 'sky'
  if (!item.finding) return 'ink'
  return item.finding.kind === 'conflict' ? 'sun' : 'coral'
}

function metaOf(s: SiteSnapshot, item: StageItem): string {
  const f = item.finding
  const reason = !f ? 'Question for you' : f.kind === 'conflict' ? 'Conflict' : f.blocksReadiness ? 'Blocks planning' : 'Worth a look'
  const first = f?.evidence[0]
  const control = item.clarification?.control
  const kind = control ? { choice: 'Choice', number: `Number in ${'unit' in control ? control.unit : ''}`, upload: 'Photo', text: 'Short answer' }[control.type] : undefined
  return [reason, kind, first && citeLabel(s, first)].filter(Boolean).join(' · ')
}

function homeownerLabel(s: SiteSnapshot, c: Clarification): string {
  const f = s.findings.find((x) => x.id === c.findingId) ?? null
  const entity = entityLabel(s, f)
  return entity ? `${entity}: ${c.control.type === 'upload' ? 'photo' : 'answer'}` : c.question
}

function decidedRows(s: SiteSnapshot): { id: string; title: string; meta: string }[] {
  const findings = s.findings.filter((f) => f.blocksReadiness && f.state !== 'open')
  const rows = findings.map((f) => ({ id: f.id, title: titleOf(s, f), meta: resolutionMeta(f) }))
  const linked = new Set(findings.map((f) => f.id))
  for (const c of s.clarifications) {
    if (c.respondent !== 'professional' || c.state !== 'answered' || (c.findingId && linked.has(c.findingId))) continue
    rows.push({ id: c.id, title: c.question, meta: `Answered · ${Array.isArray(c.answer) ? 'evidence added' : c.answer}` })
  }
  return rows
}

const titleOf = (s: SiteSnapshot, f: Finding) =>
  rowLabel(s, { id: f.id, finding: f, clarification: null, waitingOnHomeowner: false })

function resolutionMeta(f: Finding): string {
  const note = f.resolution?.note ?? ''
  const firstSentence = note.split(/(?<=\.)\s/)[0]?.replace(/\.$/, '')
  if (f.state === 'dismissed') return firstSentence || 'Checked by you'
  if (f.state === 'resolved') return firstSentence || 'Closed by new evidence'
  return firstSentence ? `${firstSentence} · still blocks until done` : 'Accepted'
}
