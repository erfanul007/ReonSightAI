// Component inspector: shows everything known about a house component (assertions, findings, checklist items,
// and Tavily external web references via GET/POST /sites/{id}/entities/{eid}/references).
import { ChevronRight, ExternalLink, Globe, X } from 'lucide-react'
import { useEntityReferences, useLookupReferences } from '@/api/hooks'
import type { Entity, EvidenceRef, SiteSnapshot } from '@/api/types'
import { Button, Cite, Eyebrow, IconButton, StatusChip, Tag, Tile } from '@/components/ui'
import { ZONE_LABEL } from '@/features/house'
import { cn, priorityLabel } from '@/lib/utils'
import { answerText, itemTitle } from './reportModel'

const SOURCE_LABEL = { seen: 'Seen', said: 'Said', inferred: 'Inferred', external: 'External', confirmed: 'Confirmed' } as const

export function EntityInspector({
  siteId,
  snapshot,
  entity,
  onOpenEvidence,
  onOpenItem,
  onOpenFinding,
  onClose,
}: {
  siteId: string
  snapshot: SiteSnapshot
  entity: Entity
  onOpenEvidence: (ref: EvidenceRef) => void
  onOpenItem: (itemId: string) => void
  onOpenFinding: (findingId: string) => void
  onClose: () => void
}) {
  const savedRefs = useEntityReferences(siteId, entity.id)
  const lookup = useLookupReferences(siteId)
  const references = lookup.data ?? savedRefs.data ?? entity.references ?? []
  const findings = snapshot.findings.filter((f) => entity.findingIds.includes(f.id) || f.entityIds.includes(entity.id))

  return (
    <Tile role="region" aria-label={`Component: ${entity.label}`} className="grid gap-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Eyebrow as="span">{ZONE_LABEL[entity.zone]}</Eyebrow>
            <Tag>{entity.existing ? 'Existing equipment' : 'Proposed location'}</Tag>
          </div>
          <h3 className="mt-1 font-display text-2xl leading-tight">{entity.label}</h3>
        </div>
        <IconButton label="Close component details" icon={X} onClick={onClose} className="-mt-1 -mr-1.5" />
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="grid content-start gap-2">
          <Eyebrow as="h4" caps={false}>What we know ({entity.assertions.length})</Eyebrow>
          {entity.assertions.length === 0 ? (
            <p className="rounded-card bg-sand px-3 py-2 text-sm text-muted">No facts noticed yet.</p>
          ) : (
            <dl className="grid divide-y divide-line rounded-card border border-line bg-bg/50">
              {entity.assertions.map((a) => (
                <div key={`${a.key}-${a.value}`} className="grid gap-1 px-3 py-2.5 text-sm">
                  <dt className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-muted">
                    <span>{a.label}</span>
                    <span className="rounded-md bg-sand px-1.5 py-px font-mono text-[10.5px]">{SOURCE_LABEL[a.sourceKind]}</span>
                    {(a.disputed || a.competing?.length) && (
                      <span className="rounded-full bg-coral-soft px-2 py-px text-[11px] font-bold text-coral-text">Disputed</span>
                    )}
                  </dt>
                  <dd className="flex flex-wrap items-baseline gap-1.5 font-semibold text-ink">
                    <span>{a.value}</span>
                    {a.evidence.map((ref, i) => (
                      <Cite key={i} evidence={ref} onOpen={onOpenEvidence} />
                    ))}
                  </dd>
                  {a.competing?.map((c, i) => (
                    <p key={i} className="mt-1 rounded-xl bg-coral-soft px-2.5 py-1.5 text-xs text-coral-text">
                      <b>Another source says:</b> {c.value}{' '}
                      <span className="inline-flex flex-wrap gap-1">
                        {c.evidence.map((ref, j) => (
                          <Cite key={j} evidence={ref} onOpen={onOpenEvidence} />
                        ))}
                      </span>
                    </p>
                  ))}
                </div>
              ))}
            </dl>
          )}
        </section>

        <div className="grid content-start gap-4">
          {findings.length > 0 && (
            <section className="grid gap-1.5">
              <Eyebrow as="h4" caps={false}>Findings ({findings.length})</Eyebrow>
              <ul className="grid gap-1.5">
                {findings.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => onOpenFinding(f.id)}
                      className="group flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-left text-xs transition hover:border-ink"
                    >
                      <span className="min-w-0">
                        <b className="block text-[13px] font-semibold text-ink">{f.title}</b>
                        <span className="block truncate text-muted">
                          {f.state === 'open' ? (f.blocksReadiness ? 'Blocks planning' : priorityLabel(f.severity)) : `Closed (${f.state})`}
                        </span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-stone group-hover:text-ink" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {entity.itemIds.length > 0 && (
            <section className="grid gap-1.5">
              <Eyebrow as="h4" caps={false}>Checklist items ({entity.itemIds.length})</Eyebrow>
              <ul className="grid divide-y divide-line rounded-card border border-line bg-surface">
                {entity.itemIds.map((id) => {
                  const ans = snapshot.answers[id]
                  const st = !ans ? 'missing' : ans.applicability === 'pending' ? 'pending' : ans.status
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => onOpenItem(id)}
                        className="group grid w-full grid-cols-[minmax(0,1fr)_auto_14px] items-center gap-2 px-3 py-2 text-left text-xs transition hover:bg-sand"
                      >
                        <span className="min-w-0">
                          <b className="block truncate text-[13px] font-semibold text-ink">{itemTitle(snapshot, id)}</b>
                          <span className="block truncate text-muted">{answerText(snapshot, id)}</span>
                        </span>
                        <StatusChip status={st} />
                        <ChevronRight aria-hidden className="size-3.5 text-stone group-hover:text-ink" />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          <section aria-label="Web references" className="grid gap-2 rounded-card border border-external-soft bg-external-soft/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Eyebrow as="h4" className="text-external">Web references · external, not site evidence</Eyebrow>
              <Button
                variant="ghost"
                disabled={lookup.isPending}
                onClick={() => lookup.mutate(entity.id)}
                className="min-h-8 px-2.5 py-1 text-xs"
              >
                <Globe aria-hidden className="size-3.5" />
                {lookup.isPending ? 'Looking up…' : references.length ? 'Refresh web lookup' : 'Look up web references'}
              </Button>
            </div>
            {lookup.isError && (
              <p role="alert" className="text-xs font-semibold text-coral-text">
                {lookup.error instanceof Error ? lookup.error.message : 'Web reference lookup is unavailable right now.'}
              </p>
            )}
            {references.length > 0 ? (
              <ul className="grid gap-1.5">
                {references.map((r) => (
                  <li key={r.id}>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className={cn(
                        'grid gap-0.5 rounded-xl border border-external-soft bg-surface px-3 py-2 text-xs transition hover:border-external',
                      )}
                    >
                      <span className="flex items-center gap-1 font-bold text-external">
                        <span className="truncate">{r.title}</span>
                        <ExternalLink aria-hidden className="size-3 shrink-0" />
                      </span>
                      <span className="line-clamp-2 text-muted">{r.snippet}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              !lookup.isPending && (
                <p className="text-xs text-muted">
                  No web references loaded yet. Look up manufacturer sheets for identified equipment — external pages never fill a checklist answer.
                </p>
              )
            )}
          </section>
        </div>
      </div>
    </Tile>
  )
}
