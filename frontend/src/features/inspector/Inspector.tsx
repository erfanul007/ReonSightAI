import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronRight,
  Eye,
  Film,
  Maximize2,
  MessageSquareQuote,
  MousePointerClick,
  Image as ImageIcon,
  ShieldAlert,
  StickyNote,
  X,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ConfidenceLabel } from '@/components/ConfidenceLabel'
import { EvidenceThumb } from '@/components/EvidenceThumb'
import { SeverityBadge } from '@/components/SeverityBadge'
import { SourceKindLabel } from '@/components/SourceKindLabel'
import { StatusChip } from '@/components/StatusChip'
import type {
  Entity,
  Evidence,
  Finding,
  ItemAnswer,
  SiteSnapshot,
} from '@/api/types'
import type { ChecklistItem } from '@/lib/checklist.types'
import { findChecklistItem, formatAreaLabel, formatZoneLabel, getChecklistItemTitle } from '@/features/workspace/areaMeta'
import { useWorkspaceState } from '@/lib/selection'
import { cn, formatTime } from '@/lib/utils'
import { EvidenceRefButton } from './EvidenceRefButton'
import { PhotoLightbox } from './PhotoLightbox'

const REVIEW_LABELS: Record<ItemAnswer['review'], string> = {
  unreviewed: 'Unreviewed',
  accepted: 'Accepted',
  corrected: 'Corrected',
  rejected: 'Rejected',
  reopened: 'Reopened',
}

const FINDING_STATE_LABELS: Record<Finding['state'], string> = {
  open: 'Open',
  accepted: 'Confirmed',
  dismissed: 'Dismissed',
  resolved: 'Resolved',
}

const ACTOR_LABELS: Record<Finding['actor'], string> = {
  consultant: 'Consultant',
  planner: 'Planner',
  homeowner: 'Homeowner',
}

const ROLE_LABELS = {
  consultant: 'Consultant (inferred)',
  homeowner: 'Homeowner (inferred)',
  unknown: '',
} as const

