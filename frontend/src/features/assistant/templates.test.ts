import { describe, expect, it } from 'vitest'
import type { Followup, RunEvent, SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { messageForEvent, messagesFromSnapshot, smsMessage, suggestionsFor, X1_COPY } from './templates'
import { pillState } from './TopPill'

const at = '2026-11-28T15:01:00Z'
const ev = (kind: RunEvent['kind'], payload: RunEvent['payload'] = {}, runId = 'run-1'): RunEvent => ({
  cursor: 1, siteId: 'site-demo', runId, revision: 1, kind, payload, at,
})
const snap = (patch: Partial<SiteSnapshot> = {}, run: Partial<SiteSnapshot['run']> = {}): SiteSnapshot => ({
  ...structuredClone(seedSnapshot),
  ...patch,
  run: { ...seedSnapshot.run, ...run },
})
const running = (processedSources: number, totalSources = 48) =>
  snap({}, { status: 'running', stage: 'extracting', processedSources, totalSources, finishedAt: null })

describe('messageForEvent', () => {
  it('run started', () => {
    const m = messageForEvent(ev('analysis.started'), running(0))
    expect(m).toMatchObject({ id: 'started:run-1', from: 'assistant' })
    expect(m?.card).toBeUndefined()
    expect(m?.text).toBe("On it. I'm looking at 48 sources. I'll ask you only what needs a person.")
  })

  it('progress only at half and all of the sources', () => {
    expect(messageForEvent(ev('evidence.processed', { evidenceId: 'photo-01' }), running(23))).toBeNull()
    expect(messageForEvent(ev('evidence.processed'), running(24))).toMatchObject({
      id: 'progress:run-1:half', text: 'Halfway: 24 of 48 sources looked at.' })
    expect(messageForEvent(ev('evidence.processed'), running(31))?.id).toBe('progress:run-1:half')
    expect(messageForEvent(ev('evidence.processed'), running(48))).toMatchObject({
      id: 'progress:run-1:all', text: 'All 48 sources looked at. Now checking the answers.' })
  })

  it('blocking finding → blocker card; non-blocking → nothing', () => {
    const m = messageForEvent(ev('finding.proposed', { findingId: 'fnd-asbestos' }), seedSnapshot)
    expect(m).toMatchObject({ id: 'blockers:run-1', card: { kind: 'blocker', findingId: 'fnd-asbestos' } })
    expect(m?.text).toBe('2 things block planning. First: Possible asbestos-containing fibre cement.')
    // a second blocker in the same run shares the id, so the thread adds nothing
    expect(messageForEvent(ev('finding.proposed', { findingId: 'fnd-meter' }), seedSnapshot)?.id).toBe('blockers:run-1')
    expect(messageForEvent(ev('finding.proposed', { findingId: 'fnd-hp-photo' }), seedSnapshot)).toBeNull()
    expect(messageForEvent(ev('finding.proposed', { findingId: 'fnd-unknown' }), seedSnapshot)).toBeNull()
  })

  it('clarification.required → question card for an open professional question', () => {
    const s = snap({ clarifications: [...seedSnapshot.clarifications, {
      id: 'clr-roof', findingId: 'fnd-asbestos', question: 'Is the lower roof fibre cement?',
      control: { type: 'choice', options: ['Yes', 'No'] }, respondent: 'professional', state: 'open' }] })
    expect(messageForEvent(ev('clarification.required', { findingId: 'fnd-asbestos' }), s)).toMatchObject({
      id: 'questions:run-1', text: 'I need your answer: Is the lower roof fibre cement?',
      card: { kind: 'question', clarificationId: 'clr-roof' } })
    // the homeowner's request is the SMS card's job, not a Q3 question
    expect(messageForEvent(ev('clarification.required', { findingId: 'fnd-hp-photo' }), s)).toBeNull()
  })

  it('analysis.completed → template summary from the snapshot counts', () => {
    const m = messageForEvent(ev('analysis.completed'), seedSnapshot)
    expect(m).toMatchObject({ id: 'summary:run-1', card: { kind: 'summary', revision: 1 } })
    expect(m?.text).toBe('Not yet. 2 blockers, 1 open question and 1 required answer missing. 3 of 24 answered.')
    const ready = snap({ readiness: { ready: true, blockers: [], missingRequired: [], answered: 24, applicable: 24 },
      clarifications: [] })
    expect(messageForEvent(ev('analysis.completed'), ready)?.text).toBe('Ready. 24 of 24 answered.')
    // the snapshot has not caught up with the event yet: wait for the refetch
    expect(messageForEvent(ev('analysis.completed'), running(48))).toBeNull()
  })

  it('analysis.failed → X1 message with a retry card', () => {
    const s = snap({}, { status: 'failed', error: undefined })
    const m = messageForEvent(ev('analysis.failed', { message: "The model didn't answer in time." }), s)
    expect(m).toMatchObject({ id: 'failed:run-1', card: { kind: 'retry' } })
    expect(m?.text).toBe(
      `${X1_COPY.failedLabel}. The model didn't answer in time. ${X1_COPY.evidenceSaved} ${X1_COPY.lastResultKept}`)
    expect(messageForEvent(ev('analysis.failed', {}, 'run-old'), s)).toBeNull()
  })

  it('answer.published only when a homeowner source backs the answer', () => {
    const itemId = Object.keys(seedSnapshot.answers)[0]
    expect(messageForEvent(ev('answer.published', { itemIds: [itemId] }), seedSnapshot)).toBeNull()
    const s = structuredClone(seedSnapshot)
    s.evidence.push({ id: 'photo-36', kind: 'photo', label: 'Side yard', area: 'outdoor', processing: 'processed',
      contributor: 'homeowner', addedAt: at })
    s.answers[itemId].evidence.push({ evidenceId: 'photo-36', sourceKind: 'seen' })
    const m = messageForEvent(ev('answer.published', { itemIds: [itemId] }), s)
    expect(m).toMatchObject({ id: 'homeowner:photo-36', card: { kind: 'uploads', evidenceIds: ['photo-36'] } })
    expect(m?.text).toBe('The homeowner sent a photo: Side yard. It now backs 1 answer.')
  })

  it('routine events say nothing', () => {
    expect(messageForEvent(ev('finding.reviewed', { findingId: 'fnd-asbestos' }), seedSnapshot)).toBeNull()
    expect(messageForEvent(ev('analysis.started'), undefined)).toBeNull()
  })

  it('the same event twice gives the same id', () => {
    const e = ev('finding.proposed', { findingId: 'fnd-meter' })
    expect(messageForEvent(e, seedSnapshot)?.id).toBe(messageForEvent({ ...e, cursor: 9 }, seedSnapshot)?.id)
  })
})

describe('messagesFromSnapshot', () => {
  it('completed run: summary, open blockers and questions, each once, same ids as the events', () => {
    const s = snap({ clarifications: [...seedSnapshot.clarifications, {
      id: 'clr-roof', findingId: 'fnd-asbestos', question: 'Is the lower roof fibre cement?',
      control: { type: 'text' }, respondent: 'professional', state: 'open' }] })
    const ids = messagesFromSnapshot(s).map((m) => m.id)
    expect(ids).toEqual(['summary:run-1', 'blockers:run-1', 'questions:run-1'])
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain(messageForEvent(ev('analysis.completed'), s)?.id)
  })

  it('running run: started plus the milestones reached; failed run: the X1 message', () => {
    expect(messagesFromSnapshot(running(48)).map((m) => m.id).slice(0, 3))
      .toEqual(['started:run-1', 'progress:run-1:half', 'progress:run-1:all'])
    expect(messagesFromSnapshot(snap({}, { status: 'failed' }))[0].card).toEqual({ kind: 'retry' })
  })
})

it('smsMessage → sms card keyed by the follow-up', () => {
  const f = { id: 'fu-1', createdAt: at } as Followup
  expect(smsMessage(f)).toMatchObject({ id: 'sms:fu-1', card: { kind: 'sms', followupId: 'fu-1' } })
})

describe('pillState', () => {
  it('mirrors the phase', () => {
    expect(pillState(running(31)).label).toBe('Looking at the evidence · 31 of 48')
    expect(pillState(seedSnapshot)).toEqual({ tone: 'needs', label: '2 blockers' })
    const withQuestion = snap({ clarifications: [{ id: 'q', findingId: null, question: '?', control: { type: 'text' },
      respondent: 'professional', state: 'open' }] })
    expect(pillState(withQuestion).label).toBe('3 things need you')
    expect(pillState(snap({}, { status: 'failed' })).label).toBe('Analysis failed')
    expect(pillState(snap({ evidence: [] }, { status: 'idle' })).label).toBe('Waiting for evidence')
  })
})

describe('suggestionsFor', () => {
  const clarification = (respondent: 'professional' | 'homeowner') =>
    ({ ...seedSnapshot.clarifications[0], state: 'open' as const, respondent })
  const readiness = (patch: Partial<SiteSnapshot['readiness']>) => ({ ...seedSnapshot.readiness, blockers: [], missingRequired: [], ready: false, ...patch })

  it('offers nothing before there is evidence', () => {
    expect(suggestionsFor(snap({ evidence: [] }))).toEqual([])
  })

  it('takes the first three that apply, most urgent first', () => {
    const all = snap({
      readiness: readiness({ blockers: ['f1'], missingRequired: ['i1'] }),
      clarifications: [clarification('homeowner'), clarification('professional')],
    })
    expect(suggestionsFor(all)).toEqual(['What blocks planning?', 'What do you still need from me?', 'Which required answers are missing?'])
    expect(suggestionsFor(snap({ readiness: readiness({ missingRequired: ['i1'] }), clarifications: [clarification('homeowner')] })))
      .toEqual(['Which required answers are missing?', 'What should I ask the homeowner?', 'What did you find on this visit?'])
  })

  it('a ready site asks about what is left uncertain', () => {
    expect(suggestionsFor(snap({ readiness: readiness({ ready: true }), clarifications: [] })))
      .toEqual(['Is anything still uncertain before handover?', 'What did you find on this visit?'])
  })
})
