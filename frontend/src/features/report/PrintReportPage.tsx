import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Download, Printer } from 'lucide-react'
import { useExport, useSnapshot } from '@/api/hooks'
import type { EvidenceRef, SiteSnapshot } from '@/api/types'
import { Button, Logo, StatusChip } from '@/components/ui'
import { buildHouseModel, IsoHouse } from '@/features/house'
import { segmentShort, valueText } from '@/features/why/answerText'
import { citeLabel, evidenceById, itemTitle, refImage, scopeLabel, segmentOf, shortName } from '@/lib/domain'
import { cn } from '@/lib/utils'
import { attentionRows, blockShort, checklistSummary, decisionsOf, decisionTime, provenanceOf, segmentItems, verdictOf } from './model'
import { FindingBadge } from './parts'
import { reportDate } from './ReportView'

// ---------- footnotes: every cited source gets one number, in order of first use

type Footnotes = { refs: EvidenceRef[]; index: Map<string, number> }
const refKey = (r: EvidenceRef) => `${r.evidenceId}|${r.segmentIndex ?? ''}|${r.tSeconds ?? ''}`

function cite(notes: Footnotes, refs: EvidenceRef[]): number[] {
  const out: number[] = []
  for (const r of refs) {
    const k = refKey(r)
    if (!notes.index.has(k)) {
      notes.refs.push(r)
      notes.index.set(k, notes.refs.length)
    }
    const n = notes.index.get(k)!
    if (!out.includes(n)) out.push(n)
  }
  return out
}

function Notes({ ns }: { ns: number[] }) {
  if (!ns.length) return null
  return (
    <span className="ml-1 inline-flex flex-wrap gap-0.5 align-[1px]">
      {ns.map((n) => (
        <a key={n} href={`#src-${n}`} className="rounded-[5px] bg-sun-soft px-1 font-mono text-[9.5px] font-semibold leading-[1.5] text-sun-text no-underline tabular">
          {n}
        </a>
      ))}
    </span>
  )
}

function H2({ children, meta }: { children: ReactNode; meta?: ReactNode }) {
  return (
    <h2 className="mb-2.5 mt-8 flex items-baseline gap-2.5 border-b-2 border-ink pb-1.5 font-display text-[17px] font-extrabold tracking-[-0.02em] text-ink">
      {children}
      {meta && <span className="font-sans text-[11px] font-semibold tracking-normal text-muted">{meta}</span>}
    </h2>
  )
}

// ---------- the document

