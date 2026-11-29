import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import type { Entity, Finding, SiteSnapshot, Zone } from '@/api/types'
import { Cite, StatusChip, Tag } from '@/components/ui'
import type { HouseMarker } from '@/features/house'
import { segmentShort, valueText } from '@/features/why/answerText'
import { Sheet } from '@/features/why/Sheet'
import { WhyBody, WhyChips } from '@/features/why/WhyTrail'
import { ACTOR_LABEL, citeLabel, itemPlace, itemTitle, refImage } from '@/lib/domain'
import { cn } from '@/lib/utils'
import { ACTOR_TONE, blockShort, describeMarker, entityFindings, segmentItems } from './model'
import { MARKER_BADGE } from './parts'

export type Drill =
  | { kind: 'entity'; id: string }
  | { kind: 'segment'; id: string }
  | { kind: 'finding'; id: string }
  | { kind: 'item'; id: string }

const ZONE_LABEL: Record<Zone, string> = {
  roof: 'Roof', attic: 'Attic', living: 'Living space', basement: 'Basement', utility_room: 'Utility room',
  outside: 'Outside', grid_connection: 'Grid connection', unplaced: 'Not placed on the house',
}

const KIND_LABEL: Record<Finding['kind'], string> = { risk: 'Risk', conflict: 'Conflict', gap: 'Gap', quality: 'Photo quality' }

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="mt-7 first:mt-0">
      <h3 className="mb-2 flex items-baseline justify-between text-[12px] font-semibold text-muted">
        <span>{title}</span>
        {count !== undefined && <span className="tabular">{count}</span>}
      </h3>
      {children}
    </section>
  )
}

function ItemRow({ s, itemId, onOpen }: { s: SiteSnapshot; itemId: string; onOpen: (id: string) => void }) {
  const a = s.answers[itemId]
  const value = valueText(s, itemId, a?.value)
  const place = itemPlace(s, itemId)
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(itemId)}
        className="group grid w-full grid-cols-[1fr_auto_14px] items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors hover:bg-sand"
      >
        <span className="min-w-0">
          <span className="line-clamp-2 block text-[13.5px] font-semibold leading-snug text-ink">
            {itemTitle(s, itemId)}
            {place && <span className="font-normal text-muted"> · {place}</span>}
          </span>
          <span className={cn('block truncate text-[12.5px]', value ? 'text-muted' : 'text-stone')}>{value ?? a?.nextStep ?? 'No answer yet'}</span>
        </span>
        <StatusChip status={!a ? 'missing' : a.applicability === 'pending' ? 'pending' : a.status} />
        <ChevronRight aria-hidden className="size-3.5 text-stone transition-colors group-hover:text-ink" />
      </button>
    </li>
  )
}

const Rows = ({ children }: { children: ReactNode }) => <ul className="-mx-3 m-0 list-none p-0">{children}</ul>

function FindingRow({ f, onOpen }: { f: Finding; onOpen: (id: string) => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(f.id)}
        className="group grid w-full grid-cols-[1fr_auto] items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors hover:bg-sand"
      >
        <span className="min-w-0">
          <span className="block text-[13.5px] font-semibold leading-snug text-ink">{f.title}</span>
          <span className="block truncate text-[12.5px] text-muted">{f.state === 'open' ? f.nextStep : `Closed · ${f.resolution?.note ?? f.state}`}</span>
        </span>
        {f.state === 'open' && f.blocksReadiness ? <Tag tone="coral">Blocks planning</Tag> : <Tag tone={f.state === 'open' ? ACTOR_TONE[f.actor] : 'stone'}>{f.state === 'open' ? ACTOR_LABEL[f.actor] : 'Closed'}</Tag>}
      </button>
    </li>
  )
}

