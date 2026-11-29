// R2 inspection document (ui-ux/canvas/report.html): a paper page on the desk, rails beside it on screen; A4 in print.
// "Export PDF" is the browser's print (Decision 5).
import { useMemo } from 'react'
import { Link, useParams } from 'react-router'
import { useSnapshot } from '@/api/hooks'
import type { EvidenceRef, SiteSnapshot } from '@/api/types'
import { Button, citeLabel, Logo } from '@/components/ui'
import { IsoHouse } from '@/features/house'
import { cn, formatTime, SCOPE_LABEL } from '@/lib/utils'
import { kindLabel, ReportSkeleton, useHouseModel } from './Report'
import { answerText, reportModel, verdictLine, WHO_LABEL, type AttentionRow } from './reportModel'

const PRINT_CSS = `@page { size: A4; margin: 14mm; }
@media print { html, body, #root { background: #fff !important; height: auto; } .doc-break { break-inside: avoid; }
  * { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }`

const SECTIONS = [['verdict', 'Verdict'], ['attention', 'Needs attention'], ['checklist', 'Checklist'], ['how', 'How we know']]

export function ReportPrintPage() {
  const { siteId = '' } = useParams()
  const query = useSnapshot(siteId)
  return (
    <main className="min-h-full bg-[#E9E1D2] lg:grid lg:grid-cols-[200px_minmax(0,210mm)_200px] lg:justify-center print:block print:bg-surface">
      <style>{PRINT_CSS}</style>
      <nav aria-label="Report" className="flex flex-wrap items-center gap-2 p-4 text-[13px] lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-1 lg:px-[18px] lg:py-[26px] print:hidden">
        <Logo className="mb-4 max-lg:hidden" markClassName="size-8" />
        <Link to={`/sites/${encodeURIComponent(siteId)}?view=report`}
          className="rounded-[9px] px-2.5 py-1.5 font-semibold text-ink underline decoration-sun decoration-2 underline-offset-4 lg:mb-3">
          Back to the report
        </Link>
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="rounded-[9px] px-2.5 py-1.5 font-medium text-muted hover:bg-surface hover:text-ink max-lg:hidden">{label}</a>
        ))}
        <Button variant="sun" className="ml-auto lg:mt-auto lg:ml-0" onClick={() => window.print()} disabled={!query.data}>Print</Button>
      </nav>
      <div className="bg-[#FFFDF8] px-6 py-8 shadow-[0_20px_50px_-20px_rgb(60_40_0/35%)] sm:px-[52px] sm:py-10 lg:mt-[22px] print:m-0 print:p-0 print:shadow-none">
        {query.isPending ? <ReportSkeleton /> : query.isError ? (
          <p role="alert" className="text-sm">I can't load this report right now. Nothing changed; reload to try again.</p>
        ) : <ReportDocument snapshot={query.data} />}
      </div>
      {query.data && <OnThisPage snapshot={query.data} />}
    </main>
  )
}

/** Every evidence reference behind a shown answer. */
const citations = (s: SiteSnapshot) => Object.values(s.answers).filter((a) => a.applicability === 'shown').flatMap((a) => a.evidence)

function OnThisPage({ snapshot: s }: { snapshot: SiteSnapshot }) {
  const refs = citations(s)
  const photos = s.evidence.filter((e) => e.kind === 'photo')
  const used = new Set(refs.map((r) => r.evidenceId))
  const rows: [string, string][] = [
    ['Answered', String(s.readiness.answered)],
    ['Citations', String(refs.length)],
    ['Photos used', `${photos.filter((p) => used.has(p.id)).length} of ${photos.length}`],
  ]
  return (
    <aside aria-label="On this page" className="hidden px-[18px] pt-[30px] text-[13px] lg:block print:hidden">
      <p className="text-xs text-muted">On this page</p>
      {rows.map(([k, v]) => (
        <p key={k} className="flex justify-between gap-2.5 border-t border-line py-[7px] first-of-type:border-t-0">{k}<b className="tabular">{v}</b></p>
      ))}
    </aside>
  )
}

/** R2 `.fn`: a short source code as a superscript chip ("photo-23", "10:53"); the full citation is its title. */
function Footnote({ r }: { r: EvidenceRef }) {
  return (
    <sup title={citeLabel(r)} className="ml-0.5 rounded-[5px] bg-sun px-1 font-mono text-[10px] font-bold whitespace-nowrap text-ink">
      {r.tSeconds !== undefined ? formatTime(r.tSeconds) : r.evidenceId}
    </sup>
  )
}
const uniqueRefs = (refs: EvidenceRef[]) => {
  const seen = new Set<string>()
  return refs.filter((r) => {
    const k = r.tSeconds !== undefined ? formatTime(r.tSeconds) : r.evidenceId
    return !seen.has(k) && !!seen.add(k)
  })
}

// R2 `.att` colours, as on the report.
const N_TONE = (r: AttentionRow) => (r.blocks ? 'bg-coral text-white' : r.who === 'homeowner' ? 'bg-sky text-white' : r.who === 'planner' ? 'bg-stone text-white' : 'bg-sun text-ink')
const WHO_TONE = (r: AttentionRow) => (r.blocks ? 'bg-coral-soft text-coral-text' : r.who === 'homeowner' ? 'bg-sky-soft text-sky' : r.who === 'planner' ? 'bg-sand text-muted' : 'bg-sun-soft text-sun-text')

