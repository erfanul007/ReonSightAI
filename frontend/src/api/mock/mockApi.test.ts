import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import checklistJson from '../../../public/dataset/checklist.example.en.json'
import type { EvidenceRef, RunEvent, SiteSnapshot } from '../types'
import { answerableItems, items, part } from './checklist'
import { hpPhotoSlot, ITEM } from './demoAnswers'
import { homeownerPhotoId } from './demoEvidence'
import { demoSnapshot, FUSE_CLARIFICATION, FUSE_FINDING, HP_CLARIFICATION, HP_FINDING } from './fixture'
import { mockApi, resetDemo } from './mockApi'
import { PHOTO_LABELS } from './photoLabels'
import { PHOTO_FILES } from './photos'
import { commit, snapshot } from './store'

const demo = demoSnapshot.site.id
const newSite = 'site-new'
const token = 'demo-invite'

beforeEach(() => {
  vi.useFakeTimers()
  resetDemo()
})
afterEach(() => vi.useRealTimers())

async function advance<T>(pending: Promise<T>, ms = 400) {
  await vi.advanceTimersByTimeAsync(ms)
  return pending
}

function refsFor(snapshot: SiteSnapshot): EvidenceRef[] {
  return [
    ...Object.values(snapshot.answers).flatMap((answer) => answer.evidence),
    ...snapshot.findings.flatMap((finding) => finding.evidence),
    ...snapshot.entities.flatMap((entity) => entity.assertions.flatMap((assertion) => [
      ...assertion.evidence,
      ...(assertion.competing?.flatMap((candidate) => candidate.evidence) ?? []),
    ])),
  ]
}

function checkRefs(snapshot: SiteSnapshot) {
  for (const ref of refsFor(snapshot)) {
    const source = snapshot.evidence.find(({ id }) => id === ref.evidenceId)
    expect(source, ref.evidenceId).toBeDefined()
    if (source?.kind === 'transcript') {
      expect(ref.segmentIndex).toEqual(expect.any(Number))
      const segment = source.segments?.[ref.segmentIndex!]
      expect(segment?.index).toBe(ref.segmentIndex)
      if (ref.quote !== undefined) expect(segment?.text).toContain(ref.quote)
      expect(ref.tSeconds).toBeUndefined()
    } else if (source?.kind === 'video') {
      expect(ref.tSeconds).toEqual(expect.any(Number))
      expect(ref.tSeconds).toBeGreaterThanOrEqual(0)
      expect(ref.tSeconds).toBeLessThanOrEqual(source.durationSeconds!)
      expect(ref.segmentIndex).toBeUndefined()
    } else {
      expect(ref.tSeconds).toBeUndefined()
      expect(ref.segmentIndex).toBeUndefined()
      expect(ref.quote).toBeUndefined()
    }
  }
}

describe('demo fixture', () => {
  it('covers the dataset and binds each answer to the unchanged template', () => {
    expect(Object.keys(PHOTO_LABELS)).toEqual(Object.keys(PHOTO_FILES))
    expect(Object.values(PHOTO_FILES)).toEqual(Object.values(PHOTO_FILES).sort())
    expect(demoSnapshot.checklist).toEqual(checklistJson)
    expect(demoSnapshot.checklist.blocks).toHaveLength(4)
    expect(items).toHaveLength(76)
    expect(Object.keys(demoSnapshot.answers).sort()).toEqual(answerableItems.map(({ id }) => id).sort())
    const ratio = demoSnapshot.readiness.answered / demoSnapshot.readiness.applicable
    expect(ratio).toBeGreaterThanOrEqual(0.6)
    expect(ratio).toBeLessThanOrEqual(0.7)

    for (const [id, answer] of Object.entries(demoSnapshot.answers)) {
      const item = answerableItems.find((entry) => entry.id === id)!
      expect(answer.itemId).toBe(id)
      if (answer.status === 'filled') expect(answer.evidence.length).toBeGreaterThan(0)
      if (answer.status === 'missing') expect(answer.nextStep).toBeTruthy()
      const value = answer.value
      if (value?.type === 'radio') {
        expect(item.type).toBe('Radio')
        if ('parts' in item) expect(item.parts.map((part) => part.id)).toContain(value.partId)
      } else if (value?.type === 'checkbox') {
        expect(item.type).toBe('Checkbox')
        for (const partId of value.partIds) {
          if ('parts' in item) expect(item.parts.map((part) => part.id)).toContain(partId)
        }
      } else if (value?.type === 'image') {
        expect(item.type).toBe('Image')
        if (item.type !== 'Image') continue
        for (const [partId, ids] of Object.entries(value.slots)) {
          const slot = item.parts.find((part) => part.id === partId)
          expect(slot).toBeDefined()
          expect(ids.length).toBeLessThanOrEqual(slot!.maxAttachments)
          for (const evidenceId of ids) expect(demoSnapshot.evidence.find((entry) => entry.id === evidenceId)?.kind).toBe('photo')
        }
      } else if (value?.type === 'text') {
        expect(item.type).toBe('Freetext')
      }
    }
  })

  it('uses valid evidence references, exact transcript quotes, and reciprocal video keyframes', () => {
    checkRefs(demoSnapshot)
    const video = demoSnapshot.evidence.find((entry) => entry.kind === 'video')
    expect(video?.url).toBeUndefined()
    expect(video?.keyframes?.length).toBeGreaterThan(0)
    for (const frame of video?.keyframes ?? []) {
      const source = demoSnapshot.evidence.find(({ id }) => id === frame.evidenceId)
      expect(source?.url).toBe(frame.url)
      expect(source?.derivedFrom).toEqual({ videoId: video!.id, tSeconds: frame.tSeconds })
    }
    expect(demoSnapshot.evidence.some(({ id }) => id === homeownerPhotoId)).toBe(false)
  })
})