function EntityBody({ s, entity, go }: { s: SiteSnapshot; entity: Entity; go: (d: Drill) => void }) {
  const findings = entityFindings(s, entity)
  return (
    <>
      <Section title="What we know" count={entity.assertions.length}>
        {entity.assertions.length === 0 ? (
          <p className="text-[13.5px] text-muted">No facts noticed yet.</p>
        ) : (
          <dl className="divide-y divide-line rounded-card border border-line">
            {entity.assertions.map((a) => (
              <div key={a.key} className="px-4 py-3">
                <dt className="text-[12px] font-semibold text-muted">{a.label}</dt>
                <dd className="m-0 mt-0.5 text-[14px] leading-snug text-ink">
                  {a.value}{' '}
                  <span className="inline-flex flex-wrap gap-1 align-baseline">
                    {a.evidence.map((r, i) => <Cite key={i}>{citeLabel(s, r)}</Cite>)}
                  </span>
                </dd>
                {a.competing?.map((c, i) => (
                  <p key={i} className="mt-2 rounded-[12px] bg-coral-soft px-3 py-2 text-[13px] leading-snug text-coral-text">
                    <span className="font-semibold">Another source says:</span> {c.value}{' '}
                    {c.evidence.map((r, j) => <Cite key={j}>{citeLabel(s, r)}</Cite>)}
                  </p>
                ))}
              </div>
            ))}
          </dl>
        )}
      </Section>
      {findings.length > 0 && (
        <Section title="Findings" count={findings.length}>
          <Rows>{findings.map((f) => <FindingRow key={f.id} f={f} onOpen={(id) => go({ kind: 'finding', id })} />)}</Rows>
        </Section>
      )}
      <Section title="Checklist answers" count={entity.itemIds.length}>
        {entity.itemIds.length === 0 ? (
          <p className="text-[13.5px] text-muted">This component informs no checklist item.</p>
        ) : (
          <Rows>{entity.itemIds.map((id) => <ItemRow key={id} s={s} itemId={id} onOpen={(itemId) => go({ kind: 'item', id: itemId })} />)}</Rows>
        )}
      </Section>
    </>
  )
}

function FindingBody({ s, f, go }: { s: SiteSnapshot; f: Finding; go: (d: Drill) => void }) {
  const images = f.evidence.map((r) => ({ r, src: refImage(s, r) })).filter((x, i, all) => x.src && all.findIndex((y) => y.src === x.src) === i)
  const quotes = f.evidence.filter((r) => r.sourceKind === 'said' && r.quote)
  const entities = s.entities.filter((e) => f.entityIds.includes(e.id))
  return (
    <>
      <Section title="Why it matters">
        <p className="text-[14.5px] leading-relaxed text-ink">{f.whyItMatters}</p>
      </Section>
      <Section title={f.state === 'open' ? 'Next step' : 'Resolution'}>
        <p className={cn('rounded-card px-4 py-3 text-[14px] leading-snug', f.state === 'open' ? 'bg-sun-soft text-ink' : 'bg-mint text-ink')}>
          {f.state === 'open' ? f.nextStep : f.resolution?.note ?? f.state}
        </p>
      </Section>
      {(images.length > 0 || quotes.length > 0) && (
        <Section title="Evidence" count={f.evidence.length}>
          {images.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {images.slice(0, 4).map(({ r, src }, i) => (
                <figure key={i} className="m-0">
                  <img src={src} alt={r.note ?? citeLabel(s, r)} loading="lazy" className="aspect-[4/3] w-full rounded-[14px] border border-line bg-sand object-cover" />
                  <figcaption className="mt-1 text-[12px] text-muted"><Cite>{citeLabel(s, r)}</Cite> {r.note}</figcaption>
                </figure>
              ))}
            </div>
          )}
          {quotes.map((r, i) => (
            <blockquote key={i} className="mt-2 rounded-[14px] bg-sand px-3.5 py-2.5 text-[13.5px] italic leading-snug text-ink">
              “{r.quote}” <Cite>{citeLabel(s, r)}</Cite>
            </blockquote>
          ))}
        </Section>
      )}
      {entities.length > 0 && (
        <Section title="Component">
          <Rows>
            {entities.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => go({ kind: 'entity', id: e.id })} className="group flex w-full items-center justify-between rounded-[14px] px-3 py-2.5 text-left text-[13.5px] font-semibold text-ink transition-colors hover:bg-sand">
                  {e.label}
                  <ChevronRight aria-hidden className="size-3.5 text-stone group-hover:text-ink" />
                </button>
              </li>
            ))}
          </Rows>
        </Section>
      )}
      {f.itemIds.length > 0 && (
        <Section title="Checklist answers" count={f.itemIds.length}>
          <Rows>{f.itemIds.map((id) => <ItemRow key={id} s={s} itemId={id} onOpen={(itemId) => go({ kind: 'item', id: itemId })} />)}</Rows>
        </Section>
      )}
    </>
  )
}

