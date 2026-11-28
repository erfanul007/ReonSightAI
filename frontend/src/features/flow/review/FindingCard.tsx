import { useId, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { api } from '@/api'
import { useFindingAction } from '@/api/hooks'
import { HTTP_MODE } from '@/api/http/client'
import type { ClarificationControl, Finding, Invitation, SiteSnapshot } from '@/api/types'
import { Button } from '@/components/Button'
import { findChecklistItem } from '@/features/workspace/areaMeta'
import type { EvidenceTarget } from '../evidence-drawer/useEvidenceDrawer'
import { FindingEvidence } from './FindingEvidence'
import { FixAnswer, isEditable } from './FixAnswer'
import { ProfessionalAnswerFields, ProfessionalAnswerSubmit } from './ProfessionalAnswer'
import { useProfessionalAnswer } from './useProfessionalAnswer'

type Panel = 'resolve' | 'dismiss' | 'fix' | 'ask' | null

const PHOTO_WORDS = /photo|picture|image/i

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
  const formId = useId()
  const noteId = useId()

  const linked = snapshot.clarifications.filter((c) => c.findingId === finding.id)
  const professional = linked.find((c) => c.respondent === 'professional')
  const openProfessional = professional?.state === 'open' ? professional : undefined
  const homeownerRequest = linked.find((c) => c.respondent === 'homeowner')
  const proAnswer = useProfessionalAnswer(siteId, openProfessional)

  const fixItemId = finding.itemIds.find((id) => isEditable(findChecklistItem(snapshot.checklist, id)?.item))
  const fixItem = fixItemId ? findChecklistItem(snapshot.checklist, fixItemId)?.item : undefined
  const askHomeowner = finding.actor === 'homeowner' || finding.evidence.length === 0
  const secondary: 'ask' | 'fix' | null = professional
    ? null
    : askHomeowner
      ? 'ask'
      : fixItem && isEditable(fixItem)
        ? 'fix'
        : null

  const decided = Boolean(outcome)
  const busy = mutation.isPending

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
    const text = note.trim()
    if (finding.blocksReadiness) {
      if (panel !== 'resolve') {
        setPanel('resolve')
        return
      }
      if (text) void decide({ action: 'accept', note: text }, 'Resolved. Your note is kept for the handover.')
      return
    }
    void decide({ action: 'accept' }, 'Confirmed.')
  }

  async function askTheHomeowner() {
    setPanel('ask')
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
    <article aria-labelledby={`${formId}-title`} className="rounded-xl border border-border bg-surface p-6 sm:p-8">
      <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
        {finding.blocksReadiness && (
          <span className="inline-flex items-center gap-1.5 font-medium text-danger">
            <ShieldAlert className="size-4" aria-hidden />
            Blocks planning
          </span>
        )}
        <span>{finding.certainty === 'suspected' ? 'Suspected' : 'Established'}</span>
      </p>

      <h2 id={`${formId}-title`} className="mt-2 text-xl font-semibold tracking-tight text-foreground">
        {finding.title}
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{finding.whyItMatters}</p>

      <div className="mt-6">
        <FindingEvidence snapshot={snapshot} finding={finding} onOpen={onOpenEvidence} />
      </div>

      <p className="mt-6 text-[15px] leading-relaxed text-foreground">
        <span className="font-medium">Next step</span> <span className="text-muted-foreground">{finding.nextStep}</span>
      </p>

      {professional && !openProfessional && (
        <p className="mt-3 text-sm text-muted-foreground">
          {professional.state === 'unknown' ? 'Marked as unknown.' : 'Answer saved.'}
        </p>
      )}
      {homeownerRequest && !invite && (
        <p className="mt-3 text-sm text-muted-foreground">
          {homeownerRequest.state === 'open' ? 'Asked the homeowner. Waiting for an answer.' : 'The homeowner answered.'}
        </p>
      )}
      {openProfessional && (
        <div className="mt-6">
          <ProfessionalAnswerFields
            clarification={openProfessional}
            state={proAnswer}
            formId={formId}
            onSaved={() => onDecided('Answer saved.')}
          />
        </div>
      )}
      {saved && !decided && (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          {saved}
        </p>
      )}

      {panel === 'fix' && fixItem && isEditable(fixItem) && (
        <div className="mt-6">
          <FixAnswer
            siteId={siteId}
            item={fixItem}
            answer={snapshot.answers[fixItem.id]}
            revision={snapshot.revision}
            onSaved={() => {
              setPanel(null)
              setSaved('Answer saved.')
            }}
            onCancel={() => setPanel(null)}
          />
        </div>
      )}

      {panel === 'ask' && invite && (
        <div className="mt-6 space-y-1">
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
        <div className="mt-6 space-y-3">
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
          {panel === 'dismiss' && (
            <div className="flex items-center gap-4">
              <Button
                disabled={dismissNeedsNote || busy}
                onClick={() => void decide({ action: 'dismiss', note: note.trim() }, 'Dismissed. Your reason is kept.')}
              >
                Confirm dismiss
              </Button>
              <Button variant="link" onClick={() => setPanel(null)}>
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
        <p role="status" className="mt-8 border-t border-border pt-5 text-[15px] text-foreground">
          {outcome}
        </p>
      ) : (
        <div
          role="group"
          aria-label="Finding actions"
          data-testid="finding-actions"
          className="mt-8 flex flex-wrap items-center gap-3 border-t border-border pt-5"
        >
          <Button
            variant="primary"
            disabled={busy || (panel === 'resolve' && !note.trim())}
            onClick={primary}
          >
            {finding.blocksReadiness ? 'Resolve' : 'Confirm'}
          </Button>
          {openProfessional ? (
            <ProfessionalAnswerSubmit state={proAnswer} formId={formId} />
          ) : secondary === 'ask' ? (
            <Button disabled={busy} onClick={() => void askTheHomeowner()}>
              Ask homeowner
            </Button>
          ) : secondary === 'fix' ? (
            <Button disabled={busy} onClick={() => setPanel(panel === 'fix' ? null : 'fix')}>
              Fix answer
            </Button>
          ) : null}
          <Button
            variant="link"
            className="ml-auto text-muted-foreground hover:text-foreground"
            aria-expanded={panel === 'dismiss'}
            onClick={() => setPanel(panel === 'dismiss' ? null : 'dismiss')}
          >
            Dismiss
          </Button>
        </div>
      )}
    </article>
  )
}
