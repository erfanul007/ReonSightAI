import { useState } from 'react'
import {
  ArrowRight,
  Check,
  Copy,
  GitCompare,
  Link2,
  MessageSquarePlus,
  Pencil,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react'
import { api } from '@/api'
import { useFindingAction } from '@/api/hooks'
import type { Clarification, ClarificationControl, Evidence, Finding } from '@/api/types'
import { EvidenceThumb } from '@/components/EvidenceThumb'
import { SeverityBadge } from '@/components/SeverityBadge'
import { SourceKindLabel } from '@/components/SourceKindLabel'
import { useWorkspaceState } from '@/lib/selection'
import { cn, formatTime } from '@/lib/utils'
import { ConflictSpotlight } from './ConflictSpotlight'
import { ProfessionalClarification } from './ProfessionalClarification'

const KIND_LABELS: Record<Finding['kind'], string> = {
  gap: 'Gap',
  conflict: 'Conflict',
  risk: 'Risk',
  quality: 'Photo quality',
}

const ACTOR_LABELS: Record<Finding['actor'], string> = {
  consultant: 'Consultant',
  planner: 'Planner',
  homeowner: 'Homeowner',
}

type Props = {
  siteId: string
  finding: Finding
  evidenceById: Map<string, Evidence>
  linkedClarifications: Clarification[]
  itemReason?: string
  onBlockerAccepted: () => void
}

export function FindingCard({
  siteId,
  finding,
  evidenceById,
  linkedClarifications,
  itemReason,
  onBlockerAccepted,
}: Props) {
  const { selection, select, navigate } = useWorkspaceState()
  const findingMutation = useFindingAction(siteId)

  const [showSpotlight, setShowSpotlight] = useState(finding.kind === 'conflict' && finding.state === 'open')
  const [showResolution, setShowResolution] = useState(false)
  const [resolutionNote, setResolutionNote] = useState('')
  const [showDismiss, setShowDismiss] = useState(false)
  const [dismissNote, setDismissNote] = useState('')
  const [dismissValidation, setDismissValidation] = useState<string | null>(null)

  const [showRequestForm, setShowRequestForm] = useState(false)
  const [reqQuestion, setReqQuestion] = useState(finding.nextStep || finding.title)
  const [reqExample, setReqExample] = useState('')
  const [reqControlType, setReqControlType] = useState<ClarificationControl['type']>('upload')

  const [inviteUrl, setInviteUrl] = useState<string | null>(null)
  const [copiedInvite, setCopiedInvite] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const hasProfessionalRequest = linkedClarifications.some((request) => request.respondent === 'professional')

  const isSelected = selection?.kind === 'item' ? false : selection?.kind === 'finding' && selection.id === finding.id

  const handleAccept = async (note?: string) => {
    setActionError(null)
    if (finding.blocksReadiness && !note) {
      setShowResolution(true)
      setShowDismiss(false)
      setShowRequestForm(false)
      return
    }
    try {
      await findingMutation.mutateAsync({ findingId: finding.id, cmd: { action: 'accept', note } })
      if (finding.blocksReadiness) onBlockerAccepted()
      setShowResolution(false)
      setResolutionNote('')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to accept finding')
    }
  }

  const handleCorrect = () => {
    const id = finding.itemIds[0]
    if (id) navigate({ view: 'checklist', area: 'overview', sel: { kind: 'item', id } })
  }

  const handleDismissSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const note = dismissNote.trim()
    if (!note) {
      setDismissValidation('A reason is required to dismiss a finding.')
      return
    }
    setDismissValidation(null)
    setActionError(null)
    try {
      await findingMutation.mutateAsync({ findingId: finding.id, cmd: { action: 'dismiss', note } })
      setShowDismiss(false)
      setDismissNote('')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to dismiss finding')
    }
  }

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const question = reqQuestion.trim()
    if (!question) return
    setActionError(null)

    const control: ClarificationControl =
      reqControlType === 'upload'
        ? { type: 'upload', accept: 'photo' }
        : reqControlType === 'number'
          ? { type: 'number', unit: 'A' }
          : reqControlType === 'choice'
            ? { type: 'choice', options: ['Yes', 'No'] }
            : { type: 'text' }

    try {
      await findingMutation.mutateAsync({
        findingId: finding.id,
        cmd: {
          action: 'request_evidence',
          clarification: {
            findingId: finding.id,
            question,
            example: reqExample.trim() || undefined,
            control,
            respondent: 'homeowner',
          },
        },
      })
      setShowRequestForm(false)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to request homeowner evidence')
    }
  }

  const handleCreateInvite = async () => {
    setActionError(null)
    setCopiedInvite(false)
    try {
      const inv = await api.createInvitation(siteId)
      setInviteUrl(inv.url)
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(inv.url)
          setCopiedInvite(true)
        } catch {
          // Clipboard permission may be denied in non-secure / headless contexts; URL is still shown.
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create invite link')
    }
  }

  return (
    <article
      className={cn(
        'rounded-xl border bg-surface p-4 transition-colors',
        isSelected ? 'border-primary ring-2 ring-primary/20' : 'border-border',
      )}
    >
      {/* Header badges */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <SeverityBadge severity={finding.severity} />
          <span className="rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium text-foreground">
            {KIND_LABELS[finding.kind]}
          </span>
          <span
            className={cn(
              'rounded-md px-2 py-0.5 text-xs font-medium',
              finding.certainty === 'suspected'
                ? 'bg-warning/10 text-warning'
                : 'bg-background text-muted-foreground',
            )}
          >
            {finding.certainty === 'suspected' ? 'Suspected' : 'Established'}
          </span>
          {finding.blocksReadiness && (
            <span className="inline-flex items-center gap-1 rounded-md bg-danger/10 px-2 py-0.5 text-xs font-medium text-danger">
              <ShieldAlert className="size-3.5" aria-hidden />
              Blocks handover
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <UserCheck className="size-3.5" aria-hidden />
          Acts: <strong className="font-medium text-foreground">{ACTOR_LABELS[finding.actor]}</strong>
        </span>
      </div>

      {/* What happened & why it matters */}
      <button
        type="button"
        onClick={() => select({ kind: 'finding', id: finding.id })}
        className="mt-2.5 block w-full text-left focus-visible:rounded"
      >
        <h3 className="text-sm font-semibold text-foreground hover:text-primary">{finding.title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{finding.whyItMatters}</p>
      </button>

      {/* Evidence refs */}
      {finding.evidence.length > 0 && (
        <div className="mt-3 flex flex-wrap items-start gap-2.5">
          {finding.evidence.map((ref, idx) => {
            const ev = evidenceById.get(ref.evidenceId)
            if (!ev) return null

            if (ev.kind === 'photo' || ev.kind === 'video') {
              return (
                <div key={`${ref.evidenceId}-${idx}`} className="flex items-center gap-2 rounded-lg border border-border bg-background p-1.5">
                  <EvidenceThumb
                    evidence={ev}
                    size="sm"
                    onClick={() => select({ kind: 'evidence', id: ev.id, t: ref.tSeconds })}
                  />
                  <div className="pr-1.5 text-xs">
                    <p className="font-medium text-foreground">{ev.label}</p>
                    <div className="flex items-center gap-2">
                      <SourceKindLabel kind={ref.sourceKind} />
                      {ref.tSeconds != null && (
                        <span className="tabular text-[11px] text-muted-foreground">
                          at {formatTime(ref.tSeconds)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            }

            const seg =
              ev.segments && ref.segmentIndex != null ? ev.segments[ref.segmentIndex] : undefined
            const quote = ref.quote ?? seg?.text ?? ev.text
            return (
              <button
                key={`${ref.evidenceId}-${idx}`}
                type="button"
                onClick={() => select({ kind: 'evidence', id: ev.id, seg: ref.segmentIndex })}
                className="max-w-full rounded-lg border border-border bg-background px-3 py-2 text-left text-xs hover:border-primary/40"
              >
                <div className="mb-1 flex items-center gap-2">
                  <SourceKindLabel kind={ref.sourceKind} />
                  {seg && (
                    <span className="tabular text-[11px] text-muted-foreground">
                      {seg.speaker} ({seg.role}, inferred) · {formatTime(seg.timeSeconds)}
                    </span>
                  )}
                </div>
                {quote && <p className="line-clamp-2 text-foreground">“{quote}”</p>}
              </button>
            )
          })}
        </div>
      )}

      {/* Conflict spotlight toggle & split view */}
      {finding.kind === 'conflict' && (
        <div className="mt-2.5">
          <button
            type="button"
            aria-expanded={showSpotlight}
            onClick={() => setShowSpotlight((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-danger/30 bg-danger/5 px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/10"
          >
            <GitCompare className="size-3.5" aria-hidden />
            {showSpotlight ? 'Hide conflict spotlight' : 'Open conflict spotlight'}
          </button>

          {showSpotlight && (
            <ConflictSpotlight
              finding={finding}
              evidenceById={evidenceById}
              reasonLine={itemReason || finding.whyItMatters}
            />
          )}
        </div>
      )}

      {/* Next step */}
      <div className="mt-3 flex items-start gap-1.5 rounded-lg bg-background px-3 py-2 text-xs">
        <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
        <div>
          <span className="font-medium text-foreground">Next step: </span>
          <span className="text-muted-foreground">{finding.nextStep}</span>
        </div>
      </div>

      {/* Linked clarifications */}
      {linkedClarifications.length > 0 && (
        <div className="mt-2.5 space-y-1.5 rounded-lg border border-border bg-background/70 p-2.5 text-xs">
          {linkedClarifications.map((c) => c.respondent === 'professional' ? (
            <ProfessionalClarification key={c.id} siteId={siteId} clarification={c} />
          ) : (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-medium text-foreground">Homeowner request: </span>
                <span className="text-muted-foreground">{c.question}</span>
                <span className="ml-2 rounded bg-surface px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {c.state}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCreateInvite}
                className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-xs font-medium text-primary hover:bg-background"
              >
                <Copy className="size-3" aria-hidden />
                Copy invite link
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Invite URL feedback */}
      {inviteUrl && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-supported/30 bg-supported/10 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <Link2 className="size-3.5 shrink-0 text-supported" aria-hidden />
            <span className="font-medium text-supported">
              {copiedInvite ? 'Invite link copied:' : 'Invite link ready:'}
            </span>
            <code className="truncate text-foreground">{inviteUrl}</code>
          </div>
        </div>
      )}

      {/* Open finding actions */}
      {finding.state === 'open' && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
          <button
            type="button"
            disabled={findingMutation.isPending}
            onClick={() => void handleAccept()}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-background disabled:opacity-50"
          >
            <Check className="size-3.5" aria-hidden />
            Accept
          </button>

          {finding.itemIds.length > 0 && (
            <button
              type="button"
              onClick={handleCorrect}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-background"
            >
              <Pencil className="size-3.5" aria-hidden />
              Correct
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setShowRequestForm((v) => !v)
              setShowResolution(false)
              setShowDismiss(false)
              setActionError(null)
            }}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-background"
          >
            <MessageSquarePlus className="size-3.5" aria-hidden />
            Request evidence
          </button>

          {!hasProfessionalRequest && (
            <button
              type="button"
              onClick={handleCreateInvite}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-background"
            >
              <Copy className="size-3.5" aria-hidden />
              Copy invite link
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setShowDismiss((v) => !v)
              setShowResolution(false)
              setShowRequestForm(false)
              setActionError(null)
            }}
            className="ml-auto inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-background hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden />
            Dismiss
          </button>
        </div>
      )}

      {showResolution && finding.state === 'open' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const note = resolutionNote.trim()
            if (note && !findingMutation.isPending) void handleAccept(note)
          }}
          className="mt-3 space-y-2 rounded-lg border border-border bg-background p-3"
        >
          <label className="block text-xs font-medium text-foreground">
            How was this resolved?
            <textarea
              required
              rows={2}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
            />
          </label>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={findingMutation.isPending || !resolutionNote.trim()}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              Confirm accept
            </button>
            <button
              type="button"
              onClick={() => setShowResolution(false)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Request evidence form */}
      {showRequestForm && (
        <form
          onSubmit={handleRequestSubmit}
          className="mt-3 space-y-2.5 rounded-lg border border-border bg-background p-3"
        >
          <p className="text-xs font-semibold text-foreground">Request evidence from homeowner</p>
          <label className="block text-xs font-medium text-foreground">
            Question
            <input
              type="text"
              required
              value={reqQuestion}
              onChange={(e) => setReqQuestion(e.target.value)}
              className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs font-medium text-foreground">
              Response type
              <select
                value={reqControlType}
                onChange={(e) => setReqControlType(e.target.value as ClarificationControl['type'])}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
              >
                <option value="upload">Photo upload</option>
                <option value="text">Text note</option>
                <option value="choice">Yes / No</option>
                <option value="number">Measurement</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-foreground">
              Helpful example (optional)
              <input
                type="text"
                value={reqExample}
                onChange={(e) => setReqExample(e.target.value)}
                placeholder="e.g. Stand 5 m away so wall and ground show"
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={findingMutation.isPending || !reqQuestion.trim()}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {findingMutation.isPending ? 'Sending…' : 'Send request'}
            </button>
            <button
              type="button"
              onClick={handleCreateInvite}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-primary"
            >
              <Copy className="size-3.5" aria-hidden />
              Copy invite link
            </button>
            <button
              type="button"
              onClick={() => setShowRequestForm(false)}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Dismiss form (required note) */}
      {showDismiss && (
        <form
          onSubmit={handleDismissSubmit}
          className="mt-3 space-y-2 rounded-lg border border-border bg-background p-3"
        >
          <label className="block text-xs font-medium text-foreground">
            Reason for dismissal (required)
            <textarea
              rows={2}
              value={dismissNote}
              onChange={(e) => {
                setDismissNote(e.target.value)
                if (dismissValidation) setDismissValidation(null)
              }}
              placeholder="Explain why this finding does not apply"
              className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
            />
          </label>
          {dismissValidation && (
            <p role="alert" className="text-xs text-danger">
              {dismissValidation}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={findingMutation.isPending}
              className="rounded-md bg-danger px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {findingMutation.isPending ? 'Dismissing…' : 'Confirm dismiss'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDismiss(false)
                setDismissValidation(null)
              }}
              className="rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {actionError && (
        <p role="alert" className="mt-2.5 rounded-md border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
          {actionError}
        </p>
      )}
    </article>
  )
}
