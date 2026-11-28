import { useState } from 'react'
import { motion } from 'motion/react'
import {
  Check,
  CheckSquare,
  CircleHelp,
  EyeOff,
  FileSpreadsheet,
  Info,
  PenLine,
  Pencil,
  RotateCcw,
  Square,
  X,
} from 'lucide-react'
import type { AnswerValue, Evidence, Finding, ItemAnswer } from '@/api/types'
import type {
  CheckboxItem,
  ChecklistItem,
  FreetextItem,
  ImageItem,
  RadioItem,
} from '@/lib/checklist.types'
import { useReviewAnswer } from '@/api/hooks'
import { ConfidenceLabel } from '@/components/ConfidenceLabel'
import { EvidenceThumb } from '@/components/EvidenceThumb'
import { SourceKindLabel } from '@/components/SourceKindLabel'
import { StatusChip } from '@/components/StatusChip'
import { useWorkspaceState } from '@/lib/selection'
import { cn, formatTime } from '@/lib/utils'
import { cleanTemplateText, isAnswerableItem } from './checklistHelpers'

const REVIEW_LABELS: Record<ItemAnswer['review'], { label: string; cls: string }> = {
  unreviewed: { label: 'Unreviewed', cls: 'text-muted-foreground bg-background border-border' },
  accepted: { label: 'Accepted', cls: 'text-supported bg-supported/10 border-supported/25' },
  corrected: { label: 'Corrected', cls: 'text-primary bg-primary/10 border-primary/25' },
  rejected: { label: 'Rejected', cls: 'text-danger bg-danger/10 border-danger/25' },
  reopened: { label: 'Reopened', cls: 'text-warning bg-warning/10 border-warning/25' },
}

type Props = {
  siteId: string
  item: ChecklistItem
  answer: ItemAnswer | undefined
  applicability: 'shown' | 'hidden' | 'pending'
  dependsOn?: string
  evidenceById: Map<string, Evidence>
  openFindings: Finding[]
  highlightChanged: boolean
  revision: number
  /** Called when the user starts a review action, so a filtered list can keep this row on screen. */
  onActed?: (itemId: string) => void
}