function renderAnswerValue(
  item: ChecklistItem | undefined,
  answer: ItemAnswer | undefined,
  evidenceList: Evidence[],
  onSelectEvidence: (id: string) => void,
) {
  if (!item) {
    return <p className="text-sm text-muted-foreground">Checklist item details unavailable.</p>
  }

  if (item.type === 'Signature') {
    return (
      <p className="rounded-[var(--radius-input)] border border-border bg-background/60 px-3 py-2 text-xs text-muted-foreground">
        Human signature only ({item.signingPersonType.toLowerCase()}) — never filled automatically.
      </p>
    )
  }

  if (item.type === 'Title' || item.type === 'Description' || item.type === 'PlannedLayout' || item.type === 'Datasheets' || item.type === 'ComponentList' || item.type === 'CircuitPlan') {
    return <p className="text-xs text-muted-foreground">Display-only checklist item.</p>
  }

  const val = answer?.value
  if (!val) {
    return <p className="text-sm text-muted-foreground italic">No answer recorded yet</p>
  }

  if (val.type === 'radio' && item.type === 'Radio') {
    const selected = item.parts.find((p) => p.id === val.partId)
    return (
      <p className="text-sm font-medium text-foreground">
        {selected ? selected.text : <span className="text-muted-foreground italic">No option selected</span>}
      </p>
    )
  }

  if (val.type === 'checkbox' && item.type === 'Checkbox') {
    const selectedParts = item.parts.filter((p) => val.partIds.includes(p.id))
    if (selectedParts.length === 0) {
      return <p className="text-sm text-muted-foreground italic">None selected</p>
    }
    return (
      <ul className="space-y-1">
        {selectedParts.map((p) => (
          <li key={p.id} className="flex items-center gap-2 text-sm font-medium text-foreground">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            {p.text}
          </li>
        ))}
      </ul>
    )
  }

  if (val.type === 'text') {
    return (
      <p className="whitespace-pre-wrap rounded-[var(--radius-input)] border border-border bg-background/60 p-2.5 text-sm text-foreground">
        {val.text || <span className="text-muted-foreground italic">Empty</span>}
      </p>
    )
  }

  if (val.type === 'image' && item.type === 'Image') {
    return (
      <div className="space-y-2.5">
        {item.parts.map((slot) => {
          const evIds = val.slots[slot.id] ?? []
          return (
            <div key={slot.id} className="rounded-[var(--radius-input)] border border-border bg-background/50 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">{slot.title}</span>
                <span className="text-[11px] text-muted-foreground tabular">
                  {evIds.length}/{slot.maxAttachments}
                </span>
              </div>
              {evIds.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {evIds.map((id) => {
                    const ev = evidenceList.find((e) => e.id === id)
                    if (!ev) {
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSelectEvidence(id)}
                          className="rounded border border-border bg-surface px-2 py-1 text-xs text-primary hover:underline"
                        >
                          {id}
                        </button>
                      )
                    }
                    return (
                      <EvidenceThumb
                        key={id}
                        evidence={ev}
                        size="sm"
                        onClick={() => onSelectEvidence(id)}
                        className="hover:border-primary"
                      />
                    )
                  })}
                </div>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">No photo uploaded for this slot</p>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return <p className="text-sm text-muted-foreground">Recorded value</p>
}

function EntityInspector({ entity, snapshot }: { entity: Entity; snapshot: SiteSnapshot }) {
  const { select } = useWorkspaceState()
  const linkedFindings = snapshot.findings.filter((f) => entity.findingIds.includes(f.id))

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
              entity.existing
                ? 'border-border bg-background text-foreground'
                : 'border-primary/30 bg-primary/10 text-primary',
            )}
          >
            {entity.existing ? 'Existing' : 'Candidate'}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatAreaLabel(entity.area)} · {formatZoneLabel(entity.zone)}
          </span>
        </div>
        <h2 className="mt-2 text-base font-semibold text-foreground">{entity.label}</h2>
      </div>

      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Observations</h3>
        {entity.assertions.length === 0 ? (
          <p className="rounded-[var(--radius-input)] border border-dashed border-border bg-background/50 px-3 py-2.5 text-xs text-muted-foreground">
            No confirmed observations recorded yet.
          </p>
        ) : (
          <div className="space-y-3">
            {entity.assertions.map((assertion) => (
              <div
                key={assertion.key}
                className="space-y-2.5 rounded-[var(--radius-card)] border border-border bg-background/40 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">{assertion.label}</p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">{assertion.value}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <SourceKindLabel kind={assertion.sourceKind} />
                    <ConfidenceLabel value={assertion.confidence} showNumber />
                  </div>
                </div>

                {assertion.competing && assertion.competing.length > 0 && (
                  <div className="space-y-2 rounded-[var(--radius-input)] border border-danger/25 bg-danger/5 p-2.5">
                    <p className="text-[11px] font-semibold text-danger">Conflicting evidence</p>
                    <div className="flex flex-col gap-2">
                      <div className="space-y-1.5 rounded-md border border-border bg-surface p-2">
                        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Observed</p>
                        <p className="text-xs font-semibold text-foreground">{assertion.value}</p>
                        <div className="space-y-1">
                          {assertion.evidence.map((ref, idx) => (
                            <EvidenceRefButton
                              key={`${ref.evidenceId}-${idx}`}
                              evidenceRef={ref}
                              evidenceList={snapshot.evidence}
                              compact
                            />
                          ))}
                        </div>
                      </div>
                      {assertion.competing.map((comp, cIdx) => (
                        <div key={cIdx} className="space-y-1.5 rounded-md border border-warning/30 bg-surface p-2">
                          <p className="text-[11px] font-semibold tracking-wide text-warning uppercase">Competing claim</p>
                          <p className="text-xs font-semibold text-foreground">{comp.value}</p>
                          <div className="space-y-1">
                            {comp.evidence.map((ref, rIdx) => (
                              <EvidenceRefButton
                                key={`${ref.evidenceId}-${rIdx}`}
                                evidenceRef={ref}
                                evidenceList={snapshot.evidence}
                                compact
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(!assertion.competing || assertion.competing.length === 0) && assertion.evidence.length > 0 && (
                  <div className="space-y-1.5">
                    {assertion.evidence.map((ref, idx) => (
                      <EvidenceRefButton
                        key={`${ref.evidenceId}-${idx}`}
                        evidenceRef={ref}
                        evidenceList={snapshot.evidence}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {linkedFindings.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Open & linked findings</h3>
          <div className="space-y-1.5">
            {linkedFindings.map((finding) => (
              <button
                key={finding.id}
                type="button"
                onClick={() => select({ kind: 'finding', id: finding.id })}
                className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-background"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <SeverityBadge severity={finding.severity} />
                    <span className="text-[11px] text-muted-foreground">{FINDING_STATE_LABELS[finding.state]}</span>
                  </div>
                  <p className="mt-1 truncate text-xs font-medium text-foreground">{finding.title}</p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            ))}
          </div>
        </section>
      )}

      {entity.itemIds.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Checklist items</h3>
          <div className="space-y-1.5">
            {entity.itemIds.map((itemId) => {
              const title = getChecklistItemTitle(snapshot.checklist, itemId)
              const answer = snapshot.answers[itemId]
              return (
                <button
                  key={itemId}
                  type="button"
                  onClick={() => select({ kind: 'item', id: itemId })}
                  className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-background"
                >
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{title}</span>
                  <StatusChip status={answer?.status ?? 'pending'} className="shrink-0" />
                </button>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}

function ItemInspector({ itemId, snapshot }: { itemId: string; snapshot: SiteSnapshot }) {
  const { select } = useWorkspaceState()
  const resolved = findChecklistItem(snapshot.checklist, itemId)
  const answer = snapshot.answers[itemId]
  const title = resolved && 'title' in resolved.item ? resolved.item.title : itemId

  return (
    <div className="space-y-5">
      <div>
        {resolved && (
          <p className="text-[11px] font-medium text-muted-foreground">
            {resolved.blockName} · {resolved.segmentName}
          </p>
        )}
        <h2 className="mt-1 text-base font-semibold text-foreground">{title}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StatusChip status={answer?.status ?? 'pending'} />
          {answer && (
            <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {REVIEW_LABELS[answer.review]}
            </span>
          )}
          {answer && answer.applicability !== 'shown' && (
            <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">
              {answer.applicability === 'hidden' ? 'Hidden by condition' : 'Applicability pending'}
            </span>
          )}
        </div>
      </div>

      <section className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Answer</h3>
          {answer && <ConfidenceLabel value={answer.confidence} showNumber />}
        </div>
        {renderAnswerValue(resolved?.item, answer, snapshot.evidence, (id) => select({ kind: 'evidence', id }))}
      </section>

      {answer?.reason && (
        <section className="space-y-1">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Reason</h3>
          <p className="text-xs leading-relaxed text-foreground">{answer.reason}</p>
        </section>
      )}

      {answer?.nextStep && (
        <section className="rounded-[var(--radius-input)] border border-warning/25 bg-warning/5 p-3">
          <h3 className="text-xs font-semibold text-warning">Next step</h3>
          <p className="mt-1 text-xs leading-relaxed text-foreground">{answer.nextStep}</p>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Evidence</h3>
        {answer && answer.evidence.length > 0 ? (
          <div className="space-y-2">
            {answer.evidence.map((ref, idx) => (
              <EvidenceRefButton
                key={`${ref.evidenceId}-${idx}`}
                evidenceRef={ref}
                evidenceList={snapshot.evidence}
              />
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No evidence cited for this item yet.</p>
        )}
      </section>
    </div>
  )
}

function FindingInspector({ finding, snapshot }: { finding: Finding; snapshot: SiteSnapshot }) {
  const { select } = useWorkspaceState()
  const linkedEntities = snapshot.entities.filter((e) => finding.entityIds.includes(e.id))

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <SeverityBadge severity={finding.severity} />
          <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground">
            {finding.certainty === 'suspected' ? 'Suspected' : 'Established'}
          </span>
          <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">
            {FINDING_STATE_LABELS[finding.state]}
          </span>
          {finding.blocksReadiness && (
            <span className="inline-flex items-center gap-1 rounded-md border border-danger/30 bg-danger/10 px-2 py-0.5 text-[11px] font-medium text-danger">
              <ShieldAlert className="size-3" aria-hidden />
              Blocks planning
            </span>
          )}
        </div>
        <h2 className="mt-2 text-base font-semibold text-foreground">{finding.title}</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {formatAreaLabel(finding.area)} · Owner: {ACTOR_LABELS[finding.actor]}
        </p>
      </div>

      <section className="space-y-1">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Why it matters</h3>
        <p className="text-xs leading-relaxed text-foreground">{finding.whyItMatters}</p>
      </section>

      <section className="rounded-[var(--radius-input)] border border-primary/25 bg-primary/5 p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-primary">Next step</h3>
          <span className="text-[11px] font-medium text-muted-foreground">
            Acts: {ACTOR_LABELS[finding.actor]}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-foreground">{finding.nextStep}</p>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Supporting evidence</h3>
        {finding.evidence.length > 0 ? (
          <div className="space-y-2">
            {finding.evidence.map((ref, idx) => (
              <EvidenceRefButton
                key={`${ref.evidenceId}-${idx}`}
                evidenceRef={ref}
                evidenceList={snapshot.evidence}
              />
            ))}
          </div>
        ) : (
          <p className="rounded-[var(--radius-input)] border border-dashed border-border bg-background/60 px-3 py-2.5 text-xs text-muted-foreground">
            No supporting evidence yet — follow the next step above.
          </p>
        )}
      </section>

      {(linkedEntities.length > 0 || finding.itemIds.length > 0) && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Related</h3>
          <div className="space-y-1.5">
            {linkedEntities.map((ent) => (
              <button
                key={ent.id}
                type="button"
                onClick={() => select({ kind: 'entity', id: ent.id })}
                className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-left text-xs font-medium text-foreground hover:border-primary/40 hover:bg-background"
              >
                <span className="truncate">{ent.label}</span>
                <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            ))}
            {finding.itemIds.map((itemId) => (
              <button
                key={itemId}
                type="button"
                onClick={() => select({ kind: 'item', id: itemId })}
                className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-left hover:border-primary/40 hover:bg-background"
              >
                <span className="truncate text-xs font-medium text-foreground">
                  {getChecklistItemTitle(snapshot.checklist, itemId)}
                </span>
                <StatusChip status={snapshot.answers[itemId]?.status ?? 'pending'} />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

/** Caption for a keyframe shown in place of a clip: exact still, or the nearest still plus the cited second. */
function stillCaption(stillSeconds: number, citedSeconds?: number): string {
  if (citedSeconds == null || Math.floor(citedSeconds) === Math.floor(stillSeconds)) {
    return `Still from walkthrough at ${formatTime(stillSeconds)}`
  }
  return `Still at ${formatTime(stillSeconds)} · cited at ${formatTime(citedSeconds)}`
}

function EvidenceInspector({
  evidence,
  t,
  seg,
}: {
  evidence: Evidence
  t?: number
  seg?: number
}) {
  const { select } = useWorkspaceState()
  const reducedMotion = useReducedMotion()
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const citedSegmentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || t == null) return
    const seek = () => {
      try {
        video.currentTime = t
      } catch {
        // Ignore seek failures before metadata in headless environments.
      }
    }
    if (video.readyState >= 1) {
      seek()
    } else {
      video.addEventListener('loadedmetadata', seek, { once: true })
      return () => video.removeEventListener('loadedmetadata', seek)
    }
  }, [t, evidence.id])

  useEffect(() => {
    if (seg == null || !citedSegmentRef.current) return
    citedSegmentRef.current.scrollIntoView?.({
      block: 'center',
      behavior: reducedMotion ? 'auto' : 'smooth',
    })
  }, [seg, evidence.id, reducedMotion])

  const nearestKeyframe =
    evidence.keyframes && evidence.keyframes.length > 0
      ? t != null
        ? evidence.keyframes.reduce((best, kf) =>
            Math.abs(kf.tSeconds - t) < Math.abs(best.tSeconds - t) ? kf : best,
          )
        : evidence.keyframes[0]
      : null

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground capitalize">
            {evidence.kind}
          </span>
          <span className="text-xs text-muted-foreground">{formatAreaLabel(evidence.area)}</span>
          {evidence.contributor === 'homeowner' && (
            <span className="inline-flex items-center rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">
              From homeowner
            </span>
          )}
        </div>
        <h2 className="mt-2 text-base font-semibold text-foreground">{evidence.label}</h2>
        {evidence.contributor === 'homeowner' && (
          <p className="mt-1 text-xs text-warning">Source: homeowner statement</p>
        )}
      </div>

      {evidence.qualityIssues && evidence.qualityIssues.length > 0 && (
        <div className="flex items-start gap-2 rounded-[var(--radius-input)] border border-warning/30 bg-warning/5 p-2.5 text-xs text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">Quality check</p>
            <p className="mt-0.5 text-foreground">{evidence.qualityIssues.join(', ')}</p>
          </div>
        </div>
      )}

      {evidence.kind === 'photo' && (evidence.url || evidence.thumbUrl) && (
        <div className="space-y-2.5">
          <div className="group relative overflow-hidden rounded-[var(--radius-card)] border border-border bg-canvas">
            <img
              src={evidence.url ?? evidence.thumbUrl}
              alt={evidence.label}
              className="max-h-72 w-full cursor-zoom-in object-contain"
              onClick={() => setLightboxOpen(true)}
            />
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="Zoom photo"
              className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-2.5 py-1 text-xs font-medium text-white hover:bg-black/90"
            >
              <Maximize2 className="size-3.5" aria-hidden />
              Zoom
            </button>
          </div>

          {evidence.derivedFrom && (
            <button
              type="button"
              onClick={() =>
                select({
                  kind: 'evidence',
                  id: evidence.derivedFrom!.videoId,
                  t: evidence.derivedFrom!.tSeconds,
                })
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <Film className="size-3.5" aria-hidden />
              Seen in video at {formatTime(evidence.derivedFrom.tSeconds)}
            </button>
          )}

          <PhotoLightbox
            open={lightboxOpen}
            src={evidence.url ?? evidence.thumbUrl ?? ''}
            alt={evidence.label}
            caption={evidence.contributor === 'homeowner' ? 'Source: homeowner statement' : undefined}
            onClose={() => setLightboxOpen(false)}
          />
        </div>
      )}

      {evidence.kind === 'video' && (
        <div className="space-y-3">
          {evidence.url ? (
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-canvas">
              <video
                ref={videoRef}
                controls
                preload="metadata"
                src={evidence.url}
                className="max-h-64 w-full"
              />
              {t != null && (
                <p className="border-t border-canvas-muted bg-canvas px-3 py-1.5 text-xs text-white/85 tabular">
                  Seen in video at {formatTime(t)}
                </p>
              )}
            </div>
          ) : nearestKeyframe ? (
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-canvas">
              <img
                src={nearestKeyframe.url}
                alt={`${evidence.label}, still at ${formatTime(nearestKeyframe.tSeconds)}`}
                className="max-h-60 w-full object-contain"
              />
              <div className="flex items-center justify-between gap-2 border-t border-canvas-muted bg-canvas px-3 py-2 text-xs text-white">
                {/* No stream URL: this is a still, never imply a clip plays. Show the real still time and the citation apart. */}
                <span className="inline-flex items-center gap-1.5 font-medium tabular">
                  <ImageIcon className="size-3.5 text-discovery" aria-hidden />
                  {stillCaption(nearestKeyframe.tSeconds, t)}
                </span>
                <span className="text-[11px] text-white/70">No clip available</span>
              </div>
            </div>
          ) : (
            <div className="rounded-[var(--radius-card)] border border-border bg-background/60 p-4 text-center text-xs text-muted-foreground">
              Video preview will appear once keyframes are extracted.
            </div>
          )}

          {evidence.keyframes && evidence.keyframes.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Keyframes ({evidence.keyframes.length})
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {evidence.keyframes.map((kf) => {
                  const isActive =
                    nearestKeyframe?.tSeconds === kf.tSeconds && (t == null || Math.abs(kf.tSeconds - t) <= 15)
                  return (
                    <button
                      key={`${kf.evidenceId}-${kf.tSeconds}`}
                      type="button"
                      onClick={() => select({ kind: 'evidence', id: evidence.id, t: kf.tSeconds })}
                      className={cn(
                        'group relative w-24 shrink-0 overflow-hidden rounded-md border bg-surface text-left transition-colors',
                        isActive ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:border-primary/50',
                      )}
                    >
                      <img src={kf.url} alt={`Keyframe at ${formatTime(kf.tSeconds)}`} className="h-14 w-full object-cover" />
                      <span className="block bg-surface px-1.5 py-0.5 text-[11px] font-medium text-foreground tabular">
                        {formatTime(kf.tSeconds)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {evidence.kind === 'transcript' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-input)] border border-border bg-background/70 px-3 py-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <MessageSquareQuote className="size-3.5" aria-hidden />
              Speaker roles are inferred
            </span>
            {evidence.segments && (
              <span className="tabular">{evidence.segments.length} segments</span>
            )}
          </div>

          {evidence.segments && evidence.segments.length > 0 ? (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {evidence.segments.map((segment) => {
                const isCited = seg === segment.index
                const isNeighbour = seg != null && !isCited && Math.abs(segment.index - seg) <= 2
                return (
                  <div
                    key={segment.index}
                    ref={isCited ? citedSegmentRef : undefined}
                    data-cited={isCited ? 'true' : undefined}
                    aria-current={isCited ? 'true' : undefined}
                    onClick={() => select({ kind: 'evidence', id: evidence.id, seg: segment.index })}
                    className={cn(
                      'cursor-pointer rounded-[var(--radius-input)] border p-2.5 text-xs transition-colors',
                      isCited
                        ? 'border-primary bg-primary/10 shadow-xs'
                        : isNeighbour
                          ? 'border-primary/25 bg-background/80'
                          : 'border-border bg-surface hover:bg-background/60',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {segment.speaker || 'Speaker'}
                        {ROLE_LABELS[segment.role] && (
                          <span className="font-normal text-muted-foreground"> · {ROLE_LABELS[segment.role]}</span>
                        )}
                      </span>
                      <span className="font-medium text-muted-foreground tabular">
                        {formatTime(segment.timeSeconds)}
                      </span>
                    </div>
                    <p className="mt-1 leading-relaxed text-foreground">{segment.text}</p>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No transcript segments available.</p>
          )}
        </div>
      )}

      {(evidence.kind === 'note' || evidence.kind === 'human') && (
        <div className="rounded-[var(--radius-card)] border border-border bg-background/60 p-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <StickyNote className="size-3.5" aria-hidden />
            {evidence.kind === 'human' ? 'Homeowner reply' : 'Site note'}
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {evidence.text || 'Empty note'}
          </p>
        </div>
      )}
    </div>
  )
}

export function Inspector({
  snapshot,
  onClose,
}: {
  snapshot: SiteSnapshot
  onClose?: () => void
}) {
  const { selection, select } = useWorkspaceState()
  const selectionKey = selection
    ? `${selection.kind}:${selection.id}:${selection.kind === 'evidence' ? `${selection.t ?? ''}:${selection.seg ?? ''}` : ''}`
    : 'empty'

  const renderContent = () => {
    if (!selection) {
      return (
        <div className="flex h-full min-h-48 flex-col items-center justify-center px-4 py-12 text-center">
          <div className="flex size-10 items-center justify-center rounded-full border border-border bg-background text-muted-foreground">
            <MousePointerClick className="size-5" aria-hidden />
          </div>
          <p className="mt-3 text-sm font-medium text-foreground">Select a component, item or finding</p>
          <p className="mt-1 max-w-[240px] text-xs text-muted-foreground">
            Click a property hotspot, checklist item, review card, or evidence item to inspect its source.
          </p>
        </div>
      )
    }

    if (selection.kind === 'entity') {
      const entity = snapshot.entities.find((e) => e.id === selection.id)
      if (!entity) return <p className="text-sm text-muted-foreground">Component not found in this snapshot.</p>
      return <EntityInspector entity={entity} snapshot={snapshot} />
    }

    if (selection.kind === 'item') {
      return <ItemInspector itemId={selection.id} snapshot={snapshot} />
    }

    if (selection.kind === 'finding') {
      const finding = snapshot.findings.find((f) => f.id === selection.id)
      if (!finding) return <p className="text-sm text-muted-foreground">Finding not found in this snapshot.</p>
      return <FindingInspector finding={finding} snapshot={snapshot} />
    }

    const evidence = snapshot.evidence.find((e) => e.id === selection.id)
    if (!evidence) return <p className="text-sm text-muted-foreground">Evidence item not found in this snapshot.</p>
    return <EvidenceInspector evidence={evidence} t={selection.t} seg={selection.seg} />
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <Eye className="size-3.5" aria-hidden />
          <span>Inspector</span>
        </div>
        <div className="flex items-center gap-1">
          {selection && (
            <button
              type="button"
              onClick={() => select(null)}
              className="rounded px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-background hover:text-foreground"
            >
              Clear
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close inspector"
              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground lg:hidden"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={selectionKey}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
          >
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
