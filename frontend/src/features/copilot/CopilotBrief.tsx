// C3 answer brief (ui-ux/canvas/copilot.html#C3, D28). Shows only what the reply holds; every citation and action
// is checked against the snapshot first, and nothing runs until the professional clicks.
import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Check, Crosshair, Globe, Image as ImageIcon, ListChecks, type LucideIcon } from 'lucide-react'
import { useLookupReferences } from '@/api/hooks'
import type { AnswerValue, CopilotAction, CopilotReply, EvidenceRef, SiteSnapshot } from '@/api/types'
import { Button, Cite, citeLabel, Eyebrow } from '@/components/ui'
import { X1_COPY } from '@/features/assistant'
import { cn } from '@/lib/utils'

type Item = { id: string; title: string; parts?: { id: string; text?: string; title?: string }[] }

/** Drops citations and actions whose item, entity or evidence is not in the snapshot (D28: invalid targets never render). */
export function validReply(reply: CopilotReply, snapshot: SiteSnapshot) {
  const evidence = new Set(snapshot.evidence.map((e) => e.id))
  const entities = new Set(snapshot.entities.map((e) => e.id))
  const items = new Set(snapshot.checklist.blocks.flatMap((b) => b.segments.flatMap((s) => s.items.map((i) => i.id))))
  const ok = (a: CopilotAction) => {
    switch (a.type) {
      case 'focus_item':
      case 'propose_correction':
        return items.has(a.itemId)
      case 'open_evidence':
        return evidence.has(a.evidence.evidenceId)
      case 'highlight_entity':
      case 'lookup_references':
        return entities.has(a.entityId)
      case 'propose_clarification':
        return a.draft.itemIds.every((id) => items.has(id))
    }
  }
  return {
    ...reply,
    citations: reply.citations.filter((c) => evidence.has(c.evidenceId)),
    actions: reply.actions.filter(ok),
  }
}

function formatValue(value: AnswerValue | null | undefined, item: Item | undefined): string {
  if (!value) return 'Empty'
  const part = (id: string | null) => item?.parts?.find((p) => p.id === id)
  const partText = (id: string | null) => (part(id)?.text ?? part(id)?.title ?? id ?? 'None')
  if (value.type === 'radio') return partText(value.partId)
  if (value.type === 'checkbox') return value.partIds.map(partText).join(', ') || 'None'
  if (value.type === 'text') return value.text
  return Object.values(value.slots).flat().join(', ') || 'No photos'
}

/** `.brief .sec`: an uppercase muted label over its rows. */
function Sec({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-1.5">
      <h4><Eyebrow>{label}</Eyebrow></h4>
      {children}
    </section>
  )
}

/** `.brief .row`: 44×34 thumbnail or icon tile beside one line, on white. */
function Row({ lead, children }: { lead: ReactNode; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[44px_1fr] items-center gap-2.5 rounded-xl bg-surface p-1.5 text-[13px]">
      {lead}
      <span className="min-w-0">{children}</span>
    </li>
  )
}

const icTile = 'grid h-[34px] w-11 place-items-center rounded-lg font-display text-sm text-white'

/** `.act`: the board's small action chip; the icon is decoration, the words are the accessible name. */
const ACT_ICON: Record<string, LucideIcon> = { focus_item: ListChecks, open_evidence: ImageIcon, highlight_entity: Crosshair, lookup_references: Globe }

function Act({ tool, primary, ...props }: { tool: string; primary?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn('inline-flex min-h-8 items-center gap-1.5 text-left rounded-[11px] px-[11px] py-[7px] text-[12.5px] font-semibold text-ink transition',
        primary ? 'bg-sun hover:brightness-95' : 'bg-surface hover:bg-sand')}
      {...props}
    >
      {(() => { const Icon = ACT_ICON[tool]; return Icon ? <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.5} /> : null })()}
      {props.children}
    </button>
  )
}