export function ChecklistItemRow({
  siteId,
  item,
  answer,
  applicability,
  dependsOn,
  evidenceById,
  openFindings,
  highlightChanged,
  revision,
  onActed,
}: Props) {
  const { selection, select } = useWorkspaceState()
  const reviewMutation = useReviewAnswer(siteId)
  const [editingRevision, setEditingRevision] = useState<number | null>(null)
  const [staleRevision, setStaleRevision] = useState<number | null>(null)
  const [rejectingRevision, setRejectingRevision] = useState<number | null>(null)
  const [rejectNote, setRejectNote] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  const isSelected = selection?.kind === 'item' && selection.id === item.id

  // Display-only context items
  if (item.type === 'Title') {
    return (
      <div className="pt-3 pb-1">
        <h4 className="text-sm font-semibold text-foreground">{item.title}</h4>
      </div>
    )
  }

  if (item.type === 'Description') {
    const desc = cleanTemplateText(item.description)
    return (
      <div className="flex items-start gap-2 rounded-lg border border-border bg-background/70 px-3 py-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div>
          {item.title && <p className="font-medium text-foreground">{item.title}</p>}
          {desc && <p className="mt-0.5">{desc}</p>}
        </div>
      </div>
    )
  }

  if (
    item.type === 'PlannedLayout' ||
    item.type === 'Datasheets' ||
    item.type === 'ComponentList' ||
    item.type === 'CircuitPlan'
  ) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/50 px-3 py-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="size-4 shrink-0" aria-hidden />
          <span className="font-medium text-foreground">{item.title}</span>
        </div>
        <span>Display-only · populated at installation stage</span>
      </div>
    )
  }

  // Signature rows: never filled by AI, never show a value
  if (item.type === 'Signature') {
    const signer =
      item.signingPersonType === 'User'
        ? 'Consultant'
        : item.signingPersonType === 'Customer'
          ? 'Homeowner'
          : 'Named signer'
    return (
      <div
        className={cn(
          'rounded-lg border border-border bg-background/60 px-3.5 py-2.5',
          applicability === 'hidden' && 'opacity-55',
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PenLine className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="text-sm font-medium text-foreground">{item.title}</span>
            {item.required && <span className="text-xs text-muted-foreground">· Required</span>}
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            Signed by a person · never filled by AI
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Signer: {signer}
          {item.locksSegment ? ' · Locks segment when signed' : ''}
        </p>
      </div>
    )
  }

  const closeEditor = () => {
    setEditingRevision(null)
    setStaleRevision(null)
  }
  const runAction = async (
    cmd: Parameters<typeof reviewMutation.mutateAsync>[0]['cmd'],
    expectedRevision = revision,
  ) => {
    setActionError(null)
    onActed?.(item.id)
    try {
      await reviewMutation.mutateAsync({ itemId: item.id, cmd, expectedRevision })
      closeEditor()
      setRejectingRevision(null)
      setRejectNote('')
    } catch (err) {
      if (cmd.action === 'correct' && err instanceof Error && /^409\b/.test(err.message)) {
        setStaleRevision(expectedRevision)
      } else {
        setActionError(err instanceof Error ? err.message : 'Failed to save review action')
      }
    }
  }

  const isHidden = applicability === 'hidden'
  const isPendingApp = applicability === 'pending'
  const reviewMeta = answer ? REVIEW_LABELS[answer.review] : null
  const latestHistory = answer?.history?.at(-1)
  const correction = latestHistory?.by === 'professional' ? latestHistory : undefined
  const isCorrected = Boolean(correction) || answer?.review === 'corrected'
  const copilotValue = answer?.history?.find((entry) => entry.by === 'copilot')?.value
  const primarySourceKind = answer?.evidence[0]?.sourceKind
  const isReapplying = staleRevision !== null
  const canReapply = staleRevision === null || revision > staleRevision

  return (
    <div
      data-testid="checklist-item"
      data-item-id={item.id}
      className={cn(
        'relative rounded-xl border bg-surface p-3.5 transition-colors',
        isSelected ? 'border-primary ring-2 ring-primary/20' : 'border-border',
        isHidden && 'border-dashed bg-background/60 opacity-60',
        isPendingApp && 'border-dashed border-unknown/50 bg-background/40',
      )}
    >
      {highlightChanged && (
        <motion.div
          key={`rev-${item.id}-${revision}`}
          initial={{ opacity: 0.7 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.9 }}
          className="pointer-events-none absolute inset-0 rounded-xl bg-primary/15"
          aria-hidden
        />
      )}

      <div className="flex flex-wrap items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => select({ kind: 'item', id: item.id })}
          className="group min-w-0 flex-1 text-left focus-visible:rounded"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn('text-sm font-medium text-foreground group-hover:text-primary', isHidden && 'line-through')}>
              {item.title}
            </span>
            {'required' in item && item.required && (
              <span className="text-[11px] font-medium text-muted-foreground">· Required</span>
            )}
            {highlightChanged && (
              <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                Updated
              </span>
            )}
          </div>
          {'description' in item && item.description && (
            <p className="mt-0.5 text-xs text-muted-foreground">{cleanTemplateText(item.description)}</p>
          )}
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {isHidden ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground">
              <EyeOff className="size-3.5" aria-hidden />
              Hidden
            </span>
          ) : isPendingApp ? (
            <StatusChip status="pending" />
          ) : answer ? (
            <StatusChip status={answer.status} />
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-unknown/25 bg-unknown/10 px-2 py-0.5 text-xs font-medium text-unknown">
              <CircleHelp className="size-3.5" aria-hidden />
              Not analysed yet
            </span>
          )}

          {answer && !isHidden && <ConfidenceLabel value={answer.confidence} />}

          {reviewMeta && !isHidden && (
            <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium', reviewMeta.cls)}>
              {reviewMeta.label}
            </span>
          )}
        </div>
      </div>

      {isPendingApp && (
        <p className="mt-2 text-xs text-unknown">
          {dependsOn ? `Depends on: ${dependsOn}` : 'Applicability pending'}
        </p>
      )}

      {((!isHidden && !isPendingApp) || isReapplying) && (
        <div className="mt-2.5">
          {isReapplying && <p className="text-xs font-medium text-muted-foreground">Current published value</p>}
          <RenderedValue
            item={item}
            value={answer?.value}
            evidenceById={evidenceById}
            onSelectEvidence={(id) => select({ kind: 'evidence', id })}
          />
          {isCorrected && (
            <p className="mt-1 text-xs font-medium text-primary">
              Corrected by professional
              {correction && <> · <time dateTime={correction.at}>{new Date(correction.at).toLocaleString()}</time></>}
            </p>
          )}
          {isCorrected && (copilotValue !== undefined || Boolean(answer?.evidence.length)) && (
            <details className="mt-2 rounded-md border border-border bg-background/60 px-2.5 py-1.5 text-xs">
              <summary className="cursor-pointer text-muted-foreground">Previous value (copilot)</summary>
              <div className="mt-2 space-y-2">
                <RenderedValue
                  item={item}
                  value={copilotValue}
                  evidenceById={evidenceById}
                  onSelectEvidence={(id) => select({ kind: 'evidence', id })}
                />
                {answer?.evidence.map((ref, index) => (
                  <button
                    key={`${ref.evidenceId}-${index}`}
                    type="button"
                    onClick={() => select({ kind: 'evidence', id: ref.evidenceId, t: ref.tSeconds, seg: ref.segmentIndex })}
                    className="flex flex-wrap items-center gap-1.5 text-left text-primary hover:underline"
                  >
                    <SourceKindLabel kind={ref.sourceKind} />
                    {evidenceById.get(ref.evidenceId)?.label ?? ref.evidenceId}
                    {ref.tSeconds != null && <> · {formatTime(ref.tSeconds)}</>}
                    {ref.quote && <> · “{ref.quote}”</>}
                  </button>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      {answer && !isHidden && (answer.reason || answer.nextStep || (!isCorrected && answer.evidence.length > 0) || openFindings.length > 0) && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-xs text-muted-foreground">
          <div className="min-w-0 space-y-0.5">
            {answer.reason && <p className="text-foreground/90">{answer.reason}</p>}
            {answer.nextStep && (
              <p className="text-warning">
                Next: {answer.nextStep}
              </p>
            )}
            {openFindings.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {openFindings.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => select({ kind: 'finding', id: f.id })}
                    className="inline-flex items-center gap-1 rounded bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger hover:bg-danger/15"
                  >
                    Flag: {f.title}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!isCorrected && (
            <div className="flex shrink-0 items-center gap-2">
              {primarySourceKind && <SourceKindLabel kind={primarySourceKind} />}
              <button
                type="button"
                onClick={() => select({ kind: 'item', id: item.id })}
                className="tabular text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                {answer.evidence.length} {answer.evidence.length === 1 ? 'source' : 'sources'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      {isAnswerableItem(item) && !isHidden && !isPendingApp && !isReapplying && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {answer && (
            <button
              type="button"
              disabled={reviewMutation.isPending}
              onClick={() => runAction({ action: 'accept' })}
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                answer.review === 'accepted'
                  ? 'border-supported/40 bg-supported/15 text-supported'
                  : 'border-border bg-surface text-foreground hover:bg-background',
              )}
            >
              <Check className="size-3.5" aria-hidden />
              Accept
            </button>
          )}

          <button
            type="button"
            disabled={reviewMutation.isPending}
            onClick={() => {
              if (editingRevision === null) {
                onActed?.(item.id)
                setEditingRevision(revision)
              } else {
                closeEditor()
              }
              setRejectingRevision(null)
              setActionError(null)
            }}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground hover:bg-background"
          >
            <Pencil className="size-3.5" aria-hidden />
            {answer ? 'Correct' : 'Set answer'}
          </button>

          {answer && (
            <button
              type="button"
              disabled={reviewMutation.isPending}
              onClick={() => {
                if (rejectingRevision === null) onActed?.(item.id)
                setRejectingRevision((openedAt) => openedAt === null ? revision : null)
                closeEditor()
                setActionError(null)
              }}
              className={cn(
                'inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                answer.review === 'rejected'
                  ? 'border-danger/40 bg-danger/10 text-danger'
                  : 'border-border bg-surface text-foreground hover:bg-background',
              )}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Reject
            </button>
          )}
        </div>
      )}

      {isReapplying && (
        <p role="alert" className="mt-2 text-xs font-medium text-warning">
          This answer changed while you were editing
        </p>
      )}

      {editingRevision !== null && (
        <InlineEditor
          item={item}
          currentValue={answer?.value ?? null}
          evidenceById={evidenceById}
          isPending={reviewMutation.isPending}
          canSave={canReapply}
          isReapplying={isReapplying}
          onCancel={closeEditor}
          onSave={(value, note) => {
            if (!reviewMutation.isPending && canReapply) {
              void runAction({ action: 'correct', value, note }, isReapplying ? revision : editingRevision)
            }
          }}
        />
      )}

      {rejectingRevision !== null && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            runAction({ action: 'reject', note: rejectNote.trim() || undefined }, rejectingRevision)
          }}
          className="mt-3 space-y-2 rounded-lg border border-border bg-background p-3"
        >
          <label className="block text-xs font-medium text-foreground">
            Rejection note (optional)
            <input
              type="text"
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Why is this proposed answer wrong?"
              className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
            />
          </label>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={reviewMutation.isPending}
              className="rounded-md bg-danger px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
            >
              Confirm reject
            </button>
            <button
              type="button"
              onClick={() => setRejectingRevision(null)}
              className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {actionError && (
        <p role="alert" className="mt-2 rounded-md border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
          {actionError}
        </p>
      )}
    </div>
  )
}

function RenderedValue({
  item,
  value: v,
  evidenceById,
  onSelectEvidence,
}: {
  item: ChecklistItem
  value: AnswerValue | null | undefined
  evidenceById: Map<string, Evidence>
  onSelectEvidence: (id: string) => void
}) {
  if (v === undefined) {
    return <p className="text-xs italic text-muted-foreground">Not analysed yet</p>
  }

  if (item.type === 'Radio') {
    const selectedId = v?.type === 'radio' ? v.partId : null
    const part = selectedId ? item.parts.find((p) => p.id === selectedId) : null
    return part ? (
      <p className="text-sm font-medium text-foreground">{part.text}</p>
    ) : (
      <p className="text-xs italic text-muted-foreground">No option selected</p>
    )
  }

  if (item.type === 'Checkbox') {
    const selectedIds = v?.type === 'checkbox' ? v.partIds : []
    const checkedParts = item.parts.filter((p) => selectedIds.includes(p.id))
    const uncheckedRequired = item.parts.filter((p) => p.required && !selectedIds.includes(p.id))
    return (
      <div className="space-y-1.5">
        {checkedParts.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {checkedParts.map((p) => (
              <li
                key={p.id}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium text-foreground"
              >
                <CheckSquare className="size-3.5 text-supported" aria-hidden />
                {p.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs italic text-muted-foreground">No options checked</p>
        )}
        <p className="text-[11px] text-muted-foreground tabular">
          {checkedParts.length} of {item.parts.length} selected
          {checkedParts.length > 0 && checkedParts.length < item.parts.length ? ' · Partial selection (not claimed complete)' : ''}
          {uncheckedRequired.length > 0 ? ` · ${uncheckedRequired.length} required unchecked` : ''}
        </p>
      </div>
    )
  }

  if (item.type === 'Freetext') {
    const text = v?.type === 'text' ? v.text.trim() : ''
    return text ? (
      <p className="whitespace-pre-wrap rounded-md bg-background px-2.5 py-1.5 text-sm text-foreground">{text}</p>
    ) : (
      <p className="text-xs italic text-muted-foreground">No text recorded</p>
    )
  }

  if (item.type === 'Image') {
    const slots = v?.type === 'image' ? v.slots : {}
    return (
      <div className="space-y-2">
        {item.parts.map((part) => {
          const ids = slots[part.id] ?? []
          return (
            <div key={part.id} className="rounded-lg border border-border/80 bg-background/60 p-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">
                  {part.title}
                  {part.required && <span className="ml-1 text-muted-foreground">· Required</span>}
                </span>
                <span className="tabular text-muted-foreground">
                  {ids.length} / {part.maxAttachments}
                </span>
              </div>
              {ids.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {ids.map((eid) => {
                    const ev = evidenceById.get(eid)
                    return ev ? (
                      <EvidenceThumb
                        key={eid}
                        evidence={ev}
                        size="sm"
                        onClick={() => onSelectEvidence(ev.id)}
                      />
                    ) : (
                      <span
                        key={eid}
                        className="inline-flex h-12 items-center rounded-lg border border-border bg-surface px-2 text-xs text-muted-foreground"
                      >
                        {eid}
                      </span>
                    )
                  })}
                </div>
              ) : (
                <p className="mt-1.5 text-xs italic text-muted-foreground">No photos assigned yet</p>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return null
}

function InlineEditor({
  item,
  currentValue,
  evidenceById,
  isPending,
  canSave,
  isReapplying,
  onCancel,
  onSave,
}: {
  item: ChecklistItem
  currentValue: AnswerValue | null
  evidenceById: Map<string, Evidence>
  isPending: boolean
  canSave: boolean
  isReapplying: boolean
  onCancel: () => void
  onSave: (value: AnswerValue, note?: string) => void
}) {
  const [note, setNote] = useState('')
  const footer = <EditorFooter {...{ note, setNote, isPending, canSave, isReapplying, onCancel }} />
  const save = (value: AnswerValue) => onSave(value, note.trim() || undefined)

  if (item.type === 'Radio') {
    return (
      <RadioEditor
        item={item}
        initial={currentValue?.type === 'radio' ? currentValue.partId : null}
        footer={footer}
        onSave={save}
      />
    )
  }
  if (item.type === 'Checkbox') {
    return (
      <CheckboxEditor
        item={item}
        initial={currentValue?.type === 'checkbox' ? currentValue.partIds : []}
        footer={footer}
        onSave={save}
      />
    )
  }
  if (item.type === 'Freetext') {
    return (
      <FreetextEditor
        item={item}
        initial={currentValue?.type === 'text' ? currentValue.text : ''}
        footer={footer}
        onSave={save}
      />
    )
  }
  if (item.type === 'Image') {
    return (
      <ImageEditor
        item={item}
        initial={currentValue?.type === 'image' ? currentValue.slots : {}}
        evidenceById={evidenceById}
        footer={footer}
        onSave={save}
      />
    )
  }
  return null
}

function EditorFooter({
  note,
  setNote,
  isPending,
  canSave,
  isReapplying,
  onCancel,
}: {
  note: string
  setNote: (s: string) => void
  isPending: boolean
  canSave: boolean
  isReapplying: boolean
  onCancel: () => void
}) {
  return (
    <div className="space-y-2 border-t border-border pt-2">
      <label className="block text-xs font-medium text-muted-foreground">
        Correction note (optional)
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Add context for the planner"
          className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
        />
      </label>
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={isPending || !canSave}
          className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          <Check className="size-3.5" aria-hidden />
          {isPending ? 'Saving…' : isReapplying ? 'Re-apply correction' : 'Save correction'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground"
        >
          <X className="size-3.5" aria-hidden />
          {isReapplying ? 'Discard draft' : 'Cancel'}
        </button>
      </div>
    </div>
  )
}

function RadioEditor({
  item,
  initial,
  footer,
  onSave,
}: {
  item: RadioItem
  initial: string | null
  footer: React.ReactNode
  onSave: (value: AnswerValue) => void
}) {
  const [partId, setPartId] = useState<string | null>(initial)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ type: 'radio', partId })
      }}
      className="mt-3 space-y-2.5 rounded-lg border border-border bg-background p-3"
    >
      <p className="text-xs font-medium text-foreground">Select permitted option</p>
      {item.isDropdown ? (
        <select
          aria-label={item.title}
          value={partId ?? ''}
          onChange={(e) => setPartId(e.target.value || null)}
          className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground"
        >
          <option value="">— None selected —</option>
          {item.parts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.text}
            </option>
          ))}
        </select>
      ) : (
        <div className="space-y-1">
          {item.parts.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-surface">
              <input
                type="radio"
                name={`radio-${item.id}`}
                checked={partId === p.id}
                onChange={() => setPartId(p.id)}
              />
              <span className="text-foreground">{p.text}</span>
            </label>
          ))}
        </div>
      )}
      {footer}
    </form>
  )
}

function CheckboxEditor({
  item,
  initial,
  footer,
  onSave,
}: {
  item: CheckboxItem
  initial: string[]
  footer: React.ReactNode
  onSave: (value: AnswerValue) => void
}) {
  const [selected, setSelected] = useState<string[]>(initial)
  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ type: 'checkbox', partIds: selected })
      }}
      className="mt-3 space-y-2.5 rounded-lg border border-border bg-background p-3"
    >
      <p className="text-xs font-medium text-foreground">Select all that apply</p>
      <div className="space-y-1">
        {item.parts.map((p) => {
          const checked = selected.includes(p.id)
          return (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-surface">
              <input type="checkbox" checked={checked} onChange={() => toggle(p.id)} />
              {checked ? (
                <CheckSquare className="size-3.5 text-primary" aria-hidden />
              ) : (
                <Square className="size-3.5 text-muted-foreground" aria-hidden />
              )}
              <span className="text-foreground">{p.text}</span>
              {p.required && <span className="text-[11px] text-muted-foreground">· Required</span>}
            </label>
          )
        })}
      </div>
      {footer}
    </form>
  )
}

