import { useCallback, useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { useNavigate, useSearchParams } from 'react-router'
import type { Finding, SiteSnapshot } from '@/api/types'
import { Button } from '@/components/Button'
import { EvidenceDrawer } from '../evidence-drawer/EvidenceDrawer'
import { useEvidenceDrawer } from '../evidence-drawer/useEvidenceDrawer'
import { FlowLayout } from '../FlowLayout'
import { FooterLink } from '../FooterLink'
import { stepPath } from '../steps'
import { FindingCard } from './FindingCard'
import { closedFindings, orderOpenFindings, reviewLead } from './order'

const BEAT_MS = 1100

const CLOSED_LABELS: Record<Finding['state'], string> = {
  open: 'Open',
  accepted: 'Confirmed',
  dismissed: 'Dismissed',
  resolved: 'Closed by new evidence',
}

type Outcome = { id: string; text: string; position: number }

/** Step 3: one finding at a time, blockers first. The index lives in the URL (`?f=`). */
export function ReviewStep({ snapshot }: { snapshot: SiteSnapshot }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const reducedMotion = useReducedMotion()
  const drawer = useEvidenceDrawer()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [showClosed, setShowClosed] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const shownId = useRef<string | null>(null)

  const siteId = snapshot.site.id
  const open = orderOpenFindings(snapshot)
  const closed = closedFindings(snapshot)
  const requested = params.get('f')
  const deciding = outcome ? snapshot.findings.find((f) => f.id === outcome.id) : undefined
  const current = deciding && requested === deciding.id ? deciding : (open.find((f) => f.id === requested) ?? open[0])
  const activeOutcome = outcome && current?.id === outcome.id ? outcome : null
  const index = current ? open.findIndex((f) => f.id === current.id) : -1
  // The neighbour that takes the decided finding's place, whether or not the snapshot has closed it yet.
  const rest = outcome ? open.filter((f) => f.id !== outcome.id) : open
  const outcomeNextId = outcome ? (rest[outcome.position] ?? rest[0])?.id ?? null : null
  // "I don't know" saves an answer but leaves the finding open: only a closed finding moves on by itself.
  const closedNow = Boolean(deciding && deciding.state !== 'open')

  const pointAt = useCallback(
    (id: string | null) =>
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous)
          if (id) next.set('f', id)
          else next.delete('f')
          return next
        },
        { replace: true },
      ),
    [setParams],
  )
  const goTo = useCallback(
    (id: string | null) => {
      setOutcome(null)
      pointAt(id)
    },
    [pointAt],
  )

  // After a decision: hold the one-line outcome for a beat, then move on. Reduced motion never auto-advances.
  useEffect(() => {
    if (!activeOutcome || reducedMotion || !closedNow) return
    const timer = setTimeout(() => goTo(outcomeNextId), BEAT_MS)
    return () => clearTimeout(timer)
  }, [activeOutcome, reducedMotion, closedNow, outcomeNextId, goTo])

  // A card that took focus with it when it went away (decision, Previous) hands focus to the next title.
  useEffect(() => {
    const previous = shownId.current
    shownId.current = current?.id ?? null
    if (!previous || !current || previous === current.id) return
    const active = document.activeElement
    if (active && active !== document.body) return
    bodyRef.current?.querySelector<HTMLElement>('[data-finding-title]')?.focus()
  }, [current?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const previousId = index > 0 ? open[index - 1].id : null
  const nextId = activeOutcome ? outcomeNextId : index >= 0 && index < open.length - 1 ? open[index + 1].id : null

  // ←/→ move between findings unless the user is typing or the drawer is open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || drawer.current) return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      if (event.key === 'ArrowLeft' && previousId && !activeOutcome) goTo(previousId)
      if (event.key === 'ArrowRight' && nextId) goTo(nextId)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [previousId, nextId, activeOutcome, drawer, goTo])

  const decided = (finding: Finding, text: string) => {
    const position = open.findIndex((f) => f.id === finding.id)
    // The URL may not name this finding yet (first card of a fresh visit); pin it so the outcome line stays on screen.
    pointAt(finding.id)
    setOutcome({ id: finding.id, text, position })
  }

  const finished = !current || (activeOutcome !== null && outcomeNextId === null && open.every((f) => f.id === current.id))
  // One blue primary per screen: the card's own action while it is undecided, the footer once it was decided.
  const decidedNow = !current || activeOutcome !== null
  const toChecklist = () => navigate(stepPath(siteId, 'checklist'))

  return (
    <FlowLayout
      snapshot={snapshot}
      step="review"
      title="Check what the copilot found"
      lead={reviewLead(open)}
      back={<FooterLink to={stepPath(siteId, 'analyse')}>← Back to analyse</FooterLink>}
      primary={
        finished || (!nextId && !activeOutcome) ? (
          <Button variant={decidedNow ? 'primary' : 'secondary'} size="lg" onClick={toChecklist}>
            Continue to checklist →
          </Button>
        ) : (
          <Button variant={decidedNow ? 'primary' : 'secondary'} size="lg" onClick={() => goTo(nextId)}>
            Next →
          </Button>
        )
      }
    >
      {current ? (
        <div ref={bodyRef} className="space-y-3">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span aria-live="polite" className="tabular">
              {activeOutcome ? 'Decided' : `${index + 1} of ${open.length}`}
            </span>
            {previousId && !activeOutcome && (
              <Button variant="link" className="text-muted-foreground hover:text-foreground" onClick={() => goTo(previousId)}>
                ← Previous
              </Button>
            )}
          </div>
          <FindingCard
            key={current.id}
            snapshot={snapshot}
            finding={current}
            outcome={activeOutcome?.text}
            onDecided={(text) => decided(current, text)}
            onOpenEvidence={drawer.open}
          />
        </div>
      ) : (
        <p className="py-6 text-lg text-foreground">
          {snapshot.findings.length === 0 ? 'The copilot found nothing that needs a decision.' : 'Nothing left to decide.'}
        </p>
      )}

      {closed.length > 0 && (
        <div className="mt-8">
          <Button variant="link" aria-expanded={showClosed} onClick={() => setShowClosed((v) => !v)}>
            {showClosed ? 'Hide closed' : `Show ${closed.length} closed`}
          </Button>
          {showClosed && (
            <ul className="mt-3 space-y-3">
              {closed.map((finding) => (
                <li key={finding.id} className="text-[15px]">
                  <span className="text-foreground">{finding.title}</span>
                  <span className="block text-sm text-muted-foreground">
                    {CLOSED_LABELS[finding.state]}
                    {finding.resolution?.note ? ` · ${finding.resolution.note}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <EvidenceDrawer snapshot={snapshot} />
    </FlowLayout>
  )
}
