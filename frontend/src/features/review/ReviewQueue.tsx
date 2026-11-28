import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { AreaId, Clarification, Finding, SiteSnapshot } from '@/api/types'
import { SeverityBadge } from '@/components/SeverityBadge'
import { AREA_LABELS } from '@/features/checklist/checklistHelpers'
import { useWorkspaceState } from '@/lib/selection'
import { FindingCard } from './FindingCard'

type PriorityTier = {
  id: 'blockers' | 'professional' | 'missing'
  title: string
  description: string
  findings: Finding[]
}

const AREA_ORDER: AreaId[] = ['roof', 'electrical', 'heating', 'outdoor', 'requirements', 'overview']

function groupByArea(list: Finding[]): { area: AreaId; findings: Finding[] }[] {
  const byArea = new Map<AreaId, Finding[]>()
  for (const f of list) {
    const arr = byArea.get(f.area) ?? []
    arr.push(f)
    byArea.set(f.area, arr)
  }
  return AREA_ORDER.filter((a) => byArea.has(a)).map((a) => ({
    area: a,
    findings: byArea.get(a) ?? [],
  }))
}

export function ReviewQueue({ snapshot }: { snapshot: SiteSnapshot }) {
  const { area, setArea } = useWorkspaceState()
  const [showClosed, setShowClosed] = useState(false)

  const evidenceById = useMemo(
    () => new Map(snapshot.evidence.map((e) => [e.id, e])),
    [snapshot.evidence],
  )

  const clarificationsByFindingId = useMemo(() => {
    const map = new Map<string, Clarification[]>()
    for (const c of snapshot.clarifications) {
      if (!c.findingId) continue
      const arr = map.get(c.findingId) ?? []
      arr.push(c)
      map.set(c.findingId, arr)
    }
    return map
  }, [snapshot.clarifications])

  const openFindings = useMemo(
    () =>
      snapshot.findings.filter(
        (f) => f.state === 'open' && (area === 'overview' || f.area === area),
      ),
    [snapshot.findings, area],
  )

  const closedFindings = useMemo(
    () =>
      snapshot.findings.filter(
        (f) => f.state !== 'open' && (area === 'overview' || f.area === area),
      ),
    [snapshot.findings, area],
  )

  const tiers: PriorityTier[] = useMemo(() => {
    const blockers = openFindings.filter((f) => f.blocksReadiness)
    const professional = openFindings.filter((f) => !f.blocksReadiness && f.kind !== 'gap')
    const missing = openFindings.filter((f) => !f.blocksReadiness && f.kind === 'gap')
    return [
      {
        id: 'blockers',
        title: 'Planning blockers',
        description: 'Must be resolved before handover can be approved.',
        findings: blockers,
      },
      {
        id: 'professional',
        title: 'Professional review',
        description: 'Uncertainties, risks, or photo quality checks for a consultant or planner.',
        findings: professional,
      },
      {
        id: 'missing',
        title: 'Missing information',
        description: 'Gaps that can be filled by the consultant or requested from the homeowner.',
        findings: missing,
      },
    ]
  }, [openFindings])

  const activeAreaLabel = AREA_LABELS[(area as AreaId) ?? 'overview'] ?? area

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Review queue</h1>
          <p className="text-xs text-muted-foreground tabular">
            {openFindings.length} open {openFindings.length === 1 ? 'action' : 'actions'} ·{' '}
            {tiers[0].findings.length} planning{' '}
            {tiers[0].findings.length === 1 ? 'blocker' : 'blockers'}
          </p>
        </div>
      </div>

      {area !== 'overview' && (
        <div className="flex items-center justify-between rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs">
          <span className="font-medium text-foreground">
            Showing area: <span className="text-primary">{activeAreaLabel}</span>
          </span>
          <button
            type="button"
            onClick={() => setArea('overview')}
            className="font-medium text-primary hover:underline"
          >
            Show all areas
          </button>
        </div>
      )}

      {openFindings.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-muted-foreground">
          No open findings{area !== 'overview' ? ` in ${activeAreaLabel}` : ''}.
        </div>
      ) : (
        <div className="space-y-6">
          {tiers
            .filter((t) => t.findings.length > 0)
            .map((tier) => {
              const areaGroups = groupByArea(tier.findings)
              return (
                <section key={tier.id} className="space-y-3" aria-labelledby={`tier-${tier.id}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-1.5">
                    <div>
                      <h2 id={`tier-${tier.id}`} className="text-sm font-semibold text-foreground">
                        {tier.title}
                      </h2>
                      <p className="text-xs text-muted-foreground">{tier.description}</p>
                    </div>
                    <span className="tabular rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-muted-foreground border border-border">
                      {tier.findings.length}
                    </span>
                  </div>

                  <div className="space-y-4">
                    {areaGroups.map((group) => (
                      <div key={group.area} className="space-y-2.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {AREA_LABELS[group.area]}
                        </h3>
                        <div className="space-y-3">
                          {group.findings.map((finding) => {
                            const linkedItemId = finding.itemIds[0]
                            const itemReason = linkedItemId
                              ? snapshot.answers[linkedItemId]?.reason
                              : undefined
                            return (
                              <FindingCard
                                key={finding.id}
                                siteId={snapshot.site.id}
                                finding={finding}
                                evidenceById={evidenceById}
                                linkedClarifications={clarificationsByFindingId.get(finding.id) ?? []}
                                itemReason={itemReason}
                                onBlockerAccepted={() => setShowClosed(true)}
                              />
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )
            })}
        </div>
      )}

      {/* Collapsed Closed section */}
      <section className="rounded-xl border border-border bg-surface">
        <button
          type="button"
          aria-expanded={showClosed}
          onClick={() => setShowClosed((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-background/60"
        >
          <span className="flex items-center gap-2">
            {showClosed ? (
              <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
            ) : (
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            )}
            Closed
          </span>
          <span className="tabular text-xs text-muted-foreground">{closedFindings.length}</span>
        </button>

        {showClosed && (
          <div className="space-y-2.5 border-t border-border p-4">
            {closedFindings.length === 0 ? (
              <p className="text-xs text-muted-foreground">No closed findings yet.</p>
            ) : (
              closedFindings.map((f) => (
                <div
                  key={f.id}
                  className="rounded-lg border border-border bg-background/60 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <SeverityBadge severity={f.severity} />
                      <span className="font-medium text-foreground">{f.title}</span>
                    </div>
                    <span className="rounded-full border border-border bg-surface px-2 py-0.5 font-medium capitalize text-muted-foreground">
                      {f.state}
                    </span>
                  </div>
                  {f.resolution ? (
                    <p className="mt-1.5 text-muted-foreground">
                      {f.resolution.by === 'professional' && f.state !== 'dismissed'
                        ? 'Resolved by professional · '
                        : `Resolution (${f.resolution.by}, ${new Date(f.resolution.at).toLocaleString()}): `}
                      <span className="text-foreground">{f.resolution.note || 'Confirmed'}</span>
                    </p>
                  ) : (
                    <p className="mt-1.5 text-muted-foreground">Closed as {f.state}.</p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  )
}