function FreetextEditor({
  item,
  initial,
  footer,
  onSave,
}: {
  item: FreetextItem
  initial: string
  footer: React.ReactNode
  onSave: (value: AnswerValue) => void
}) {
  const [text, setText] = useState(initial)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ type: 'text', text })
      }}
      className="mt-3 space-y-2.5 rounded-lg border border-border bg-background p-3"
    >
      <label className="block text-xs font-medium text-foreground">
        Answer text
        {item.isSingleLine ? (
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-foreground"
          />
        ) : (
          <textarea
            rows={item.rows || 3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-foreground"
          />
        )}
      </label>
      {footer}
    </form>
  )
}

function ImageEditor({
  item,
  initial,
  evidenceById,
  footer,
  onSave,
}: {
  item: ImageItem
  initial: Record<string, string[]>
  evidenceById: Map<string, Evidence>
  footer: React.ReactNode
  onSave: (value: AnswerValue) => void
}) {
  const [slots, setSlots] = useState<Record<string, string[]>>(() => structuredClone(initial))
  const visualEvidence = [...evidenceById.values()].filter((e) => e.kind === 'photo' || e.kind === 'video')

  const toggleInSlot = (partId: string, evidenceId: string, max: number) => {
    setSlots((prev) => {
      const cur = prev[partId] ?? []
      if (cur.includes(evidenceId)) {
        return { ...prev, [partId]: cur.filter((x) => x !== evidenceId) }
      }
      if (cur.length >= max) return prev
      return { ...prev, [partId]: [...cur, evidenceId] }
    })
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ type: 'image', slots })
      }}
      className="mt-3 space-y-2.5 rounded-lg border border-border bg-background p-3"
    >
      <p className="text-xs font-medium text-foreground">Assign site photos or video frames to slots</p>
      {item.parts.map((part) => {
        const assigned = slots[part.id] ?? []
        return (
          <div key={part.id} className="space-y-1.5 rounded-md border border-border bg-surface p-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-foreground">{part.title}</span>
              <span className="tabular text-muted-foreground">
                {assigned.length} / {part.maxAttachments}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {visualEvidence.map((ev) => {
                const active = assigned.includes(ev.id)
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => toggleInSlot(part.id, ev.id, part.maxAttachments)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded border px-2 py-1 text-xs transition-colors',
                      active
                        ? 'border-primary bg-primary/10 font-medium text-primary'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {ev.label}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
      {footer}
    </form>
  )
}
