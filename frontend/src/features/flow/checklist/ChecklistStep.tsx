import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Pencil } from 'lucide-react'
import { useNavigate } from 'react-router'
import { keys, useReviewAnswer } from '@/api/hooks'
import type { AnswerValue, Evidence, EvidenceRef, ItemAnswer, SiteSnapshot, SourceKind } from '@/api/types'
import { Button } from '@/components/Button'
import { cn } from '@/lib/utils'
import {
  buildItemLookup,
  cleanTemplateText,
  getItemVisibility,
  isAnswerableItem,
  isItemAnswered,
  needsAttention,
} from './checklistHelpers'
import { FlowLayout } from '../FlowLayout'
import { FooterLink } from '../FooterLink'
import { EvidenceDrawer, useEvidenceDrawer } from '../evidence-drawer'
import { stepPath } from '../steps'
import { ChecklistEditor } from './ChecklistEditor'
import { ChecklistValue } from './ChecklistValue'

// "Needs you" lists this many items; the rest sit behind one quiet link.
const VISIBLE_ITEMS = 5

const statusLabels = {
  conflict: 'Conflict',
  missing: 'Missing',
  needs_human: 'Needs review',
} as const

const sourceLabels: Record<SourceKind, string> = {
  seen: 'Seen',
  said: 'Reported',
  inferred: 'Inferred',
  external: 'External source',
  confirmed: 'Confirmed by a professional',
}

function sourceLabel(ref: EvidenceRef, source: Evidence | undefined) {
  if (ref.sourceKind === 'said') {
    const speaker = source?.segments?.find((segment) => segment.index === ref.segmentIndex)
    if (speaker?.role === 'homeowner' || (source?.kind === 'note' && source.contributor === 'homeowner')) {
      return 'Said by homeowner'
    }
  }
  return sourceLabels[ref.sourceKind]
}

function answerStatus(answer: ItemAnswer | undefined) {
  if (answer?.review === 'reopened') return 'Reopened'
  if (answer?.status && answer.status !== 'filled') return statusLabels[answer.status]
}

export function ChecklistStep({ snapshot }: { snapshot: SiteSnapshot }) {
  return <SiteChecklist key={snapshot.site.id} snapshot={snapshot} />
}

