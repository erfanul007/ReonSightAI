import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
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

type Outcome = { id: string; text: string; nextId: string | null }

/** Step 3: one finding at a time, blockers first. The index lives in the URL (`?f=`). */
export function ReviewStep({ snapshot }: { snapshot: SiteSnapshot }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const reducedMotion = useReducedMotion()
  const drawer = useEvidenceDrawer()
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [showClosed, setShowClosed] = useState(false)

  const siteId = snapshot.site.id
  const open = orderOpenFindings(snapshot)
  const closed = closedFindings(snapshot)
  const requested = params.get('f')
  const deciding = outcome ? snapshot.findings.find((f) => f.id === outcome.id) : undefined
  const current = deciding && requested === deciding.id ? deciding : (open.find((f) => f.id === requested) ?? open[0])
  const activeOutcome = outcome && current?.id === outcome.id ? outcome : null
  const index = current ? open.findIndex((f) => f.id === current.id) : -1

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
    if (!activeOutcome || reducedMotion) return
    const timer = setTimeout(() => goTo(activeOutcome.nextId), BEAT_MS)
    return () => clearTimeout(timer)
  }, [activeOutcome, reducedMotion, goTo])

  const previousId = index > 0 ? open[index - 1].id : null
  const nextId = activeOutcome ? activeOutcome.nextId : index >= 0 && index < open.length - 1 ? open[index + 1].id : null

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
    const rest = open.filter((f) => f.id !== finding.id)
    const position = open.findIndex((f) => f.id === finding.id)
    // The URL may not name this finding yet (first card of a fresh visit); pin it so the outcome line stays on screen.
    pointAt(finding.id)
    setOutcome({ id: finding.id, text, nextId: (rest[position] ?? rest[0])?.id ?? null })
  }

  const finished = !current || (activeOutcome !== null && activeOutcome.nextId === null && open.every((f) => f.id === current.id))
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
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span aria-live="polite" className="tabular">
              {activeOutcome ? 'Decided' : `${index + 1} of ${open.length}`}
            </span>
            <span className="-mr-2 flex items-center">
              <IconStep label="Previous finding" disabled={!previousId || Boolean(activeOutcome)} onClick={() => previousId && goTo(previousId)}>
                <ChevronLeft className="size-4" aria-hidden />
              </IconStep>
              <IconStep label="Next finding" disabled={!nextId} onClick={() => nextId && goTo(nextId)}>
                <ChevronRight className="size-4" aria-hidden />
              </IconStep>
            </span>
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

function IconStep({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-background hover:text-foreground disabled:opacity-30"
    >
      {children}
    </button>
  )
}