function Document({ s }: { s: SiteSnapshot }) {
  const notes: Footnotes = { refs: [], index: new Map() }
  const verdict = verdictOf(s)
  const model = buildHouseModel(s.entities, s.findings)
  const attention = attentionRows(s, [...model.markers, ...model.unplaced])
  const sum = checklistSummary(s)
  const prov = provenanceOf(s)
  const decisions = decisionsOf(s)
  const photosUsed = new Set(Object.values(s.answers).flatMap((a) => a.evidence.map((r) => r.evidenceId)).filter((id) => evidenceById(s, id)?.kind === 'photo')).size
  const photosTotal = s.evidence.filter((e) => e.kind === 'photo').length

  const attentionNotes = attention.map((row) => cite(notes, row.finding.evidence))

  return (
    <article className="text-[12.5px] leading-[1.5] text-ink">
      <header className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-2.5 text-[11px] font-semibold text-muted">
          <Logo size={22} />
          ReonSight · site visit report
        </span>
        <span className="text-[11px] font-bold text-coral-text">Draft · not approved</span>
      </header>

      <h1 className="mt-6 font-display text-[28px] font-extrabold leading-[1.05] tracking-[-0.03em]">{s.site.address}</h1>
      <p className="mt-1.5 text-[12px] text-muted">
        Visit {reportDate(s)} · {s.site.visitLabel} · {scopeLabel(s.site.scope)} · revision <span className="tabular">{s.revision}</span>
      </p>

      <section
        aria-label="Verdict"
        className={cn('print-avoid mt-5 rounded-[14px] border-l-4 px-4 py-3', verdict.ready ? 'border-leaf bg-mint' : 'border-coral bg-coral-soft')}
      >
        <p className="font-display text-[17px] font-extrabold tracking-[-0.02em]">
          {verdict.ready ? 'Ready for planning' : 'Not ready for planning yet'}
        </p>
        <p className="mt-0.5 text-[12.5px]">{verdict.reason}</p>
      </section>

      <dl className="print-avoid mt-4 grid grid-cols-4 divide-x divide-line rounded-[14px] border border-line">
        {[
          ['Answered', `${sum.answered} of ${sum.applicable}`],
          ['Citations', `${prov.citations}`],
          ['Photos used', `${photosUsed} of ${photosTotal}`],
          ['Held back for a person', `${prov.heldBack}`],
        ].map(([k, v]) => (
          <div key={k} className="px-3.5 py-2.5">
            <dt className="text-[10.5px] font-semibold text-muted">{k}</dt>
            <dd className="m-0 font-display text-[18px] font-extrabold tabular">{v}</dd>
          </div>
        ))}
      </dl>

      <figure className="print-avoid m-0 mt-4 overflow-hidden rounded-[14px] border border-line bg-[linear-gradient(180deg,var(--color-sky-soft),var(--color-surface))]">
        {/* The drawing takes its height from its width (aspect 1.36), so the width sets the band's height. */}
        <div className="flex justify-center pt-3">
          <IsoHouse model={model} size="card" backdrop={false} footer={false} className="w-[340px] print:w-[250px]" />
        </div>
        <figcaption className="border-t border-line bg-surface px-3.5 py-1.5 text-[10.5px] font-semibold text-muted">
          Schematic · not to scale · {s.entities.length} components from the visit evidence
        </figcaption>
      </figure>

      <H2 meta="ranked by who acts">Needs attention</H2>
      {attention.length === 0 ? (
        <p className="text-muted">Nothing open.</p>
      ) : (
        <ol className="m-0 list-none p-0">
          {attention.map((row, i) => {
            const img = row.finding.evidence.map((r) => refImage(s, r)).find(Boolean)
            return (
              <li key={row.finding.id} className="print-avoid grid grid-cols-[22px_44px_1fr_auto] items-center gap-3 border-b border-line py-2 last:border-0">
                <FindingBadge row={row} className="size-5.5 text-[11px]" />
                {img ? (
                  <img src={img} alt="" className="h-[33px] w-[44px] rounded-[6px] object-cover" />
                ) : (
                  <span aria-hidden className="h-[33px] w-[44px] rounded-[6px] bg-sand" />
                )}
                <span className="min-w-0">
                  <span className="block font-semibold">
                    {row.finding.title}
                    <Notes ns={attentionNotes[i]} />
                  </span>
                  <span className="block text-[11.5px] text-muted">{row.detail}</span>
                </span>
                <span className={cn('whitespace-nowrap text-[11px] font-bold', row.finding.blocksReadiness ? 'text-coral-text' : 'text-muted')}>
                  {row.finding.blocksReadiness ? 'Blocks planning · ' : ''}
                  {row.actor}
                </span>
              </li>
            )
          })}
        </ol>
      )}

      <div className="print-break" />
      <H2 meta={`${sum.answered} of ${sum.applicable} applicable answered${sum.everyAnswerCited ? ' · every answer cited' : ''}`}>Checklist</H2>
      {sum.segments.map((seg) => {
        const found = segmentItems(s, seg.id)
        if (!found) return null
        return (
          <section key={seg.id} className="mt-4 first-of-type:mt-0">
            <h3 className="print-avoid flex items-baseline justify-between text-[12px] font-bold">
              <span>
                {blockShort(seg.block)} · {segmentShort(seg.name)}
              </span>
              <span className="text-[11px] font-semibold text-muted tabular">
                {seg.answered} of {seg.applicable}
              </span>
            </h3>
            <table className="mt-1 w-full border-collapse text-left">
              <thead className="sr-only">
                <tr>
                  <th>Item</th>
                  <th>Answer</th>
                </tr>
              </thead>
              <tbody>
                {found.items.map((item) => {
                  const a = s.answers[item.id]
                  const v = valueText(s, item.id, a?.value)
                  const ns = cite(notes, a?.evidence ?? [])
                  return (
                    <tr key={item.id} className="print-avoid border-t border-line align-top">
                      <td className="w-[44%] py-1.5 pr-4 text-[11.5px] text-muted">{itemTitle(s, item.id)}</td>
                      <td className="py-1.5">
                        {a?.status !== 'filled' && <StatusChip status={!a ? 'missing' : a.status} className="mr-1.5 px-2 py-0 text-[10px]" />}
                        <span className={cn(v ? 'font-medium text-ink' : 'text-muted')}>{v ?? a?.nextStep ?? 'No answer'}</span>
                        <Notes ns={ns} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )
      })}

      <H2>Decided by a person</H2>
      {decisions.length === 0 ? (
        <p className="text-muted">Nothing yet. Every answer in this draft is the assistant’s until a person accepts or corrects it.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {decisions.map((d) => (
            <li key={d.id} className="print-avoid flex justify-between gap-4 border-b border-line py-1.5">
              <span>
                <span className="font-semibold">{d.title}</span> <span className="text-muted">· {d.detail}</span>
              </span>
              <span className="text-muted tabular">{decisionTime(d)}</span>
            </li>
          ))}
        </ul>
      )}

      <H2>How we know</H2>
      <p className="print-avoid">
        <span className="tabular">{prov.photos}</span> photos and <span className="tabular">{prov.stills}</span> clip stills became{' '}
        <span className="tabular">{prov.facts}</span> facts about <span className="tabular">{s.entities.length}</span> components and{' '}
        <span className="tabular">{prov.answers}</span> answers with <span className="tabular">{prov.citations}</span> citations. The Skeptic held back{' '}
        <span className="tabular">{prov.heldBack}</span> answers for a person because sources disagree or the call needs a person.
      </p>

      <H2 meta={`${notes.refs.length} sources`}>Sources</H2>
      <ol className="m-0 list-none columns-2 gap-6 p-0 text-[10.5px] leading-snug">
        {notes.refs.map((r, i) => {
          const ev = evidenceById(s, r.evidenceId)
          const seg = segmentOf(s, r)
          const text = r.quote ?? seg?.text ?? r.note ?? ev?.label ?? r.evidenceId
          return (
            <li key={i} id={`src-${i + 1}`} className="mb-1 grid break-inside-avoid grid-cols-[22px_1fr] gap-1">
              <span className="font-mono font-semibold text-sun-text tabular">{i + 1}</span>
              <span>
                <span className="font-semibold">{citeLabel(s, r)}</span>
                {seg && <span className="text-muted"> · {seg.role === 'unknown' ? 'speaker' : seg.role}</span>}
                {' — '}
                <span className={cn(r.sourceKind === 'said' && 'italic')}>{r.sourceKind === 'said' ? `“${text}”` : text}</span>
              </span>
            </li>
          )
        })}
      </ol>

      <footer className="mt-8 border-t border-line pt-2.5 text-[10px] text-muted">
        {shortName(s.site.name)} · revision {s.revision} · A schematic or a filled answer is not proof of compliance; a person approves the handover.
      </footer>
    </article>
  )
}

/** R2 inspection document for A4 print (decision 5: print CSS, `window.print()`), plus the JSON data export. */
export function PrintReportPage() {
  const { siteId = '' } = useParams()
  const { data: s, isLoading, isError, refetch } = useSnapshot(siteId)
  const exporter = useExport(siteId)
  const [exportError, setExportError] = useState<string | null>(null)

  async function exportData() {
    setExportError(null)
    try {
      const blob = await exporter.mutateAsync()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `reonsight-${siteId}-r${s?.revision ?? 0}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed.')
    }
  }

  return (
    <main className="min-h-screen bg-sand print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b border-line bg-bg/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1000px] items-center gap-3 px-6">
          <Link
            to={`/sites/${siteId}`}
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] font-semibold text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft aria-hidden className="size-4" strokeWidth={2.4} />
            Back to the report
          </Link>
          <span className="mx-auto hidden truncate text-[13px] font-semibold text-ink md:block">
            {s ? `${shortName(s.site.name)} · draft report` : ''}
          </span>
          {exportError && <span role="alert" className="text-[12px] font-semibold text-coral-text">{exportError}</span>}
          <Button variant="quiet" size="sm" onClick={exportData} disabled={!s || exporter.isPending}>
            <Download aria-hidden className="size-4" strokeWidth={2.4} />
            {exporter.isPending ? 'Preparing…' : 'Export data'}
          </Button>
          <Button variant="sun" size="sm" onClick={() => window.print()} disabled={!s}>
            <Printer aria-hidden className="size-4" strokeWidth={2.4} />
            Print or save as PDF
          </Button>
        </div>
      </div>

      <div className="mx-auto max-w-[1000px] px-6 py-10 print:max-w-none print:p-0">
        <div className="mx-auto w-full max-w-[794px] rounded-[6px] bg-surface px-[56px] py-[60px] shadow-float [print-color-adjust:exact] print:max-w-none print:rounded-none print:p-0 print:shadow-none">
          {isLoading && (
            <div aria-busy className="space-y-3">
              <div className="skeleton h-8 w-2/3" />
              <div className="skeleton h-20" />
              <div className="skeleton h-56" />
            </div>
          )}
          {isError && (
            <div role="alert" className="text-[14px]">
              <p className="font-semibold">The report could not be loaded.</p>
              <Button variant="quiet" size="sm" className="mt-3" onClick={() => refetch()}>Try again</Button>
            </div>
          )}
          {s && <Document s={s} />}
        </div>
      </div>
    </main>
  )
}