function SiteChecklist({ snapshot }: { snapshot: SiteSnapshot }) {
  const { site, answers, checklist, evidence, readiness, revision } = snapshot
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const review = useReviewAnswer(site.id)
  const drawer = useEvidenceDrawer()
  const [editor, setEditor] = useState<{ itemId: string; revision: number } | null>(null)
  const [staleRevision, setStaleRevision] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [savedItem, setSavedItem] = useState<string | null>(null)
  const savedNote = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (savedItem) savedNote.current?.focus()
  }, [savedItem])

  const evidenceById = new Map(evidence.map((entry) => [entry.id, entry]))
  const missingRequired = new Set(readiness.missingRequired)
  const itemsById = buildItemLookup(checklist)
  const blocks = checklist.blocks.map((block) => ({
    name: checklist.blocks.filter((entry) => entry.name === block.name).length > 1 && block.segments.length === 1
      ? `${block.name} (${block.segments[0].name})`
      : block.name,
    rows: block.segments.flatMap((segment) => segment.items.map((item) => {
      const visibility = getItemVisibility(item, segment, block, answers)
      const answer = answers[item.id]
      const answerable = isAnswerableItem(item)
      const needsYou = answerable && visibility.applicability === 'shown'
        && (missingRequired.has(item.id) || needsAttention(answer))
      return { item, answer, answerable, needsYou, ...visibility }
    })),
  }))
  const allRows = blocks.flatMap(({ rows }) => rows)
  const attentionRows = allRows.filter((row) => row.needsYou)
  const activeRows = allRows.filter((row) => row.needsYou || row.item.id === editor?.itemId)
  const repeatedTitles = new Set<string>()
  const seenTitles = new Set<string>()
  for (const { item } of activeRows) {
    if (seenTitles.has(item.title)) repeatedTitles.add(item.title)
    seenTitles.add(item.title)
  }
  const count = attentionRows.length
  const listedRows = showAll
    ? activeRows
    : activeRows.filter((row, index) => index < VISIBLE_ITEMS || row.item.id === editor?.itemId)
  const hiddenCount = activeRows.length - listedRows.length

  const open = (itemId: string) => {
    setEditor({ itemId, revision })
    setSavedItem(null)
  }
  const close = () => {
    setEditor(null)
    setStaleRevision(null)
    setError(null)
  }
  const save = async (value: AnswerValue) => {
    if (!editor || review.isPending) return
    const expectedRevision = staleRevision === null ? editor.revision : revision
    setError(null)
    try {
      await review.mutateAsync({ itemId: editor.itemId, cmd: { action: 'correct', value }, expectedRevision })
      setSavedItem(itemsById.get(editor.itemId)?.item.title ?? null)
      close()
    } catch (cause) {
      if (cause instanceof Error && /^409\b/.test(cause.message)) {
        setStaleRevision(expectedRevision)
      } else {
        setError(cause instanceof Error ? cause.message : 'Could not save this answer.')
      }
    }
  }
  const latestAvailable = staleRevision !== null && revision > staleRevision

  return (
    <FlowLayout
      snapshot={snapshot}
      step="checklist"
      title="Finish the checklist"
      lead={`${readiness.answered} of ${readiness.applicable} answered. ${count} ${count === 1 ? 'item needs' : 'items need'} you.`}
      back={<FooterLink to={stepPath(site.id, 'review')}>← Back to review</FooterLink>}
      primary={
        <Button variant="primary" onClick={() => navigate(stepPath(site.id, 'handover'))}>
          Continue to handover →
        </Button>
      }
    >
      <section aria-labelledby="checklist-needs-you">
        <h2 id="checklist-needs-you" className="text-lg font-semibold">Needs you</h2>
        <p ref={savedNote} tabIndex={-1} role="status" className="text-sm text-muted-foreground empty:hidden">
          {savedItem && `Saved · ${cleanTemplateText(savedItem)}`}
        </p>
        {activeRows.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No items need your input.</p>}
        {activeRows.length > 0 && (
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {listedRows.map(({ item, answer, applicability }) => {
              const editing = editor?.itemId === item.id
              const status = answerStatus(answer) ?? (!answer && missingRequired.has(item.id) ? 'Missing' : undefined)
              const title = cleanTemplateText(item.title)
              const context = repeatedTitles.has(item.title) && itemsById.get(item.id)?.segmentName
              return (
                <li key={item.id} className="group relative py-1.5">
                  <div className={cn('-mx-3 flex items-start justify-between gap-4 rounded-lg px-3 py-2', !editing && 'group-hover:bg-surface group-focus-within:bg-surface')}>
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="text-sm font-medium">
                        {editing ? (
                          <>
                            {title}
                            {context && <span className="font-normal text-muted-foreground"> · {context}</span>}
                          </>
                        ) : (
                          // The whole row is the click target (stretched over it); Enter and Space work as on any button.
                          <button
                            type="button"
                            disabled={Boolean(editor)}
                            aria-label={`Edit ${title}${context ? ` (${context})` : ''}`}
                            onClick={() => open(item.id)}
                            data-edit-item={item.id}
                            className="text-left font-medium outline-none after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:after:outline-2 focus-visible:after:outline-primary"
                          >
                            {title}
                            {context && <span className="font-normal text-muted-foreground"> · {context}</span>}
                          </button>
                        )}
                      </h3>
                      <p className="whitespace-pre-wrap break-words text-sm">
                        <ChecklistValue item={item} value={answer?.value} evidenceById={evidenceById} />
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {[status, answer?.reason || answer?.nextStep].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {!editing && (
                      <Pencil
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                      />
                    )}
                  </div>
                  {editing && (
                    <>
                      {staleRevision !== null && (
                        <div role="alert" className="mt-3 text-sm text-muted-foreground">
                          {latestAvailable ? (
                            <>
                              <p>The site changed while you were editing. Your draft is still below.</p>
                              <p>
                                Current answer: <ChecklistValue item={item} value={answer?.value} evidenceById={evidenceById} />
                              </p>
                            </>
                          ) : (
                            <>
                              <p>The site changed. Refresh the answer to compare it with your draft.</p>
                              <Button variant="link" onClick={() => queryClient.invalidateQueries({ queryKey: keys.snapshot(site.id) })}>
                                Refresh answer
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                      {applicability !== 'shown' && (
                        <p className="mt-3 text-sm text-muted-foreground">Applicability changed while you were editing.</p>
                      )}
                      {error && <p role="alert" className="mt-3 text-sm text-muted-foreground">{error}</p>}
                      <ChecklistEditor
                        item={item}
                        initialValue={answer?.value}
                        evidence={evidence}
                        busy={review.isPending}
                        stale={staleRevision !== null}
                        waitingForRevision={applicability !== 'shown' || (staleRevision !== null && !latestAvailable)}
                        onSave={save}
                        onCancel={() => {
                          close()
                          // The row's button is back after this render; hand focus to it.
                          requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-edit-item="${CSS.escape(item.id)}"]`)?.focus())
                        }}
                      />
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {activeRows.length > VISIBLE_ITEMS && (
          <Button variant="link" className="mt-3 text-muted-foreground hover:text-foreground" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
            {showAll ? 'Show fewer' : `Show ${hiddenCount} more`}
          </Button>
        )}
      </section>

      <section aria-labelledby="checklist-everything-else" className="mt-8">
        <h2 id="checklist-everything-else" className="text-lg font-semibold">Everything else</h2>
        <div className="mt-2 divide-y divide-border border-y border-border">
          {blocks.map(({ name, rows }, index) => {
            const shown = rows.filter((row) => row.answerable && row.applicability === 'shown')
            const answered = shown.filter(({ answer }) => isItemAnswered(answer)).length
            const otherRows = rows.filter((row) => (
              !row.needsYou && row.item.id !== editor?.itemId && row.applicability !== 'hidden'
              && (row.answerable || row.item.type === 'Signature')
            ))
            return (
              <details key={index} className="group">
                <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 py-3 text-sm [&::-webkit-details-marker]:hidden">
                  <span>
                    <span className="font-medium">{name}</span>
                    <span className="text-muted-foreground"> · {answered} of {shown.length} answered</span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 self-center text-muted-foreground group-open:rotate-90" />
                </summary>
                {otherRows.length === 0 ? (
                  <p className="pb-3 pl-4 text-sm text-muted-foreground">No other items in this block.</p>
                ) : (
                  <ul className="mb-3 divide-y divide-border border-l border-border pl-4">
                    {otherRows.map(({ item, answer, applicability, dependsOn }) => {
                      const pending = applicability === 'pending'
                      const question = dependsOn && itemsById.get(dependsOn)?.item.title
                      const meta = [
                        !pending && answerStatus(answer),
                        !pending && answer?.review === 'corrected' && 'Corrected by a professional',
                      ].filter(Boolean).join(' · ')
                      return (
                        <li key={item.id} className="space-y-0.5 py-2.5">
                          <p className="text-sm font-medium">{cleanTemplateText(item.title)}</p>
                          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                            {item.type === 'Signature' || !pending
                              ? <ChecklistValue item={item} value={answer?.value} evidenceById={evidenceById} />
                              : null}
                            {pending && (
                              <span className="block">
                                Depends on: {question ? cleanTemplateText(question) : 'an earlier answer'}
                              </span>
                            )}
                          </p>
                          {item.type !== 'Signature' && meta && <p className="text-xs text-muted-foreground">{meta}</p>}
                          {!pending && item.type !== 'Signature' && answer && answer.evidence.length > 0 && (
                            <ul aria-label="Sources" className="space-y-1 text-xs text-muted-foreground">
                              {answer.evidence.map((ref, index) => {
                                const source = evidenceById.get(ref.evidenceId)
                                return (
                                  <li key={index}>
                                    {sourceLabel(ref, source)}{' · '}
                                    <button
                                      type="button"
                                      className="text-left text-primary underline-offset-4 hover:underline focus-visible:underline"
                                      onClick={() => drawer.open({ id: ref.evidenceId, t: ref.tSeconds, seg: ref.segmentIndex })}
                                    >
                                      {ref.quote ? `“${ref.quote}”` : source?.label ?? ref.evidenceId}
                                    </button>
                                  </li>
                                )
                              })}
                            </ul>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </details>
            )
          })}
        </div>
      </section>
      <EvidenceDrawer snapshot={snapshot} />
    </FlowLayout>
  )
}