export function ReportDocument({ snapshot: s }: { snapshot: SiteSnapshot }) {
  const m = useMemo(() => reportModel(s), [s])
  const house = useHouseModel(s)
  const h = 'mt-[22px] mb-2 flex scroll-mt-4 items-baseline gap-2 font-display text-[17px]'
  const sub = 'font-sans text-[11px] font-bold tracking-normal text-muted'
  const first = m.attention.find((r) => r.blocks)
  return (
    <article className="text-[13px] text-ink">
      <div className="flex justify-between gap-3 text-xs text-muted">
        <span>ReonSight AI · site visit report</span><span>Revision {s.revision}</span>
      </div>
      <h1 className="mt-3.5 font-display text-[30px] leading-[1.05] tracking-[-0.02em]">{s.site.name}</h1>
      <p className="mt-1.5 flex flex-wrap gap-x-3.5 text-[12.5px] text-muted">
        {[s.site.address, s.site.visitLabel, s.site.scope.map((k) => SCOPE_LABEL[k]).join(', ')].filter(Boolean).map((t) => <span key={t}>{t}</span>)}
      </p>

      <section id="verdict" className={cn('doc-break mt-[18px] scroll-mt-4 rounded-[4px_14px_14px_4px] border-l-[5px] px-4 py-3.5 text-[13.5px]',
        m.verdict.ready ? 'border-leaf bg-mint' : 'border-coral bg-[#FFF3EE]')}>
        <p className="font-display text-[19px]">
          <span data-testid="verdict">{m.verdict.word}</span>{' '}
          {m.verdict.ready ? 'Ready for planning.' : 'Not ready for planning yet.'}
        </p>
        <p>
          {verdictLine(m.verdict)}{first && <>. First: {first.what}{first.booked ? ' (booked, still blocks)' : ''}</>}.{' '}
          {s.readiness.answered} of {s.readiness.applicable} applicable answered.
        </p>
      </section>

      <IsoHouse model={house} compact className="doc-break mx-auto mt-4 w-full max-w-[120mm]" />

      <h2 id="attention" className={h}>Needs attention <span className={sub}>ranked by who acts</span></h2>
      {m.attention.length ? (
        <ol className="grid">
          {m.attention.map((r, i) => (
            <li key={r.key} className="doc-break grid grid-cols-[26px_1fr_auto] items-center gap-3 border-t border-line py-2 first:border-t-0">
              <span className={cn('grid size-[26px] place-items-center rounded-lg font-display text-xs', N_TONE(r))}>{i + 1}</span>
              <div className="min-w-0">
                <b className="block font-semibold">{r.what}</b>
                <small className="text-xs text-muted">{r.booked && 'Booked, still blocks · '}{r.detail}</small>
              </div>
              <span className={cn('rounded-full px-2.5 py-[3px] text-[11.5px] font-bold whitespace-nowrap', WHO_TONE(r))}>{WHO_LABEL[r.who]}</span>
            </li>
          ))}
        </ol>
      ) : <p>Nothing needs attention.</p>}

      <h2 id="checklist" className={h}>Checklist <span className={sub}>{s.readiness.answered} of {s.readiness.applicable} applicable answered · sources as footnotes</span></h2>
      {s.checklist.blocks.map((b, bi) => {
        const rows = b.segments.flatMap((seg) => seg.items.flatMap((i) => {
          const a = s.answers[i.id]
          return a && a.applicability === 'shown' && 'title' in i ? [{ seg: seg.name, id: i.id, title: i.title, a }] : []
        }))
        if (!rows.length) return null
        const bar = m.bars[bi]
        return (
          <section key={`${bi}-${b.name}`} className="mt-3">
            <h3 className="flex items-baseline gap-2 font-display text-[15px]">{bar.name} <span className={cn(sub, 'tabular')}>{bar.answered} of {bar.applicable} answered</span></h3>
            <table className="mt-1 w-full border-collapse text-left">
              <tbody>
                {rows.map((r) => {
                  const text = answerText(s, r.id)
                  return (
                    <tr key={r.id} className="doc-break border-t border-line align-top">
                      <td className="w-1/2 px-1.5 py-2">{r.title}<small className="block text-[11.5px] text-muted">{r.seg}</small></td>
                      <td className={cn('px-1.5 py-2 text-right font-semibold', text === 'Missing' && 'text-sun-text')}>
                        {text}
                        {uniqueRefs(r.a.evidence).map((e) => <Footnote key={`${e.evidenceId}-${e.tSeconds ?? ''}`} r={e} />)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        )
      })}

      <h2 id="how" className={h}>How we know</h2>
      <p>
        {m.provenance.byKind.map(([k, n]) => `${n} ${kindLabel(k, n)}`).join(' · ')} · {m.provenance.facts} facts noticed ·{' '}
        {s.readiness.answered} answers
      </p>
      <p className="text-muted">From the professional: {m.provenance.professional} · from the homeowner: {m.provenance.homeowner}</p>
    </article>
  )
}
