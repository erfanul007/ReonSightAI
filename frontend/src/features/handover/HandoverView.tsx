import { useMemo, useState } from 'react'
import {
  AlertOctagon,
  CheckCircle2,
  CircleCheck,
  Download,
  FileJson,
  ShieldAlert,
} from 'lucide-react'
import { api } from '@/api'
import type { ReviewState, SiteSnapshot } from '@/api/types'
import { SeverityBadge } from '@/components/SeverityBadge'
import { StatusChip } from '@/components/StatusChip'
import { buildItemLookup } from '@/features/checklist/checklistHelpers'
import { useWorkspaceState } from '@/lib/selection'
import { cn } from '@/lib/utils'

const REVIEW_ORDER: { state: ReviewState; label: string }[] = [
  { state: 'accepted', label: 'Accepted' },
  { state: 'corrected', label: 'Corrected' },
  { state: 'unreviewed', label: 'Unreviewed' },
  { state: 'reopened', label: 'Reopened' },
  { state: 'rejected', label: 'Rejected' },
]

export function HandoverView({ snapshot }: { snapshot: SiteSnapshot }) {
  const { select, setView } = useWorkspaceState()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [approvedRevision, setApprovedRevision] = useState<number | null>(null)

  const itemLookup = useMemo(() => buildItemLookup(snapshot.checklist), [snapshot.checklist])
  const findingsById = useMemo(
    () => new Map(snapshot.findings.map((f) => [f.id, f])),
    [snapshot.findings],
  )

  const blockers = useMemo(
    () =>
      snapshot.readiness.blockers
        .map((id) => findingsById.get(id))
        .filter((f): f is NonNullable<typeof f> => Boolean(f)),
    [snapshot.readiness.blockers, findingsById],
  )

  const missingRequiredItems = useMemo(
    () =>
      snapshot.readiness.missingRequired.map((id) => ({
        id,
        entry: itemLookup.get(id),
        answer: snapshot.answers[id],
      })),
    [snapshot.readiness.missingRequired, itemLookup, snapshot.answers],
  )

  const reviewCounts = useMemo(() => {
    const counts: Record<ReviewState, number> = {
      unreviewed: 0,
      accepted: 0,
      corrected: 0,
      rejected: 0,
      reopened: 0,
    }
    for (const ans of Object.values(snapshot.answers)) {
      if (ans.applicability === 'hidden') continue
      counts[ans.review] += 1
    }
    return counts
  }, [snapshot.answers])

  const sourceBreakdown = useMemo(() => {
    let photos = 0
    let videos = 0
    let transcripts = 0
    let other = 0
    for (const ev of snapshot.evidence) {
      if (ev.kind === 'photo') photos += 1
      else if (ev.kind === 'video') videos += 1
      else if (ev.kind === 'transcript') transcripts += 1
      else other += 1
    }
    return { photos, videos, transcripts, other, total: snapshot.evidence.length }
  }, [snapshot.evidence])

  const isBlocked =
    !snapshot.readiness.ready ||
    snapshot.readiness.blockers.length > 0 ||
    snapshot.readiness.missingRequired.length > 0

  const isApproved = !isBlocked && approvedRevision === snapshot.revision

  const blockReason = isBlocked
    ? `Blocked: ${snapshot.readiness.blockers.length} open ${snapshot.readiness.blockers.length === 1 ? 'blocker' : 'blockers'} and ${snapshot.readiness.missingRequired.length} missing required ${snapshot.readiness.missingRequired.length === 1 ? 'item' : 'items'} must be resolved first.`
    : null

  const handleExport = async () => {
    setExportError(null)
    setExporting(true)
    try {
      const blob = await api.exportHandover(snapshot.site.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${snapshot.site.id}-rev-${snapshot.revision}-handover.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export handover JSON')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-5">
      {/* Status banner: never celebrate a blocked handover */}
      <section
        className={cn(
          'rounded-xl border p-4',
          isBlocked
            ? 'border-danger/30 bg-danger/5'
            : isApproved
              ? 'border-supported/30 bg-supported/10'
              : 'border-supported/30 bg-surface',
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {isBlocked ? (
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
            ) : (
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-supported" aria-hidden />
            )}
            <div>
              <h1 className="text-lg font-semibold text-foreground">
                {isBlocked
                  ? 'Not ready for planning'
                  : isApproved
                    ? 'Handover approved'
                    : 'Ready for planning'}
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {isBlocked
                  ? 'Critical findings or required checklist items remain open. Export is saved as an incomplete draft.'
                  : isApproved
                    ? `${snapshot.site.name} · Revision ${snapshot.revision} approved for planning.`
                    : 'No open blockers or missing required items remain. You can approve and export this snapshot.'}
              </p>
            </div>
          </div>

          <span className="tabular rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground">
            {snapshot.readiness.answered} / {snapshot.readiness.applicable} applicable answered
          </span>
        </div>
      </section>

      {/* Readiness breakdown: open blockers & missing required items */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Open blockers</h2>
            <span className="tabular text-xs font-medium text-muted-foreground">
              {snapshot.readiness.blockers.length}
            </span>
          </div>
          {blockers.length === 0 && snapshot.readiness.blockers.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">No open planning blockers.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {blockers.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => select({ kind: 'finding', id: f.id })}
                    className="flex w-full items-start justify-between gap-2 rounded-lg border border-border bg-background/70 p-2.5 text-left text-xs hover:border-primary/40"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{f.title}</p>
                      <p className="mt-0.5 text-muted-foreground">{f.nextStep}</p>
                    </div>
                    <SeverityBadge severity={f.severity} className="shrink-0" />
                  </button>
                </li>
              ))}
              {snapshot.readiness.blockers
                .filter((id) => !findingsById.has(id))
                .map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => select({ kind: 'finding', id })}
                      className="flex w-full items-center justify-between rounded-lg border border-border bg-background/70 p-2.5 text-left text-xs font-medium text-foreground hover:border-primary/40"
                    >
                      <span>{id}</span>
                      <AlertOctagon className="size-3.5 text-danger" aria-hidden />
                    </button>
                  </li>
                ))}
            </ul>
          )}
          {snapshot.readiness.blockers.length > 0 && (
            <button
              type="button"
              onClick={() => setView('review')}
              className="mt-3 text-xs font-medium text-primary hover:underline"
            >
              Open in Review queue →
            </button>
          )}
        </section>

        <section className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Missing required items</h2>
            <span className="tabular text-xs font-medium text-muted-foreground">
              {snapshot.readiness.missingRequired.length}
            </span>
          </div>
          {missingRequiredItems.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">No missing required items.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {missingRequiredItems.map(({ id, entry, answer }) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => select({ kind: 'item', id })}
                    className="flex w-full items-start justify-between gap-2 rounded-lg border border-border bg-background/70 p-2.5 text-left text-xs hover:border-primary/40"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        {entry && 'title' in entry.item ? entry.item.title : id}
                      </p>
                      {entry && (
                        <p className="mt-0.5 text-muted-foreground">
                          {entry.blockName} · {entry.segmentName}
                        </p>
                      )}
                    </div>
                    <StatusChip status={answer?.status ?? 'missing'} className="shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {missingRequiredItems.length > 0 && (
            <button
              type="button"
              onClick={() => setView('checklist')}
              className="mt-3 text-xs font-medium text-primary hover:underline"
            >
              Open in Checklist →
            </button>
          )}
        </section>
      </div>

      {/* Review state counts */}
      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Review state summary</h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {REVIEW_ORDER.map((r) => (
            <div key={r.state} className="rounded-lg border border-border bg-background/60 p-2.5">
              <p className="text-xs text-muted-foreground">{r.label}</p>
              <p className="tabular mt-0.5 text-lg font-semibold text-foreground">
                {reviewCounts[r.state]}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Export preview & actions */}
      <section className="rounded-xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <FileJson className="size-4 text-muted-foreground" aria-hidden />
          <h2 className="text-sm font-semibold text-foreground">Export preview</h2>
        </div>

        <dl className="mt-3 grid gap-3 rounded-lg border border-border bg-background/60 p-3 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Status</dt>
            <dd className={cn('mt-0.5 font-semibold', isBlocked ? 'text-danger' : 'text-supported')}>
              {isBlocked ? 'Not ready for planning (draft)' : isApproved ? 'Approved' : 'Ready for planning'}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Sources in manifest</dt>
            <dd className="tabular mt-0.5 font-medium text-foreground">
              {sourceBreakdown.total} total ({sourceBreakdown.photos} photos, {sourceBreakdown.videos} video,{' '}
              {sourceBreakdown.transcripts} transcript
              {sourceBreakdown.other > 0 ? `, ${sourceBreakdown.other} notes` : ''})
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Blockers & missing required</dt>
            <dd className="tabular mt-0.5 font-medium text-foreground">
              {snapshot.readiness.blockers.length} blockers · {snapshot.readiness.missingRequired.length} missing required
            </dd>
          </div>
        </dl>

        <p className="mt-2.5 text-xs text-muted-foreground">
          Export includes the original Reonic template, answers with evidence references, open findings, readiness state,
          and human-only signature placeholders.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={isBlocked || isApproved}
            onClick={() => setApprovedRevision(snapshot.revision)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors',
              isBlocked || isApproved
                ? 'cursor-not-allowed border border-border bg-background text-muted-foreground'
                : 'bg-primary text-white hover:bg-primary/90',
            )}
          >
            <CheckCircle2 className="size-4" aria-hidden />
            {isApproved ? 'Handover approved' : 'Approve handover'}
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground hover:bg-background disabled:opacity-50"
          >
            <Download className="size-4" aria-hidden />
            {exporting ? 'Exporting…' : 'Export JSON'}
          </button>
        </div>

        {blockReason && (
          <p className="mt-2.5 text-xs font-medium text-danger" role="status">
            {blockReason}
          </p>
        )}

        {exportError && (
          <p role="alert" className="mt-2.5 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
            {exportError}
          </p>
        )}
      </section>
    </div>
  )
}