describe('mock API', () => {
  it('lists a separate empty site and keeps readiness false while blockers are open', async () => {
    const sites = await advance(mockApi.listSites())
    expect(sites.map(({ id }) => id)).toEqual([demo, newSite])
    const empty = await advance(mockApi.getSnapshot(newSite))
    expect(empty.run.status).toBe('idle')
    expect(empty.evidence).toEqual([])
    expect(empty.answers).toEqual({})
    const initial = await advance(mockApi.getSnapshot(demo))
    expect(initial.readiness.blockers).toEqual(['fnd-asbestos', 'fnd-meter', FUSE_FINDING])
    expect(initial.readiness.missingRequired).toContain(ITEM.meterReplacement)
    expect(initial.readiness.ready).toBe(false)

    for (const cmd of [{ action: 'accept' }, { action: 'accept', note: '   ' }] as const) {
      await advance(expect(mockApi.actOnFinding(demo, 'fnd-asbestos', cmd, initial.revision))
        .rejects.toThrow('400 resolution note required'))
    }
    const note = 'Roof survey confirmed the marked area is clear.'
    const accepted = await advance(mockApi.actOnFinding(demo, 'fnd-asbestos', {
      action: 'accept', note: `  ${note}  `,
    }, initial.revision))
    expect(accepted.findings.find(({ id }) => id === 'fnd-asbestos')).toMatchObject({
      state: 'accepted', resolution: { by: 'professional', note },
    })
    expect(accepted.readiness.blockers).toEqual(['fnd-meter', FUSE_FINDING])
    expect(accepted.readiness.ready).toBe(false)
    expect(accepted.site.openActions).toBe(initial.site.openActions - 1)
  })

  it('tracks correction history, rejects stale writes, and preserves reviews during full replay', async () => {
    const seed = await advance(mockApi.getSnapshot(demo))
    const correction = { type: 'text' as const, text: 'Measured on site: 39°' }
    const corrected = await advance(mockApi.reviewAnswer(demo, ITEM.pitch, { action: 'correct', value: correction }, seed.revision))
    expect(corrected.answers[ITEM.pitch]).toMatchObject({
      value: correction, review: 'corrected', status: 'filled', changedInRevision: corrected.revision,
    })
    expect(corrected.answers[ITEM.pitch].history).toMatchObject([
      { revision: seed.answers[ITEM.pitch].changedInRevision, by: 'copilot' },
      { revision: corrected.revision, by: 'professional', value: correction },
    ])
    const stale = expect(mockApi.reviewAnswer(demo, ITEM.pitch, { action: 'accept' }, seed.revision)).rejects.toThrow(/^409/)
    const staleFinding = expect(mockApi.actOnFinding(demo, 'fnd-asbestos', { action: 'accept' }, seed.revision)).rejects.toThrow(/^409/)
    await advance(Promise.all([stale, staleFinding]))
    const accepted = await advance(mockApi.reviewAnswer(demo, ITEM.tile, { action: 'accept' }, corrected.revision))

    const events: RunEvent[] = []
    const unsubscribe = mockApi.subscribe(demo, 0, (event) => events.push(event))
    const start = Date.now()
    const run = await advance(mockApi.startRun(demo))
    const planning = await advance(mockApi.getSnapshot(demo))
    expect(planning.run).toMatchObject({ id: run.id, status: 'running', stage: 'planning', processedSources: 0 })
    expect(planning.answers).toEqual(accepted.answers)
    expect(planning.findings).toEqual(accepted.findings)
    expect(planning.entities).toEqual(accepted.entities)
    expect(planning.clarifications).toEqual(accepted.clarifications)
    expect(planning.readiness).toEqual(accepted.readiness)
    expect(planning.evidence.every((entry) => entry.processing === 'processing')).toBe(true)
    expect(planning.evidence.find((entry) => entry.kind === 'video')?.keyframes).toEqual(
      accepted.evidence.find((entry) => entry.kind === 'video')?.keyframes,
    )

    await vi.advanceTimersByTimeAsync(2000)
    const extracting = await advance(mockApi.getSnapshot(demo), 160)
    expect(extracting.run).toMatchObject({ status: 'running', stage: 'extracting' })
    expect(extracting.run.processedSources).toBeGreaterThan(0)
    expect(extracting.answers).toEqual(accepted.answers)
    expect(extracting.findings).toEqual(accepted.findings)

    await vi.advanceTimersByTimeAsync(8500)
    const publishing = await advance(mockApi.getSnapshot(demo), 160)
    expect(publishing.run.stage).toBe('publishing')
    expect(publishing.answers).toEqual(accepted.answers)
    expect(publishing.findings).toEqual(accepted.findings)

    await vi.advanceTimersByTimeAsync(8000)
    const complete = await advance(mockApi.getSnapshot(demo))
    const elapsed = Date.parse(complete.run.finishedAt!) - start
    expect(elapsed).toBeGreaterThanOrEqual(12_000)
    expect(elapsed).toBeLessThanOrEqual(20_000)
    expect(complete.run).toMatchObject({ status: 'completed', stage: null, processedSources: seed.evidence.length, totalSources: seed.evidence.length })
    expect(complete.answers[ITEM.pitch]).toEqual(accepted.answers[ITEM.pitch])
    expect(complete.answers[ITEM.tile]).toEqual(accepted.answers[ITEM.tile])
    expect(complete.evidence.every((entry) => entry.processing === 'processed')).toBe(true)
    const replay = events.filter(({ runId }) => runId === run.id)
    expect(replay[0].kind).toBe('analysis.started')
    expect(replay.at(-1)?.kind).toBe('analysis.completed')
    expect(replay.filter(({ kind }) => kind === 'evidence.processed')).toHaveLength(seed.evidence.length)
    expect(replay.filter(({ kind }) => kind === 'finding.proposed')).toHaveLength(0)
    expect(replay.filter(({ kind }) => kind === 'answer.published').length).toBeGreaterThan(1)
    expect([...new Set(replay.flatMap(({ payload }) => payload.stage ?? []))]).toEqual([
      'planning', 'extracting', 'linking', 'publishing',
    ])
    checkRefs(complete)

    const cursor = replay.at(-2)!.cursor
    const resumed: RunEvent[] = []
    const stop = mockApi.subscribe(demo, cursor, (event) => resumed.push(event))
    await vi.advanceTimersByTimeAsync(0)
    expect(resumed).toEqual([replay.at(-1)])
    stop()
    unsubscribe()
  })

  it.each(['reserved photo', 'real file'])('publishes only affected items for a homeowner %s', async (scenario) => {
    const seed = await advance(mockApi.getSnapshot(demo))
    const reviewed = await advance(mockApi.reviewAnswer(demo, ITEM.tile, { action: 'accept' }, seed.revision))
    const corrected = await advance(mockApi.reviewAnswer(demo, ITEM.pitch, {
      action: 'correct', value: { type: 'text', text: '39°' },
    }, reviewed.revision))
    const invitation = await advance(mockApi.createInvitation(demo))
    expect(invitation).toMatchObject({ token, siteId: demo })
    const invite = await advance(mockApi.getInvitation(token))
    expect(invite.requests.map(({ id }) => id)).toEqual([HP_CLARIFICATION])
    const unknown = expect(mockApi.getInvitation('unknown')).rejects.toThrow(/^404/)
    await advance(unknown)

    const events: RunEvent[] = []
    const unsubscribe = mockApi.subscribe(demo, 0, (event) => events.push(event))
    const files = scenario === 'real file' ? [new File(['photo'], 'garden.jpg', { type: 'image/jpeg' })] : []
    await advance(mockApi.submitInvitation(token, HP_CLARIFICATION, files))
    const finishedInvite = await advance(mockApi.getInvitation(token), 160)
    expect(finishedInvite.requests).toEqual([])
    await vi.advanceTimersByTimeAsync(2000)
    const finished = await advance(mockApi.getSnapshot(demo))
    const incoming = finished.evidence.filter((entry) => entry.contributor === 'homeowner')
    expect(incoming).toHaveLength(1)
    const source = incoming[0]
    expect(source).toMatchObject({ kind: 'photo', area: 'outdoor', processing: 'processed' })
    if (files.length) {
      expect(source.id).toBe('photo-49')
      expect(source.url).toMatch(/^blob:/)
    } else {
      expect(source.id).toBe(homeownerPhotoId)
      expect(source.url).toMatch(/^\/dataset\//)
    }
    expect(finished.answers[ITEM.hpPhoto]).toMatchObject({
      status: 'filled', value: { type: 'image', slots: { [hpPhotoSlot]: [source.id] } },
    })
    const affected = [ITEM.hpPhoto, ITEM.outdoorNotes]
    for (const [id, answer] of Object.entries(corrected.answers)) {
      if (!affected.includes(id)) expect(JSON.stringify(finished.answers[id])).toBe(JSON.stringify(answer))
    }
    expect(finished.findings.find(({ id }) => id === HP_FINDING)?.state).toBe('resolved')
    expect(finished.readiness.blockers).toEqual(corrected.readiness.blockers)
    expect(finished.readiness.ready).toBe(false)
    const runEvents = events.filter(({ runId }) => runId === finished.run.id)
    expect(runEvents.map(({ kind }) => kind)).toEqual([
      'analysis.started', 'evidence.processed', 'answer.published', 'finding.reviewed', 'analysis.completed',
    ])
    expect(runEvents[2].payload.itemIds).toEqual(affected)
    expect(runEvents.map(({ cursor }) => cursor)).toEqual([...new Set(runEvents.map(({ cursor }) => cursor))].sort((a, b) => a - b))
    checkRefs(finished)
    unsubscribe()
  })

  it('adds unpublished findings and answers at their respective replay events', async () => {
    const published = snapshot(demo)
    const pendingFinding = published.findings.pop()!
    const pendingItemId = ITEM.pitch
    delete published.answers[pendingItemId]
    commit(published)
    const events: RunEvent[] = []
    const stop = mockApi.subscribe(demo, 0, (event) => {
      events.push(event)
      if (event.kind === 'finding.proposed' && event.payload.findingId === pendingFinding.id) {
        const current = snapshot(demo)
        expect(current.findings).toContainEqual(pendingFinding)
        expect(current.answers[pendingItemId]).toBeUndefined()
      }
      if (event.kind === 'answer.published' && event.payload.itemIds?.includes(pendingItemId)) {
        expect(snapshot(demo).answers[pendingItemId]?.changedInRevision).toBe(event.revision)
      }
    })
    const run = await advance(mockApi.startRun(demo))
    await vi.advanceTimersByTimeAsync(19_000)
    stop()
    const replay = events.filter((entry) => entry.runId === run.id)
    expect(replay.filter(({ kind }) => kind === 'finding.proposed').map(({ payload }) => payload.findingId)).toEqual([pendingFinding.id])
    expect(replay.some(({ kind, payload }) => kind === 'answer.published' && payload.itemIds?.includes(pendingItemId))).toBe(true)
  })

  it('handles professional clarifications, finding commands, uploads, and export', async () => {
    const clarified = await advance(mockApi.answerClarification(demo, FUSE_CLARIFICATION, '35'))
    expect(clarified.readiness.blockers).not.toContain(FUSE_FINDING)
    expect(clarified.entities.find(({ id }) => id === 'ent-service')?.assertions[0].value).toBe('35 A')
    const requested = await advance(mockApi.actOnFinding(demo, 'fnd-meter', {
      action: 'request_evidence',
      clarification: { findingId: null, question: 'Attach the updated cabinet photo', control: { type: 'upload', accept: 'photo' }, respondent: 'professional' },
    }, clarified.revision))
    expect(requested.clarifications.at(-1)).toMatchObject({ state: 'open', findingId: 'fnd-meter' })
    const dismissed = await advance(mockApi.actOnFinding(demo, 'fnd-meter', { action: 'dismiss', note: 'Verified at follow-up.' }, requested.revision))
    expect(dismissed.findings.find(({ id }) => id === 'fnd-meter')).toMatchObject({
      state: 'dismissed', resolution: { note: 'Verified at follow-up.' },
    })
    const rejected = await advance(mockApi.reviewAnswer(demo, ITEM.tile, { action: 'reject', note: 'Retake the tile photo.' }, dismissed.revision))
    expect(rejected.answers[ITEM.tile]).toMatchObject({ review: 'rejected', nextStep: 'Retake the tile photo.' })

    const files = await advance(mockApi.uploadEvidence(newSite, [
      new File(['a'], 'site.jpg', { type: 'image/jpeg' }),
      new File(['b'], 'walkthrough.mp4', { type: 'video/mp4' }),
    ]))
    expect(files.map(({ id, processing }) => ({ id, processing }))).toEqual([
      { id: 'photo-49', processing: 'uploaded' }, { id: 'video-01', processing: 'uploaded' },
    ])
    const [note] = await advance(mockApi.uploadEvidence(newSite, { kind: 'note', text: 'Check the foundation.' }))
    const [transcript] = await advance(mockApi.uploadEvidence(newSite, { kind: 'transcript', text: 'Welcome to the site.' }))
    expect(note).toMatchObject({ id: 'note-01', text: 'Check the foundation.' })
    expect(transcript).toMatchObject({ id: 'transcript-1', segments: [{ text: 'Welcome to the site.', index: 0 }] })

    const exportBlob = await advance(mockApi.exportHandover(demo))
    const exported = JSON.parse(await exportBlob.text())
    expect(exportBlob.type).toBe('application/json')
    expect(exported).toMatchObject({
      draft: true, approved: false,
      checklist: rejected.checklist, revision: rejected.revision, readiness: rejected.readiness, exportedAt: expect.any(String),
    })
    expect(exported.evidence).toHaveLength(rejected.evidence.length)
    expect(exported.evidence.find(({ id }: { id: string }) => id === 'transcript-1').locators.segments).toHaveLength(334)
  })

  it('does not report a conflict or level of severity as a blocker after its state permits release', async () => {
    const seed = await advance(mockApi.getSnapshot(demo))
    const cleared = await advance(mockApi.reviewAnswer(demo, ITEM.meterReplacement, {
      action: 'correct', value: { type: 'radio', partId: part(ITEM.meterReplacement, 'No') },
    }, seed.revision))
    expect(cleared.readiness.missingRequired).not.toContain(ITEM.meterReplacement)
    expect(cleared.readiness.blockers).toContain('fnd-meter')
    expect(cleared.readiness.blockers).not.toContain('fnd-photo-blur')
    expect(cleared.readiness.ready).toBe(false)
  })
})

describe('shared browser state', () => {
  it('delivers the invite upload to another window and restores it in a newly opened workspace', async () => {
    class TestChannel {
      static channels: TestChannel[] = []
      onmessage?: (event: { data: unknown }) => void

      readonly name: string

      constructor(name: string) {
        this.name = name
        TestChannel.channels.push(this)
      }

      postMessage(data: unknown) {
        for (const other of TestChannel.channels) {
          if (other !== this && other.name === this.name) other.onmessage?.({ data: structuredClone(data) })
        }
      }
    }

    vi.stubGlobal('BroadcastChannel', TestChannel)
    try {
      vi.resetModules()
      const workspace = (await import('./mockApi')).mockApi
      vi.resetModules()
      const homeowner = (await import('./mockApi')).mockApi
      const workspaceEvents: RunEvent[] = []
      const baseline = await advance(workspace.getSnapshot(demo))
      const stop = workspace.subscribe(demo, 0, (event) => workspaceEvents.push(event))
      await advance(homeowner.submitInvitation(token, HP_CLARIFICATION, []))
      await vi.advanceTimersByTimeAsync(2000)
      const shared = await advance(workspace.getSnapshot(demo))
      const live = workspaceEvents.filter(({ revision }) => revision > baseline.revision)
      expect(live.map(({ kind }) => kind)).toEqual([
        'analysis.started', 'evidence.processed', 'answer.published', 'finding.reviewed', 'analysis.completed',
      ])
      expect(shared.answers[ITEM.hpPhoto].status).toBe('filled')
      stop()

      vi.resetModules()
      const reopened = (await import('./mockApi')).mockApi
      expect(await advance(reopened.getSnapshot(demo))).toEqual(shared)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