/** The report's drill-down: component zoom, segment items, a finding, and one answer's Why trail. */
export function DrillDown({
  snapshot: s, stack, markers, onGo, onBack, onClose,
}: {
  snapshot: SiteSnapshot
  stack: Drill[]
  markers: HouseMarker[]
  onGo: (d: Drill) => void
  onBack: () => void
  onClose: () => void
}) {
  const top = stack[stack.length - 1]
  const prev = stack[stack.length - 2]
  let eyebrow: ReactNode = null
  let title: ReactNode = ''
  let aside: ReactNode = null
  let body: ReactNode = null

  if (top?.kind === 'entity') {
    const e = s.entities.find((x) => x.id === top.id)
    if (e) {
      const marker = markers.find((m) => m.id === e.id)
      const callout = marker ? describeMarker(s, marker) : describeMarker(s, { id: e.id, n: 0, label: e.label, zone: 'living', tone: 'stone', proposed: !e.existing, entity: e })
      eyebrow = `Component · ${ZONE_LABEL[e.zone]}`
      title = (
        <span className="flex items-center gap-3">
          {marker && <span className={cn('grid size-8 shrink-0 place-items-center rounded-full font-display text-[14px] tabular', MARKER_BADGE[marker.tone])}>{marker.n}</span>}
          {e.label}
        </span>
      )
      aside = (
        <>
          <Tag tone={e.existing ? 'leaf' : 'stone'}>{e.existing ? 'Existing' : 'Proposed · not installed'}</Tag>
          {callout?.tag && <Tag tone={callout.tag.tone}>{callout.tag.text}</Tag>}
        </>
      )
      body = <EntityBody s={s} entity={e} go={onGo} />
    }
  } else if (top?.kind === 'segment') {
    const seg = segmentItems(s, top.id)
    if (seg) {
      const answered = seg.items.filter((i) => s.answers[i.id]?.status === 'filled').length
      eyebrow = `Checklist · ${blockShort(seg.block.name)}`
      title = segmentShort(seg.segment.name)
      aside = <Tag tone={answered === seg.items.length ? 'leaf' : 'sun'}><span className="tabular">{answered} of {seg.items.length} answered</span></Tag>
      body = <Rows>{seg.items.map((i) => <ItemRow key={i.id} s={s} itemId={i.id} onOpen={(id) => onGo({ kind: 'item', id })} />)}</Rows>
    }
  } else if (top?.kind === 'finding') {
    const f = s.findings.find((x) => x.id === top.id)
    if (f) {
      eyebrow = `${KIND_LABEL[f.kind]} · ${f.certainty}`
      title = f.title
      aside = (
        <>
          {f.state === 'open' && f.blocksReadiness && <Tag tone="coral">Blocks planning</Tag>}
          {f.state === 'open' ? <Tag tone={ACTOR_TONE[f.actor]}>Who acts: {ACTOR_LABEL[f.actor]}</Tag> : <Tag tone="leaf">Closed</Tag>}
        </>
      )
      body = <FindingBody s={s} f={f} go={onGo} />
    }
  } else if (top?.kind === 'item') {
    eyebrow = 'Why this answer'
    title = itemTitle(s, top.id)
    aside = <WhyChips snapshot={s} itemId={top.id} />
    body = <WhyBody snapshot={s} itemId={top.id} />
  }

  const backLabel = prev ? { entity: 'Component', segment: 'Checklist segment', finding: 'Finding', item: 'Answer' }[prev.kind] : undefined
  return (
    <Sheet open={Boolean(top)} onClose={onClose} eyebrow={eyebrow} title={title} aside={aside} onBack={prev ? onBack : undefined} backLabel={backLabel}>
      <div key={stack.length} className="animate-rise">{body}</div>
    </Sheet>
  )
}
