import { useId, useState } from 'react'
import type { Evidence, EvidenceRef, Finding, SiteSnapshot } from '@/api/types'
import { formatTime } from '@/lib/utils'
import { findSegment, nearestStill, speakerLine, stillCaption } from '../evidence-drawer/evidenceView'
import type { EvidenceTarget } from '../evidence-drawer/useEvidenceDrawer'

type Cited = { cite: EvidenceRef; evidence: Evidence }
type Visual = Cited
type Quote = Cited

// One picture and up to two quotes keep a card readable; the rest is one link away.
const MAX_VISUALS = 1
const MAX_QUOTES = 2

const refKey = (ref: EvidenceRef) => `${ref.evidenceId}:${ref.tSeconds ?? ''}:${ref.segmentIndex ?? ''}`

/** What a finding rests on: the photo or video still, and the exact words. Each opens the evidence drawer. */
export function FindingEvidence({
  snapshot,
  finding,
  onOpen,
}: {
  snapshot: SiteSnapshot
  finding: Finding
  onOpen: (target: EvidenceTarget) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const byId = new Map(snapshot.evidence.map((entry) => [entry.id, entry]))
  const visuals: (Cited & { key: string })[] = []
  const quotes: (Cited & { key: string })[] = []
  const seen = new Set<string>()
  for (const ref of finding.evidence) {
    const evidence = byId.get(ref.evidenceId)
    const key = refKey(ref)
    if (!evidence || seen.has(key)) continue
    seen.add(key)
    ;(evidence.kind === 'photo' || evidence.kind === 'video' ? visuals : quotes).push({ key, cite: ref, evidence })
  }
  const shownVisuals = visuals.slice(0, MAX_VISUALS)
  const shownQuotes = quotes.slice(0, MAX_QUOTES)
  const hidden = [...visuals.slice(MAX_VISUALS), ...quotes.slice(MAX_QUOTES)]

  if (visuals.length + quotes.length === 0) {
    return <p className="text-[15px] text-muted-foreground">No evidence is linked to this finding.</p>
  }

  return (
    <div className="space-y-3">
      <div className={shownVisuals.length > 0 && shownQuotes.length > 0 ? 'grid gap-5 sm:grid-cols-2' : 'space-y-4'}>
        {shownVisuals.length > 0 && (
          <div className="space-y-4">
            {shownVisuals.map((visual) => (
              <VisualItem key={visual.key} cite={visual.cite} evidence={visual.evidence} onOpen={onOpen} />
            ))}
          </div>
        )}
        {shownQuotes.length > 0 && (
          <div className="space-y-4">
            {shownQuotes.map((quote) => (
              <QuoteItem key={quote.key} cite={quote.cite} evidence={quote.evidence} onOpen={onOpen} />
            ))}
          </div>
        )}
      </div>
      {hidden.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((value) => !value)}
            className="text-sm text-primary underline-offset-4 hover:underline"
          >
            {expanded ? 'Fewer sources' : hidden.length === 1 ? 'One more source' : `${hidden.length} more sources`}
          </button>
          {expanded && (
            <ul id={listId} aria-label="More sources" className="mt-2 space-y-2">
              {hidden.map((source) => (
                <li key={source.key}>
                  <OtherSource cite={source.cite} evidence={source.evidence} onOpen={onOpen} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** A remaining citation as one plain line; it opens the drawer at its own time or line. */
function OtherSource({ cite, evidence, onOpen }: Cited & { onOpen: (target: EvidenceTarget) => void }) {
  const segment = findSegment(evidence, cite.segmentIndex)?.segment
  const where = segment ? speakerLine(segment) : cite.tSeconds != null ? `at ${formatTime(cite.tSeconds)}` : ''
  return (
    <button
      type="button"
      onClick={() => onOpen({ id: evidence.id, t: cite.tSeconds, seg: cite.segmentIndex })}
      className="block w-full text-left text-sm text-foreground underline-offset-4 hover:underline"
    >
      {evidence.label}
      {where && <span className="text-muted-foreground tabular"> · {where}</span>}
    </button>
  )
}

function VisualItem({ cite, evidence, onOpen }: Visual & { onOpen: (target: EvidenceTarget) => void }) {
  const still = evidence.kind === 'video' ? nearestStill(evidence, cite.tSeconds) : undefined
  const src = still?.url ?? evidence.url ?? evidence.thumbUrl
  const caption =
    evidence.kind === 'video'
      ? still
        ? stillCaption(still.tSeconds, cite.tSeconds)
        : cite.tSeconds != null
          ? `Video · cited at ${formatTime(cite.tSeconds)}`
          : 'Video'
      : null
  return (
    <button
      type="button"
      onClick={() => onOpen({ id: evidence.id, t: cite.tSeconds })}
      className="group block w-full text-left"
    >
      {src && (
        <img
          src={src}
          alt={evidence.kind === 'video' && still ? `${evidence.label}, still at ${formatTime(still.tSeconds)}` : evidence.label}
          className="h-36 w-full rounded-lg bg-background object-cover transition-opacity group-hover:opacity-90"
        />
      )}
      <span className="mt-1.5 block text-sm text-foreground">{evidence.label}</span>
      {caption && <span className="block text-sm text-muted-foreground tabular">{caption}</span>}
      {cite.note && <span className="block text-sm text-muted-foreground">{cite.note}</span>}
    </button>
  )
}

function QuoteItem({ cite, evidence, onOpen }: Quote & { onOpen: (target: EvidenceTarget) => void }) {
  const segment = findSegment(evidence, cite.segmentIndex)?.segment
  const text = cite.quote ?? segment?.text ?? evidence.text
  const who = segment ? speakerLine(segment) : [evidence.label, evidence.contributor === 'homeowner' ? 'From homeowner' : ''].filter(Boolean).join(' · ')
  return (
    <button
      type="button"
      onClick={() => onOpen({ id: evidence.id, seg: cite.segmentIndex, t: cite.tSeconds })}
      className="block w-full border-l-2 border-border pl-4 text-left hover:border-foreground/40"
    >
      {text && <span className="block text-[15px] leading-relaxed text-foreground">“{text}”</span>}
      <span className="mt-1 block text-sm text-muted-foreground tabular">{who}</span>
      {cite.note && <span className="block text-sm text-muted-foreground">{cite.note}</span>}
    </button>
  )
}
