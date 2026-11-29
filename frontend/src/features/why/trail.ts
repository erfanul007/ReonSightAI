// The "Why this answer?" trail (UI_UX §5.4): derived only from the snapshot, never invented.
import type { EvidenceRef, Finding, ItemAnswer, SiteSnapshot } from '@/api/types'
import { citeLabel, clock, evidenceById, refImage, segmentOf } from '@/lib/domain'
import { valueText } from './answerText'

export type StepTone = 'ink' | 'coral' | 'sun' | 'leaf' | 'stone'

export type TrailStep = {
  key: string
  kind: 'seen' | 'said' | 'source' | 'finding' | 'skeptic' | 'decided' | 'next'
  tone: StepTone
  title: string
  detail?: string
  quote?: string
  image?: string
  /** Shown as a hint that the speaker role was inferred from the transcript. */
  inferredRole?: boolean
}

const ROLE = { consultant: 'consultant', homeowner: 'homeowner', unknown: 'speaker' } as const

const FINDING_TITLE: Record<Finding['kind'], string> = {
  conflict: 'Conflict found',
  risk: 'Risk flagged',
  gap: 'Gap flagged',
  quality: 'Photo quality flagged',
}

function evidenceStep(s: SiteSnapshot, ref: EvidenceRef, i: number): TrailStep {
  const ev = evidenceById(s, ref.evidenceId)
  const cite = citeLabel(s, ref)
  const key = `ev-${i}-${ref.evidenceId}`
  if (ref.sourceKind === 'said') {
    const seg = segmentOf(s, ref)
    const who = seg ? ROLE[seg.role] : ev?.contributor === 'homeowner' ? 'homeowner' : 'note'
    return {
      key, kind: 'said', tone: 'ink',
      title: `Said · ${who}${cite === who ? '' : ` · ${cite}`}`,
      quote: ref.quote ?? seg?.text ?? ev?.text,
      detail: ref.note,
      inferredRole: Boolean(seg),
    }
  }
  if (ref.sourceKind === 'seen') {
    const fromHomeowner = ev?.contributor === 'homeowner' ? ' · from the homeowner' : ''
    return {
      key, kind: 'seen', tone: 'ink',
      title: `Seen · ${cite}${fromHomeowner}`,
      detail: ref.note ?? ev?.label,
      image: refImage(s, ref),
    }
  }
  const title = { inferred: 'Inferred', external: 'Web reference · not evidence', confirmed: 'Confirmed' }[ref.sourceKind]
  return { key, kind: 'source', tone: ref.sourceKind === 'external' ? 'stone' : 'ink', title: `${title} · ${cite}`, detail: ref.note ?? ref.quote }
}

function skepticStep(a: ItemAnswer): TrailStep | null {
  if (a.evidence.length === 0 || a.review === 'corrected') return null
  if (a.status === 'filled')
    return { key: 'skeptic', kind: 'skeptic', tone: 'leaf', title: 'Skeptic · supported', detail: 'Checked against the original evidence and published as an answer.' }
  if (a.status === 'conflict')
    return { key: 'skeptic', kind: 'skeptic', tone: 'coral', title: 'Skeptic · held back', detail: 'The sources disagree, so it was published as a conflict, not an answer.' }
  if (a.status === 'needs_human')
    return { key: 'skeptic', kind: 'skeptic', tone: 'sun', title: 'Skeptic · held back', detail: 'This needs a person’s judgement, so it was not published as an answer.' }
  return null
}

export type Trail = { answer: ItemAnswer | undefined; steps: TrailStep[]; noSources: boolean }

export function buildTrail(s: SiteSnapshot, itemId: string): Trail {
  const answer = s.answers[itemId]
  if (!answer) return { answer, steps: [], noSources: true }

  // Seen first, then said, then anything else: the order a person would check it.
  const rank = { seen: 0, said: 1, inferred: 2, confirmed: 2, external: 3 }
  const refs = answer.evidence.map((ref, i) => ({ ref, i })).sort((a, b) => rank[a.ref.sourceKind] - rank[b.ref.sourceKind] || a.i - b.i)
  const shown = new Set<string>()
  const steps: TrailStep[] = refs.map(({ ref, i }) => {
    const step = evidenceStep(s, ref, i)
    // A clip still is often the same frame as a cited photo; show each picture once.
    if (step.image && shown.has(step.image)) step.image = undefined
    if (step.image) shown.add(step.image)
    return step
  })

  for (const f of s.findings.filter((entry) => entry.itemIds.includes(itemId))) {
    const closed = f.state !== 'open'
    const detail = closed && f.resolution ? `${f.title}. Closed: ${f.resolution.note}` : `${f.title}. ${f.whyItMatters}`
    const tone: StepTone = closed ? 'stone' : f.kind === 'conflict' || f.kind === 'risk' ? 'coral' : f.kind === 'gap' ? 'sun' : 'stone'
    steps.push({ key: `fnd-${f.id}`, kind: 'finding', tone, title: closed ? `${FINDING_TITLE[f.kind]} · closed` : FINDING_TITLE[f.kind], detail })
  }

  const skeptic = skepticStep(answer)
  if (skeptic) steps.push(skeptic)

  const decisions = (answer.history ?? []).filter((h) => h.by === 'professional')
  for (const h of decisions) {
    const v = valueText(s, itemId, h.value)
    steps.push({ key: `dec-${h.revision}`, kind: 'decided', tone: 'leaf', title: `You decided${h.at ? ` · ${clock(h.at)}` : ''}`, detail: v ? `Set to “${v}”.` : 'Cleared the answer.' })
  }
  if (!decisions.length && answer.review === 'accepted')
    steps.push({ key: 'dec-accept', kind: 'decided', tone: 'leaf', title: 'You accepted it', detail: 'Reviewed and kept as published.' })
  if (answer.review === 'rejected')
    steps.push({ key: 'dec-reject', kind: 'decided', tone: 'coral', title: 'You rejected it', detail: answer.nextStep })
  if (answer.review === 'reopened')
    steps.push({ key: 'dec-reopen', kind: 'decided', tone: 'sun', title: 'Reopened', detail: 'New evidence contradicts the reviewed answer.' })

  if (answer.status !== 'filled' && answer.nextStep && answer.review !== 'rejected')
    steps.push({ key: 'next', kind: 'next', tone: 'sun', title: 'Next', detail: answer.nextStep })

  return { answer, steps, noSources: answer.evidence.length === 0 }
}
