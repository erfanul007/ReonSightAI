import { useEffect, useId, useRef, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { api } from '@/api'
import { useFindingAction } from '@/api/hooks'
import { HTTP_MODE } from '@/api/http/client'
import type { ClarificationControl, Finding, Invitation, SiteSnapshot } from '@/api/types'
import { Button } from '@/components/Button'
import { buildItemLookup } from '../checklist/checklistHelpers'
import type { EvidenceTarget } from '../evidence-drawer/useEvidenceDrawer'
import { FindingEvidence } from './FindingEvidence'
import { FixAnswer, isEditable } from './FixAnswer'
import { ProfessionalAnswerFields, ProfessionalAnswerSubmit } from './ProfessionalAnswer'
import { useProfessionalAnswer } from './useProfessionalAnswer'

type Panel = 'resolve' | 'dismiss' | 'fix' | 'ask' | null

const PHOTO_WORDS = /photo|picture|image/i

const STALE_TEXT = 'This finding changed while you were writing. Review it again.'

const errorText = (err: unknown, fallback: string) => {
  if (err instanceof Error && /^409\b/.test(err.message)) {
    return 'The visit changed while you were reading. It is up to date now. Try again.'
  }
  return err instanceof Error ? err.message : fallback
}

/**
 * One finding on one surface: what it is, why it matters, what it rests on, what to do next.
 * Actions: primary Resolve/Confirm, secondary Ask homeowner / Fix answer (or the typed answer form), link Dismiss.
 */
export function FindingCard({
  snapshot,
  finding,
  outcome,
  onDecided,
  onOpenEvidence,
}: {
  snapshot: SiteSnapshot
  finding: Finding
  /** One line shown in place of the actions once the finding was decided. */
  outcome?: string
  onDecided: (outcome: string) => void
  onOpenEvidence: (target: EvidenceTarget) => void
}) {
  const siteId = snapshot.site.id
  const mutation = useFindingAction(siteId)
  const [panel, setPanel] = useState<Panel>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [invite, setInvite] = useState<Invitation | null>(null)
  const [copied, setCopied] = useState(false)
  // The revision the note was opened against: a decision is only saved against what the user actually reviewed.
  const [noteRevision, setNoteRevision] = useState<number | null>(null)
  const outcomeRef = useRef<HTMLParagraphElement>(null)
  const savedRef = useRef<HTMLParagraphElement>(null)
  const formId = useId()
  const noteId = useId()

  const linked = snapshot.clarifications.filter((c) => c.findingId === finding.id)
  const professional = linked.find((c) => c.respondent === 'professional')
  const openProfessional = professional?.state === 'open' ? professional : undefined
  const openHomeowner = linked.find((c) => c.respondent === 'homeowner' && c.state === 'open')
  const homeownerRequest = openHomeowner ?? linked.find((c) => c.respondent === 'homeowner')
  const proAnswer = useProfessionalAnswer(siteId, openProfessional)

  const items = buildItemLookup(snapshot.checklist)
  const fixItemId = finding.itemIds.find((id) => isEditable(items.get(id)?.item))
  const fixItem = fixItemId ? items.get(fixItemId)?.item : undefined
  // The backend cannot create a homeowner request (`request_evidence`), so live data only offers Ask homeowner
  // for a request that already exists; otherwise the professional's own next step is shown.
  const askHomeowner = (finding.actor === 'homeowner' || finding.evidence.length === 0) && (!HTTP_MODE || Boolean(openHomeowner))
  const secondary: 'ask' | 'fix' | null = professional
    ? null
    : askHomeowner
      ? 'ask'
      : fixItem && isEditable(fixItem)
        ? 'fix'
        : null

  const decided = Boolean(outcome)
  const busy = mutation.isPending
  const stale = noteRevision !== null && noteRevision !== snapshot.revision

  // The control that was focused unmounts with the decision; the outcome line takes over.
  useEffect(() => {
    if (outcome) outcomeRef.current?.focus()
  }, [outcome])
  useEffect(() => {
    if (saved) savedRef.current?.focus()
  }, [saved])

  function openPanel(next: Panel) {
    const writesNote = next === 'resolve' || next === 'dismiss'
    // A note written for one decision never carries over to the other, and a closed note is dropped.
    if (panel !== next && (writesNote || panel === 'resolve' || panel === 'dismiss')) setNote('')
    if (panel !== next || !writesNote) setNoteRevision(writesNote ? snapshot.revision : null)
    setPanel(next)
  }

  /** True when the finding changed under the open note: the note stays and the user confirms again on purpose. */
  function needsReconfirm() {
    if (!stale) return false
    setNoteRevision(snapshot.revision)
    return true
  }

  async function decide(cmd: { action: 'accept'; note?: string } | { action: 'dismiss'; note: string }, text: string) {
    setError(null)
    try {
      await mutation.mutateAsync({ findingId: finding.id, cmd })
      onDecided(text)
    } catch (err) {
      setError(errorText(err, 'Could not save this decision'))
    }
  }

  function primary() {
    // The dismiss form has its own re-confirm; here only a stale resolve note holds the primary back.
    if (panel === 'resolve' && needsReconfirm()) return
    const text = note.trim()
    if (finding.blocksReadiness) {
      if (panel !== 'resolve') {
        openPanel('resolve')
        return
      }
      if (text) void decide({ action: 'accept', note: text }, 'Resolved. Your note is kept for the handover.')
      return
    }
    void decide({ action: 'accept' }, 'Confirmed.')
  }

  async function askTheHomeowner() {
    openPanel('ask')
    setError(null)
    setCopied(false)
    try {
      if (!homeownerRequest) {
        const question = finding.nextStep || finding.title
        const control: ClarificationControl = PHOTO_WORDS.test(`${finding.title} ${question}`)
          ? { type: 'upload', accept: 'photo' }
          : { type: 'text' }
        await mutation.mutateAsync({
          findingId: finding.id,
          cmd: { action: 'request_evidence', clarification: { findingId: finding.id, question, control, respondent: 'homeowner' } },
        })
      }
      setInvite(await api.createInvitation(siteId))
    } catch (err) {
      setError(errorText(err, 'Could not create the invite link'))
    }
  }

  async function copyInvite() {
    if (!invite) return
    try {
      await navigator.clipboard.writeText(invite.url)
      setCopied(true)
    } catch {
      // Clipboard can be blocked; the link stays visible to copy by hand.
    }
  }

  const dismissNeedsNote = panel === 'dismiss' && !note.trim()

  return (
    <article aria-labelledby={`${formId}-title`} className="rounded-xl border border-border bg-surface p-5">
      <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
        {finding.blocksReadiness && (
          <span className="inline-flex items-center gap-1.5 font-medium text-danger">
            <ShieldAlert className="size-4" aria-hidden />
            Blocks planning
          </span>
        )}
        <span>{finding.certainty === 'suspected' ? 'Suspected' : 'Established'}</span>
      </p>

      <h2
        id={`${formId}-title`}
        tabIndex={-1}
        data-finding-title
        className="mt-1.5 text-xl font-semibold tracking-tight text-foreground outline-none"
      >
        {finding.title}
      </h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{finding.whyItMatters}</p>

      <div className="mt-4">
        <FindingEvidence snapshot={snapshot} finding={finding} onOpen={onOpenEvidence} />
      </div>

      <p className="mt-4 text-[15px] leading-relaxed text-foreground">
        <span className="font-medium">Next step</span> <span className="text-muted-foreground">{finding.nextStep}</span>
      </p>

      {professional && !openProfessional && !decided && (
        <p className="mt-3 text-sm text-muted-foreground">
          {professional.state === 'unknown' ? 'Marked as unknown.' : 'Answer saved.'}
        </p>
      )}
      {homeownerRequest && !invite && !decided && (
        <p className="mt-3 text-sm text-muted-foreground">
          {homeownerRequest.state === 'open'
            ? 'Asked the homeowner. Waiting for an answer.'
            : homeownerRequest.state === 'unknown'
              ? 'Marked as unknown by the homeowner.'
              : 'The homeowner answered.'}
        </p>
      )}
      {openProfessional && (
        <div className="mt-4">
          <ProfessionalAnswerFields
            clarification={openProfessional}
            state={proAnswer}
            formId={formId}
            onSaved={() => onDecided(proAnswer.unknown ? 'Marked as unknown.' : 'Answer saved.')}
          />
        </div>
      )}
      {saved && !decided && (
        <p ref={savedRef} tabIndex={-1} role="status" className="mt-3 text-sm text-muted-foreground outline-none">
          {saved}
        </p>
      )}

      {panel === 'fix' && fixItem && isEditable(fixItem) && (
        <div className="mt-4">
          <FixAnswer
            siteId={siteId}
            item={fixItem}
            answer={snapshot.answers[fixItem.id]}
            revision={snapshot.revision}
            onSaved={() => {
              openPanel(null)
              setSaved('Answer saved.')
            }}
            onCancel={() => openPanel(null)}
          />
        </div>
      )}

      {panel === 'ask' && invite && (
        <div className="mt-4 space-y-1">
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-foreground">
            <code className="break-all">{invite.url}</code>
            <Button variant="link" onClick={() => void copyInvite()}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </p>
          {!HTTP_MODE && <p className="text-sm text-muted-foreground">Open it in a normal window of the same browser.</p>}
        </div>
      )}

      {(panel === 'resolve' || panel === 'dismiss') && !decided && (
        <div className="mt-4 space-y-3">
          <label htmlFor={noteId} className="block text-[15px] font-medium text-foreground">
            {panel === 'resolve' ? 'How was this resolved?' : 'Why does this not apply?'}
          </label>
          <textarea
            id={noteId}
            required
            rows={2}
            autoFocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className="block w-full rounded-lg border border-border bg-surface px-3 py-2 text-[15px] text-foreground"
          />
          {stale && (
            <p role="alert" className="text-sm text-danger">
              {STALE_TEXT}
            </p>
          )}
          {panel === 'dismiss' && (
            <div className="flex items-center gap-4">
              <Button
                disabled={dismissNeedsNote || busy}
                onClick={() => {
                  if (needsReconfirm()) return
                  void decide({ action: 'dismiss', note: note.trim() }, 'Dismissed. Your reason is kept.')
                }}
              >
                {stale ? 'Confirm again' : 'Confirm dismiss'}
              </Button>
              <Button variant="link" onClick={() => openPanel(null)}>
                Cancel
              </Button>
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      )}

      {decided ? (
        <p
          ref={outcomeRef}
          tabIndex={-1}
          role="status"
          className="mt-5 border-t border-border pt-4 text-[15px] text-foreground outline-none"
        >
          {outcome}
        </p>
      ) : (
        <div
          role="group"
          aria-label="Finding actions"
          data-testid="finding-actions"
          className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4"
        >
          <Button
            variant="primary"
            disabled={busy || (panel === 'resolve' && !note.trim())}
            onClick={primary}
          >
            {stale && panel === 'resolve' ? 'Confirm again' : finding.blocksReadiness ? 'Resolve' : 'Confirm'}
          </Button>
          {openProfessional ? (
            <ProfessionalAnswerSubmit state={proAnswer} formId={formId} />
          ) : secondary === 'ask' ? (
            <Button disabled={busy} onClick={() => void askTheHomeowner()}>
              Ask homeowner
            </Button>
          ) : secondary === 'fix' ? (
            <Button disabled={busy} onClick={() => openPanel(panel === 'fix' ? null : 'fix')}>
              Fix answer
            </Button>
          ) : null}
          <Button
            variant="link"
            className="ml-auto text-muted-foreground hover:text-foreground"
            aria-expanded={panel === 'dismiss'}
            onClick={() => openPanel(panel === 'dismiss' ? null : 'dismiss')}
          >
            Dismiss
          </Button>
        </div>
      )}
    </article>
  )
}
