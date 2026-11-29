import { useState } from 'react'
import { Expand, GitCompare, ImageOff, Quote } from 'lucide-react'
import type { EvidenceRef, SiteSnapshot } from '@/api/types'
import { Cite } from '@/components/ui'
import { citeLabel, evidenceById, firstImageRef, refImage, segmentOf } from '@/lib/domain'
import { cn } from '@/lib/utils'
import { citeChips, evidenceLabel, isSplit, refsOf, statementMeta, statementRef, type StageItem } from './model'

const SOURCE_WORD: Record<EvidenceRef['sourceKind'], string> = {
  seen: 'Seen',
  said: 'Said',
  inferred: 'Inferred',
  external: 'Web',
  confirmed: 'Confirmed',
}

/** Evidence first (Q3): the cited photo is the screen; a conflict puts what was seen above what was said. */
export function StageEvidence({ snapshot, item }: { snapshot: SiteSnapshot; item: StageItem }) {
  const refs = refsOf(item)
  const first = firstImageRef(snapshot, refs)
  const [picked, setPicked] = useState<EvidenceRef | undefined>(undefined)
  const shown = picked && refImage(snapshot, picked) ? picked : first
  const split = isSplit(snapshot, item)
  // A conflict shows both sides; without any photo the statement carries the evidence alone.
  const statement = split || !shown ? statementRef(snapshot, refs) : undefined
  const chips = citeChips(snapshot, refs)

  if (!shown && !statement) return <NoPhoto />

  return (
    <div className="flex min-h-0 flex-col gap-3">
      {shown && <Photo snapshot={snapshot} ref_={shown} grow={statement ? 'split' : 'full'} />}
      {statement && (
        <>
          {split && (
          <div className="flex items-center gap-3 px-1" aria-hidden>
            <span className="h-px flex-1 bg-ink-2" />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sun px-2.5 py-0.5 text-[11.5px] font-bold text-ink">
              <GitCompare className="size-3.5" strokeWidth={2.4} />
              Doesn’t match
            </span>
            <span className="h-px flex-1 bg-ink-2" />
          </div>
          )}
          <Statement snapshot={snapshot} ref_={statement} />
        </>
      )}
      {chips.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Cited evidence">
          <span className="mr-1 text-[12px] font-semibold text-sage">Cited</span>
          {chips.map(({ ref, label }) => {
            const switchable = refImage(snapshot, ref) !== undefined
            const active = shown && citeLabel(snapshot, shown) === label
            return (
              <span key={label} className={cn('rounded-[8px]', active && 'ring-2 ring-white ring-offset-2 ring-offset-ink')}>
                <Cite
                  title={evidenceLabel(snapshot, ref) ?? label}
                  onClick={switchable ? () => setPicked(ref) : undefined}
                >
                  {label}
                </Cite>
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Photo({ snapshot, ref_, grow }: { snapshot: SiteSnapshot; ref_: EvidenceRef; grow: 'full' | 'split' }) {
  const src = refImage(snapshot, ref_)!
  const ev = evidenceById(snapshot, ref_.evidenceId)
  const label = citeLabel(snapshot, ref_)
  const caption = ref_.note ?? ev?.label
  return (
    <figure className={cn('flex min-h-0 flex-col gap-2.5', grow === 'full' ? 'flex-1' : 'flex-[1.35]')}>
      <div className="relative min-h-40 flex-1 overflow-hidden rounded-card bg-deep ring-1 ring-ink-2">
        <img src={src} alt={ev?.label ?? label} className="absolute inset-0 size-full object-cover" draggable={false} />
        <span className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full bg-ink py-1 pl-3 pr-1.5 text-[12px] font-semibold text-white">
          {SOURCE_WORD[ref_.sourceKind]}
          <Cite>{label}</Cite>
        </span>
        {ev?.url && (
          <a
            href={ev.url}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${label} full size`}
            className="absolute right-3 top-3 grid size-11 place-items-center rounded-full bg-ink text-white transition-colors hover:bg-ink-2"
          >
            <Expand className="size-4" strokeWidth={2.2} aria-hidden />
          </a>
        )}
      </div>
      {caption && (
        <figcaption className="px-1 text-[13.5px] leading-snug text-white/80">
          {caption}
          {ev?.qualityIssues?.length ? (
            <span className="ml-1.5 text-sage">· {ev.qualityIssues.join(', ').toLowerCase()}</span>
          ) : null}
        </figcaption>
      )}
    </figure>
  )
}

function Statement({ snapshot, ref_ }: { snapshot: SiteSnapshot; ref_: EvidenceRef }) {
  const seg = segmentOf(snapshot, ref_)
  const { role, time } = statementMeta(snapshot, ref_)
  return (
    <figure className="rounded-card bg-deep p-5 ring-1 ring-ink-2">
      <figcaption className="mb-2.5 flex items-center gap-2 text-[12px] font-semibold text-sage">
        <Quote className="size-3.5 text-sun" strokeWidth={2.4} aria-hidden />
        Said · {role} · <Cite>{time}</Cite>
      </figcaption>
      <blockquote className="font-display text-[19px] font-semibold leading-[1.3] tracking-[-0.01em] text-white">
        “{ref_.quote ?? seg?.text}”
      </blockquote>
    </figure>
  )
}

function NoPhoto() {
  return (
    <div className="grid min-h-40 flex-1 place-items-center rounded-card border border-dashed border-ink-2 p-6 text-center">
      <div className="max-w-60">
        <ImageOff className="mx-auto mb-2 size-5 text-sage" strokeWidth={2} aria-hidden />
        <p className="text-[13.5px] text-sage">No photo for this one. The question rests on what was said and the checklist.</p>
      </div>
    </div>
  )
}