export function CopilotBrief({
  siteId,
  reply,
  snapshot,
  onAction,
  onOpenEvidence,
}: {
  siteId: string
  reply: CopilotReply
  snapshot: SiteSnapshot
  /** Called once per click with the typed action; the caller applies it (review, clarification, canvas). */
  onAction: (action: CopilotAction) => void
  onOpenEvidence: (ref: EvidenceRef) => void
}) {
  const lookup = useLookupReferences(siteId)
  const { citations, unknowns, actions } = validReply(reply, snapshot)
  const items = new Map<string, Item>(
    snapshot.checklist.blocks.flatMap((b) => b.segments.flatMap((s) => s.items.map((i) => [i.id, i as Item] as const))),
  )
  const entity = (id: string) => snapshot.entities.find((e) => e.id === id)
  const evidence = (id: string) => snapshot.evidence.find((e) => e.id === id)
  const noEvidence = citations.length === 0 && unknowns.length === 0
  // a proposal runs once: the button locks after the click so a second click can't create a duplicate
  const [done, setDone] = useState<Set<number>>(new Set())
  const act = (i: number, a: CopilotAction) => {
    setDone((d) => new Set(d).add(i))
    onAction(a)
  }

  const next = actions.filter((a) => a.type !== 'propose_correction' && a.type !== 'propose_clarification')
  const proposals = actions.filter((a) => a.type === 'propose_correction' || a.type === 'propose_clarification')
  const sources = citations.map((c) => {
    const e = evidence(c.evidenceId)
    const still = c.tSeconds !== undefined ? e?.keyframes?.find((k) => k.tSeconds === c.tSeconds)?.url : undefined
    return { ref: c, src: still ?? e?.thumbUrl ?? (e?.kind === 'photo' ? e.url : undefined), label: e?.label ?? c.evidenceId }
  })
  const lead = sources.find((s) => s.src)

  function label(a: CopilotAction): string {
    switch (a.type) {
      case 'focus_item':
        return `Go to ${items.get(a.itemId)?.title ?? a.itemId}`
      case 'open_evidence':
        return `Open ${evidence(a.evidence.evidenceId)?.label ?? a.evidence.evidenceId}`
      case 'highlight_entity':
        return `Show ${entity(a.entityId)?.label ?? a.entityId} on the house`
      case 'lookup_references':
        return `Web references for ${entity(a.entityId)?.label ?? a.entityId}`
      default:
        return ''
    }
  }

  return (
    <article aria-label="Copilot answer" className="grid gap-2.5 rounded-card bg-bg p-3.5 text-[13.5px] text-ink">
      {noEvidence ? (
        <Eyebrow as="p">{X1_COPY.noEvidence}</Eyebrow>
      ) : (
        <>
          {sources.length > 0 && (
            <div className="flex flex-wrap items-stretch gap-1.5" aria-label="Sources" role="group">
              {sources.map((s) =>
                s.src ? (
                  <button
                    key={`${s.ref.evidenceId}-${s.ref.tSeconds ?? ''}-${s.ref.segmentIndex ?? ''}`}
                    type="button"
                    aria-label={citeLabel(s.ref)}
                    title={s.label}
                    onClick={() => onOpenEvidence(s.ref)}
                    className="overflow-hidden rounded-[9px] border-2 border-surface hover:border-sun"
                  >
                    <img src={s.src} alt="" className="h-[42px] w-[58px] object-cover" />
                  </button>
                ) : (
                  <Cite key={`${s.ref.evidenceId}-${s.ref.tSeconds ?? ''}-${s.ref.segmentIndex ?? ''}`} evidence={s.ref} onOpen={onOpenEvidence} />
                ),
              )}
              {sources.every((s) => s.src) && (
                <span className="grid place-items-center rounded-[9px] bg-sun px-2 font-mono text-[11px] font-semibold">
                  {sources.length === 1 ? '1 source' : `${sources.length} sources`}
                </span>
              )}
            </div>
          )}
          <Sec label="Known">
            <ul>
              <Row lead={lead?.src ? <img src={lead.src} alt="" className="h-[34px] w-11 rounded-lg object-cover" />
                : <span aria-hidden className={cn(icTile, 'bg-leaf')}><Check className="size-4" strokeWidth={3} /></span>}>
                {reply.answer}
              </Row>
            </ul>
          </Sec>
        </>
      )}

      {unknowns.length > 0 && (
        <Sec label={`Not known · ${unknowns.length}`}>
          <ul className="grid gap-1.5">
            {unknowns.map((u, i) => (
              <Row key={i} lead={<span aria-hidden className={cn(icTile, 'bg-stone')}>?</span>}>{u}</Row>
            ))}
          </ul>
        </Sec>
      )}

      {!noEvidence && proposals.map((a, i) =>
        a.type === 'propose_correction' ? (
          <section key={`p${i}`} className="grid gap-2 rounded-2xl border-2 border-ink bg-surface px-3.5 py-3 shadow-sticker">
            <h4 className="text-[11px] font-bold text-external">PROPOSED CORRECTION · {items.get(a.itemId)?.title}</h4>
            <p className="text-[13px]">
              <span className="text-muted">Now: </span>
              {formatValue(snapshot.answers[a.itemId]?.value, items.get(a.itemId))}
              <br />
              <span className="text-muted">Would become: </span>
              <b>{formatValue(a.value, items.get(a.itemId))}</b>
            </p>
            <Button variant="ink" className="min-h-0 justify-self-start rounded-xl px-3.5 py-2 text-[13px]" disabled={done.has(i)} onClick={() => act(i, a)}>
              {done.has(i) ? 'Applied' : 'Apply this correction'}
            </Button>
          </section>
        ) : a.type === 'propose_clarification' ? (
          <section key={`p${i}`} className="grid gap-2 rounded-2xl border-2 border-ink bg-surface px-3.5 py-3 shadow-sticker">
            <h4 className="text-[11px] font-bold text-external">PROPOSED QUESTION · for the {a.draft.respondent}</h4>
            <b className="font-display text-base font-bold">{a.draft.question}</b>
            {a.draft.options.length > 0 && <p className="text-[13px] text-muted">{a.draft.options.join(' · ')}</p>}
            <Button variant="ink" className="min-h-0 justify-self-start rounded-xl px-3.5 py-2 text-[13px]" disabled={done.has(i)} onClick={() => act(i, a)}>
              {done.has(i) ? 'Added' : a.draft.respondent === 'homeowner' ? 'Ask the homeowner' : 'Add the question'}
            </Button>
          </section>
        ) : null,
      )}

      {!noEvidence && next.length > 0 && (
        <Sec label="Next">
          <div className="flex flex-wrap gap-1.5">
            {next.map((a, i) => (
              <Act
                key={i}
                tool={a.type}
                primary={i === 0}
                onClick={() => (a.type === 'lookup_references' ? lookup.mutate(a.entityId) : onAction(a))}
              >
                {label(a)}
              </Act>
            ))}
          </div>
        </Sec>
      )}

      {lookup.isPending && <p className="text-[13px] text-muted">Looking up web references…</p>}
      {lookup.isError && <p className="text-[13px] text-coral-text">{X1_COPY.copilotFailed}</p>}
      {lookup.data && (
        <section aria-label="Web references" className="grid gap-2 rounded-2xl border-2 border-ink bg-surface px-3.5 py-3 shadow-sticker">
          <h4 className="text-[11px] font-bold text-external">WEB REFERENCES · not evidence</h4>
          {lookup.data.length === 0 && <p className="text-[13px] text-muted">No web references found.</p>}
          {lookup.data.map((r) => (
            <a key={r.id} href={r.url} target="_blank" rel="noreferrer"
              className="grid rounded-[14px] border-[1.5px] border-external-soft bg-external-soft/40 px-3 py-2.5 text-[12.5px] hover:border-external">
              <b className="text-external">{r.title}</b>
              <small className="text-muted">{r.snippet}</small>
            </a>
          ))}
          <small className="text-xs text-muted">Only to help you recognise the model. They never fill a checklist answer.</small>
        </section>
      )}
    </article>
  )
}

/** Loading state while the copilot reads the evidence. */
export function CopilotBriefSkeleton({ topic }: { topic?: string | null }) {
  return (
    <div role="status" className="grid gap-2.5 rounded-card bg-bg p-3.5 text-ink">
      <div className="flex gap-1.5">
        {[0, 1, 2].map((i) => <div key={i} className="h-[42px] w-[58px] motion-safe:animate-pulse rounded-[9px] bg-sand" />)}
      </div>
      <p className="text-[13px] text-muted">{topic ? `${topic}…` : 'Looking at the evidence…'}</p>
      <div className="h-[46px] motion-safe:animate-pulse rounded-xl bg-surface" />
    </div>
  )
}
