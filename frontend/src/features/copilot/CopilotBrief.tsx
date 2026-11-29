import { Crosshair, Eye, ListChecks, HelpCircle, MessageCircleQuestion } from 'lucide-react'
import type { CopilotAction, CopilotReply, SiteSnapshot } from '@/api/types'
import { Cite } from '@/components/ui'
import { citeLabel, evidenceById, itemTitle, refImage } from '@/lib/domain'
import { cn } from '@/lib/utils'

export type BriefHandlers = {
  onOpenEvidence?: (evidenceId: string) => void
  onHighlight?: (entityId: string) => void
  onFocusItem?: (itemId: string) => void
}

/** Only actions whose targets exist in this snapshot are rendered; nothing runs until clicked (D28). */
export function validActions(s: SiteSnapshot, actions: CopilotAction[]): CopilotAction[] {
  return actions.filter((a) => {
    switch (a.type) {
      case 'open_evidence': return !!evidenceById(s, a.evidence.evidenceId)
      case 'highlight_entity':
      case 'lookup_references': return s.entities.some((e) => e.id === a.entityId)
      case 'focus_item':
      case 'propose_correction': return !!s.answers[a.itemId] || itemTitle(s, a.itemId) !== a.itemId
      case 'propose_clarification': return a.question.trim().length > 2
    }
  })
}

function ActionChip({ a, s, h, primary }: { a: CopilotAction; s: SiteSnapshot; h: BriefHandlers; primary: boolean }) {
  const base = cn(
    'inline-flex min-h-9 items-center gap-2 rounded-[11px] px-3 text-[12.5px] font-semibold transition-[transform,box-shadow]',
    primary ? 'bg-sun text-ink hover:-translate-y-px hover:shadow-sticker-sm' : 'border border-line bg-surface text-ink hover:border-ink',
  )
  const code = (t: string) => <small className="font-mono text-[10px] font-semibold text-ink/55">{t}</small>
  switch (a.type) {
    case 'open_evidence':
      return (
        <button type="button" className={base} onClick={() => h.onOpenEvidence?.(a.evidence.evidenceId)}>
          <Eye className="size-3.5" aria-hidden /> Open {citeLabel(s, a.evidence)} {code('open_evidence')}
        </button>
      )
    case 'highlight_entity': {
      const e = s.entities.find((x) => x.id === a.entityId)
      return (
        <button type="button" className={base} onClick={() => h.onHighlight?.(a.entityId)}>
          <Crosshair className="size-3.5" aria-hidden /> Show {e?.label.toLowerCase() ?? 'it'} on the house {code('highlight_entity')}
        </button>
      )
    }
    case 'focus_item':
    case 'propose_correction':
      return (
        <button type="button" className={base} onClick={() => h.onFocusItem?.(a.itemId)}>
          <ListChecks className="size-3.5" aria-hidden /> {a.type === 'propose_correction' ? 'Review a correction:' : 'Why:'} {itemTitle(s, a.itemId)} {code(a.type)}
        </button>
      )
    case 'propose_clarification':
      return (
        <span className="inline-flex items-start gap-2 rounded-[11px] border border-dashed border-stone px-3 py-2 text-[12.5px] text-muted">
          <MessageCircleQuestion className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>Worth asking {a.respondent === 'homeowner' ? 'the homeowner' : 'on site'}: “{a.question}”</span>
        </span>
      )
    case 'lookup_references':
      return null
  }
}

/** C3: the copilot answers as a brief — sources on top, the answer, what is not known, and next steps. */
export function CopilotBrief({ snapshot, reply, handlers }: { snapshot: SiteSnapshot; reply: CopilotReply; handlers: BriefHandlers }) {
  const s = snapshot
  const refs = reply.citations.filter((r) => evidenceById(s, r.evidenceId))
  const thumbs = refs.map((r) => ({ r, img: refImage(s, r) })).filter((t) => t.img).slice(0, 3)
  const actions = validActions(s, reply.actions)
  const noEvidence = refs.length === 0
  return (
    <article className="rounded-card bg-bg p-3.5 text-ink" aria-label="Answer">
      {refs.length > 0 && (
        <div className="mb-3 flex items-center gap-1.5">
          {thumbs.map(({ r, img }, i) => (
            <button
              type="button"
              key={i}
              onClick={() => handlers.onOpenEvidence?.(r.evidenceId)}
              className="size-10 overflow-hidden rounded-[9px] ring-1 ring-line transition-transform hover:-translate-y-px"
              aria-label={`Open ${citeLabel(s, r)}`}
            >
              <img src={img} alt="" className="size-full object-cover" />
            </button>
          ))}
          <span className="ml-0.5 rounded-[9px] bg-sun px-2.5 py-2 font-mono text-[10.5px] font-semibold">
            {refs.length} {refs.length === 1 ? 'source' : 'sources'}
          </span>
        </div>
      )}
      <p className={cn('text-[14px] leading-relaxed', noEvidence && 'font-semibold')}>{reply.answer}</p>
      {refs.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1">
          {refs.slice(0, 6).map((r, i) => (
            <Cite key={i} onClick={() => handlers.onOpenEvidence?.(r.evidenceId)}>{citeLabel(s, r)}</Cite>
          ))}
        </p>
      )}
      {reply.unknowns.length > 0 && (
        <section className="mt-3">
          <h4 className="mb-1.5 text-[10.5px] font-bold tracking-[0.06em] text-muted uppercase">Not known · {reply.unknowns.length}</h4>
          <ul className="grid gap-1.5">
            {reply.unknowns.map((u, i) => (
              <li key={i} className="flex items-start gap-2.5 rounded-[11px] bg-surface p-2 text-[13px]">
                <span className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-sand text-muted">
                  <HelpCircle className="size-3.5" aria-hidden />
                </span>
                <span className="pt-1">{u}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {actions.length > 0 && (
        <section className="mt-3">
          <h4 className="mb-1.5 text-[10.5px] font-bold tracking-[0.06em] text-muted uppercase">Next</h4>
          <div className="flex flex-wrap gap-1.5">
            {actions.map((a, i) => (
              <ActionChip key={i} a={a} s={s} h={handlers} primary={i === 0 && a.type !== 'propose_clarification'} />
            ))}
          </div>
        </section>
      )}
    </article>
  )
}
