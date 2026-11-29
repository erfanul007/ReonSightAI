import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpApi } from './http'
import type { AnswerValue } from './types'
import { evidenceRef, fromAnswer, mapClarification, mapRun, mapSnapshot, toAnswer } from './http/mappers'
import type * as Wire from './http/schema'
import answerValues from './http/__fixtures__/answers.json'
import rawSnapshot from './http/__fixtures__/snapshot.json'

const fixture = rawSnapshot as unknown as {
  sites: Wire.Site[]
  site: Wire.SiteDetail
  checklist: Wire.ChecklistView
  evidence: Wire.Evidence[]
  graph: Wire.SiteGraph
  findings: Wire.Finding[]
  clarifications: Wire.Clarification[]
  transcript: Wire.Transcript
}
const id = (value: string) => value
const siteId = fixture.site.id
const sitePath = '/api/v1/sites/' + siteId
const checklistPath = sitePath + '/checklists/' + fixture.checklist.id
const olderChecklist = { ...fixture.checklist, id: '00000000-0000-0000-0000-000000000003' }
const photo = fixture.evidence[0]
const note = fixture.evidence[4]
const requestId = fixture.clarifications[0].id
const json = (body: unknown, status = 200) => Response.json(body, { status })
const notBuilt = () => json({ error: { code: 'not_implemented', message: 'This route is part of the contract but not built yet.', details: null } }, 501)

function mockFetch(extra?: (path: string, init: RequestInit) => Response | undefined) {
  const routes: Record<string, unknown> = {
    '/api/v1/sites': fixture.sites,
    [sitePath]: fixture.site,
    [sitePath + '/checklists']: [olderChecklist, fixture.checklist],
    [checklistPath]: fixture.checklist,
    [sitePath + '/graph']: fixture.graph,
    [sitePath + '/evidence']: fixture.evidence,
    [sitePath + '/findings']: fixture.findings,
    [sitePath + '/clarifications']: fixture.clarifications,
    [sitePath + '/evidence/' + fixture.evidence[2].id + '/content']: fixture.transcript,
  }
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    const response = extra?.(path, init)
    if (response) return response
    if (init.method === 'POST') throw new Error('Unexpected POST ' + path)
    if (path === sitePath + '/evidence/' + note.id + '/content') return new Response('Read the meter label.')
    if (Object.hasOwn(routes, path)) return json(routes[path])
    throw new Error('Unexpected GET ' + path)
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

describe('OpenAPI mappers', () => {
  const wire = answerValues as Wire.AnswerValue[]
  const expected: AnswerValue[] = [
    { type: 'radio', partId: 'yes' },
    { type: 'checkbox', partIds: ['yes'] },
    { type: 'text', text: 'Check the cabinet.' },
    { type: 'image', slots: { cabinet: ['photo-07'] } },
    { type: 'radio', partId: null },
  ]
  it.each(expected.map((answer, index) => ({ answer, wire: wire[index] })))(
    'maps $answer.type in both directions',
    ({ answer, wire }) => {
      expect(fromAnswer(wire, () => 'photo-07')).toEqual(answer)
      expect(toAnswer(answer, () => photo.id)).toEqual(wire)
    },
  )

  it('maps whole images, video offsets and exact transcript quotes', () => {
    const rows = fixture.checklist.items.slice(0, 3).map((item) => item.evidence[0])
    expect(evidenceRef(rows[0], 'visual_observation', id)).toEqual({ evidenceId: 'photo-07', sourceKind: 'seen' })
    expect(evidenceRef(rows[1], null, id)).toEqual({ evidenceId: 'video-01', sourceKind: 'seen', tSeconds: 7.5 })
    expect(evidenceRef(rows[2], 'reported', id)).toEqual({
      evidenceId: 'transcript-01', sourceKind: 'said', segmentIndex: 0, quote: 'The cabinet is upstairs.',
    })
    expect(evidenceRef({ ...rows[0], source_id: '' }, 'external', id)).toEqual({ evidenceId: photo.id, sourceKind: 'external' })
  })

  it('preserves review, applicability, severity, certainty and finding states', () => {
    const snapshot = mapSnapshot(fixture)
    expect(Object.values(snapshot.answers).map((answer) => answer.review)).toEqual([
      'accepted', 'reopened', 'rejected', 'corrected',
    ])
    expect(Object.values(snapshot.answers).map((answer) => answer.applicability)).toEqual(['shown', 'pending', 'hidden', 'shown'])
    expect(snapshot.findings.map(({ severity, state, certainty }) => [severity, state, certainty])).toEqual([
      ['high', 'open', 'suspected'], ['medium', 'accepted', 'established'], ['info', 'dismissed', 'suspected'],
    ])
    expect(snapshot.findings[0]).toMatchObject({ kind: 'gap', blocksReadiness: true, actor: 'homeowner', area: 'electrical' })
    expect(snapshot.entities[0]).toMatchObject({
      zone: 'grid_connection', assertions: [{ key: 'main_fuse_a', value: '35', sourceKind: 'seen' }],
    })
    expect(mapRun(fixture.site.latest_run).status).toBe('running')
    expect(mapRun({ ...fixture.site.latest_run!, status: 'interrupted' }).status).toBe('failed')
    expect(mapRun(null).status).toBe('idle')
    // a finished run made from older input is stale (Start is offered again); a run still going is not
    const done = { ...fixture.site.latest_run!, status: 'completed' as const, input_revision: 3 }
    expect(mapRun(done, 4).status).toBe('stale')
    expect(mapRun(done, 3).status).toBe('completed')
    expect(mapRun({ ...done, status: 'running' }, 4).status).toBe('running')
  })

  it('treats never-analysed items as not analysed instead of missing', () => {
    const items = [...fixture.checklist.items, {
      ...fixture.checklist.items[0], item_id: 'fresh', status: 'missing' as const, value: null, updated_at: null,
      confidence: null, confidence_label: null,
    }]
    const snapshot = mapSnapshot({ ...fixture, checklist: { ...fixture.checklist, items } })
    expect(snapshot.answers.fresh).toBeUndefined()
  })

  it('marks location types as candidates and other entities as existing, with no invented confidence', () => {
    const base = fixture.graph.entities[0]
    const graph = { ...fixture.graph, entities: [
      { ...base, id: 'e-meter', type: 'meter_cabinet' },
      { ...base, id: 'e-hp', type: 'heat_pump_location' },
    ] }
    const snapshot = mapSnapshot({ ...fixture, graph })
    expect(snapshot.entities.map((e) => [e.id, e.existing])).toEqual([['e-meter', true], ['e-hp', false]])
    expect(Number.isNaN(snapshot.entities[0].assertions[0].confidence)).toBe(true)
    expect(snapshot.entities[0].assertions[0].label).toBe('Main fuse a')
  })

  it("drops the backend's own 'I don't know' option because the UI always offers one", () => {
    const row = { ...fixture.clarifications[0], kind: 'single_choice', options: [
      { id: 'o1', text: 'Yes' }, { id: 'o2', text: 'No' }, { id: 'unknown', text: "I don't know" },
    ] } as Wire.Clarification
    expect(mapClarification(row, id).control).toEqual({ type: 'choice', options: ['Yes', 'No'] })
  })

  it('shows the run error without the exception class', () => {
    expect(mapRun({ ...fixture.site.latest_run!, status: 'failed', error: 'RuntimeError: GEMINI_API_KEY is not set' }).error)
      .toBe('GEMINI_API_KEY is not set')
  })

  it('maps choice labels and explicit unknown clarification responses', () => {
    const row = fixture.clarifications[0]
    const response: NonNullable<Wire.Clarification['response']> = {
      choice_ids: ['hall'], unknown: false, text: null, evidence_ids: [],
      responded_by: 'homeowner', responded_at: fixture.site.created_at,
    }
    expect(mapClarification({ ...row, state: 'answered', response }, id))
      .toMatchObject({ state: 'answered', answer: 'Hall', control: { type: 'choice', options: ['Hall'] } })
    expect(mapClarification({ ...row, state: 'answered', response: { ...response, unknown: true, choice_ids: [] } }, id).state)
      .toBe('unknown')
  })
})

describe('HTTP Api', () => {
  it('still loads the site when one evidence file is gone', async () => {
    const lost = sitePath + '/evidence/' + fixture.evidence[2].id + '/content'
    mockFetch((path) => (path === lost ? json({ error: { code: 'not_found', message: 'Not found.' } }, 404) : undefined))
    const snapshot = await httpApi.getSnapshot(siteId)
    expect(snapshot.evidence).toHaveLength(fixture.evidence.length)
  })

  it('joins the active checklist, note and transcript content, evidence, graph and open actions', async () => {
    const fetch = mockFetch()
    expect(await httpApi.listSites()).toEqual([expect.objectContaining({ id: siteId, address: '' })])
    const snapshot = await httpApi.getSnapshot(siteId)
    expect(fetch).toHaveBeenCalledWith(checklistPath, { credentials: 'same-origin' })
    expect(fetch).not.toHaveBeenCalledWith(sitePath + '/checklists/' + olderChecklist.id, expect.anything())
    expect(snapshot).toMatchObject({
      revision: 4,
      site: { id: siteId, answered: 1, applicable: 2, openActions: 1 },
      checklist: fixture.checklist.template,
      readiness: { ready: false, blockers: [fixture.findings[0].id], missingRequired: ['check'], answered: 1, applicable: 2 },
      answers: { image: { value: { type: 'image', slots: { cabinet: ['photo-07'] } } } },
      clarifications: [{ id: requestId, control: { type: 'choice', options: ['Hall'] } }],
      run: { id: fixture.site.latest_run?.id, status: 'running' },
    })
    const [mappedPhoto, video, transcript, frame, mappedNote] = snapshot.evidence
    const photoUrl = sitePath + '/evidence/' + photo.id + '/content'
    expect(mappedPhoto).toMatchObject({ id: 'photo-07', contributor: 'homeowner', url: photoUrl, thumbUrl: photoUrl })
    expect(video).toMatchObject({
      processing: 'uploaded', durationSeconds: 42.5, keyframes: [{ tSeconds: 7.5, evidenceId: 'keyframe-01', url: frame.url }],
      thumbUrl: frame.url,
    })
    expect(frame).toMatchObject({ kind: 'photo', derivedFrom: { videoId: 'video-01', tSeconds: 7.5 } })
    expect(transcript.segments).toEqual([{ ...fixture.transcript.segments[0], index: 0, role: 'unknown' }])
    expect(mappedNote.text).toBe('Read the meter label.')
  })

  it('supports published collection stubs without masking other errors', async () => {
    const stubs = ['/graph', '/findings', '/clarifications'].map((suffix) => sitePath + suffix)
    mockFetch((path) => stubs.includes(path) ? notBuilt() : undefined)
    expect(await httpApi.getSnapshot(siteId)).toMatchObject({
      entities: [], findings: [], clarifications: [], readiness: { ready: false },
    })
    mockFetch((path) => path === sitePath + '/graph' ? json({ error: { code: 'unavailable', message: 'Retry.' } }, 503) : undefined)
    await expect(httpApi.getSnapshot(siteId)).rejects.toMatchObject({ status: 503, code: 'unavailable', message: 'Retry.' })
  })

  it('sends revision-checked corrections with backend evidence UUIDs and refetches', async () => {
    const path = checklistPath + '/items/image:correct'
    const fetch = mockFetch((url, init) => {
      if (url !== path) return
      expect(init.method).toBe('POST')
      expect(JSON.parse(String(init.body))).toEqual({
        expected_revision: 4, value: { type: 'Image', slots: { cabinet: [photo.id] } }, note: 'Verified',
      })
      return json(fixture.checklist.items[3])
    })
    const initial = await httpApi.getSnapshot(siteId)
    const snapshot = await httpApi.reviewAnswer(siteId, 'image',
      { action: 'correct', value: { type: 'image', slots: { cabinet: ['photo-07'] } }, note: 'Verified' }, initial.revision)
    const paths = fetch.mock.calls.map(([url]) => url)
    expect(paths.indexOf(path)).toBeLessThan(paths.lastIndexOf(checklistPath))
    expect(snapshot.answers.image.review).toBe('corrected')
  })

  it('keeps 409 status, code and details and skips refetch after a rejected mutation', async () => {
    const fetch = mockFetch((url) => url === checklistPath + '/items/radio:accept'
      ? json({ error: { code: 'stale_revision', message: 'The site changed.', details: { revision: 5 } } }, 409)
      : undefined)
    await httpApi.getSnapshot(siteId)
    fetch.mockClear()
    await expect(httpApi.reviewAnswer(siteId, 'radio', { action: 'accept' }, 4)).rejects.toMatchObject({
      status: 409, code: 'stale_revision', message: '409 The site changed.', details: { revision: 5 },
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('sends note text and individual files as multipart; starts runs without a fabricated request body', async () => {
    mockFetch((path, init) => {
      if (init.method !== 'POST') return
      if (path.endsWith('/runs')) {
        expect(init.body).toBeUndefined()
        return json(fixture.site.latest_run, 202)
      }
      const fields = init.body as FormData
      if (fields.has('note')) {
        expect(fields.get('note')).toBe('Read the meter label.')
        return json(note, 201)
      }
      expect(fields.get('file')).toBeInstanceOf(File)
      return json(photo, 201)
    })
    await expect(httpApi.uploadEvidence(siteId, { kind: 'note', text: 'Read the meter label.' }))
      .resolves.toEqual([expect.objectContaining({ text: 'Read the meter label.' })])
    await expect(httpApi.uploadEvidence(siteId, [new File(['1'], 'one.jpg'), new File(['2'], 'two.jpg')]))
      .resolves.toHaveLength(2)
    await expect(httpApi.startRun(siteId)).resolves.toMatchObject({ status: 'running' })
  })

  it('accepts the invitation once, verifies the cookie and forwards option IDs and homeowner uploads', async () => {
    const token = 'one-use'
    const accept = '/api/v1/invites/' + token + '/accept'
    const response = sitePath + '/clarifications/' + requestId + '/response'
    const me = { role: 'homeowner', site_id: siteId }
    const fetch = mockFetch((path, init) => {
      if (path === '/api/v1/auth/me' || path === accept) return json(me)
      if (path === response) {
        expect(JSON.parse(String(init.body))).toEqual({ choice_ids: ['hall'] })
        return json(fixture.clarifications[0])
      }
      if (path === sitePath + '/evidence' && init.method === 'POST') {
        expect((init.body as FormData).get('clarification_id')).toBe(requestId)
        return json(photo, 201)
      }
    })
    const [first, second] = await Promise.all([httpApi.getInvitation(token), httpApi.getInvitation(token)])
    expect(first).toEqual(second)
    expect(first.siteName).toBe(fixture.site.name)
    await httpApi.submitInvitation(token, requestId, 'Hall')
    await httpApi.submitInvitation(token, requestId, [new File(['photo'], 'photo.jpg')])
    expect(fetch.mock.calls.filter(([path]) => path === accept)).toHaveLength(1)
  })

  it('exports a blocked site as an unapproved draft without creating a handover', async () => {
    const path = sitePath + '/handovers'
    const fetch = mockFetch((url, init) => url === path && !init.method ? json([]) : undefined)
    const draft = JSON.parse(await (await httpApi.exportHandover(siteId)).text())
    expect(draft).toMatchObject({ draft: true, approved: false, revision: fixture.site.revision })
    expect(draft).toHaveProperty('answers')
    expect(draft).toHaveProperty('readiness')
    expect(fetch.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(0)
  })

  it('exports a ready site as a draft when it has no approval, using GET only', async () => {
    const path = sitePath + '/handovers'
    const fetch = mockFetch((url) => {
      if (url === path) return json([])
      if (url === sitePath) return json({
        ...fixture.site,
        readiness: { ready: true, blocking_finding_ids: [], unresolved_required_item_ids: [] },
      })
      if (url === sitePath + '/findings') return json([])
    })
    const draft = JSON.parse(await (await httpApi.exportHandover(siteId)).text())
    expect(draft).toMatchObject({ draft: true, approved: false, readiness: { ready: true } })
    expect(fetch.mock.calls.every(([, init]) => (init.method ?? 'GET') === 'GET')).toBe(true)
  })

  it('exports the current draft when an older approved handover exists', async () => {
    const path = sitePath + '/handovers'
    const fetch = mockFetch((url) => {
      if (url === path) return json([{ id: photo.id, revision: fixture.site.revision - 1 }])
    })
    const draft = JSON.parse(await (await httpApi.exportHandover(siteId)).text())
    expect(draft).toMatchObject({
      draft: true, approved: false, revision: fixture.site.revision, readiness: { ready: false },
    })
    expect(fetch.mock.calls.every(([url, init]) => !url.endsWith('/export') && (init.method ?? 'GET') === 'GET')).toBe(true)
  })

  it('downloads the latest approval for the current revision as a JSON blob', async () => {
    const path = sitePath + '/handovers'
    const revision = fixture.site.revision
    const exported = { handover_id: note.id, manifest: { revision } }
    const fetch = mockFetch((url) => {
      if (url === path) return json([
        { id: photo.id, revision },
        { id: note.id, revision },
        { id: 'different-revision', revision: revision + 1 },
      ])
      if (url === path + '/' + note.id + '/export') return json(exported)
    })
    const result = await httpApi.exportHandover(siteId)
    expect(result.type).toBe('application/json')
    expect(await result.text()).toBe(JSON.stringify(exported))
    expect(fetch.mock.calls.every(([, init]) => (init.method ?? 'GET') === 'GET')).toBe(true)
  })
})

describe('HTTP Api: copilot, clarifications, follow-ups, references, house', () => {
  const entityId = fixture.graph.entities[0].id
  const findingId = fixture.findings[0].id
  const at = fixture.site.created_at
  const ref: Wire.EvidenceRef = { evidence_id: photo.id, source_id: 'photo-07', locator: { type: 'whole_image' } }
  const followup: Wire.Followup = {
    id: 'fu-1', site_id: siteId, clarification_ids: [requestId], draft_text: 'Hello', sent_text: null, state: 'draft',
    phone_suffix: null, provider_message_id: null, error: null, invite_url: null, created_at: at, sent_at: null,
  }

  function expectPost(path: string, body: unknown, response: unknown, status = 200) {
    return mockFetch((url, init) => {
      if (url !== path) return
      expect(init.method).toBe('POST')
      expect(init.body === undefined ? undefined : JSON.parse(String(init.body))).toEqual(body)
      return json(response, status)
    })
  }

  it('approves the handover at the expected revision', async () => {
    const revision = fixture.site.revision
    expectPost(sitePath + '/handovers', { expected_revision: revision }, { id: 'hand-1', revision, site_id: siteId }, 201)
    expect(await httpApi.approveHandover(siteId, revision)).toEqual({ id: 'hand-1', revision })
  })

  it('asks the copilot and maps citations and every typed action', async () => {
    const draft: Wire.ClarificationDraft = {
      kind: 'measurement', question: 'What is the main fuse rating?', options: [], unit: 'A', target_role: 'professional', item_ids: ['radio'],
    }
    expectPost(sitePath + '/copilot/stream', { question: 'Is the meter ready?' }, { type: 'reply', reply: {
      answer: 'Not yet.', citations: [ref], unknowns: ['Main fuse rating'],
      actions: [
        { type: 'focus_item', item_id: 'radio' },
        { type: 'open_evidence', evidence: ref },
        { type: 'highlight_entity', entity_id: entityId },
        { type: 'propose_correction', item_id: 'radio', value: { type: 'Radio', part_id: 'yes' } },
        { type: 'propose_clarification', draft },
        { type: 'lookup_references', entity_id: entityId },
      ],
    } satisfies Wire.CopilotReply })
    const photoRef = { evidenceId: 'photo-07', sourceKind: 'seen' }
    await expect(httpApi.askCopilot(siteId, 'Is the meter ready?')).resolves.toEqual({
      answer: 'Not yet.', citations: [photoRef], unknowns: ['Main fuse rating'], suggestions: [], // an older backend sends none
      actions: [
        { type: 'focus_item', itemId: 'radio' },
        { type: 'open_evidence', evidence: photoRef },
        { type: 'highlight_entity', entityId },
        { type: 'propose_correction', itemId: 'radio', value: { type: 'radio', partId: 'yes' } },
        { type: 'propose_clarification', draft: {
          kind: 'measurement', question: 'What is the main fuse rating?', options: [], unit: 'A', respondent: 'professional', itemIds: ['radio'],
        } },
        { type: 'lookup_references', entityId },
      ],
    })
  })

  it('reports what the copilot is thinking about while it streams, and throws its error line', async () => {
    const reply = { answer: 'Not yet.', citations: [], unknowns: [], actions: [] } satisfies Wire.CopilotReply
    const lines = (...rows: unknown[]) => new Response(rows.map((row) => JSON.stringify(row) + '\n').join(''))
    mockFetch((path) => path === sitePath + '/copilot/stream'
      ? lines({ type: 'thinking', topic: 'Reading the roof' }, { type: 'thinking', topic: 'Checking sources' }, { type: 'reply', reply })
      : undefined)
    const topics: string[] = []
    await expect(httpApi.askCopilot(siteId, 'Is the roof ready?', (topic) => topics.push(topic))).resolves.toMatchObject({ answer: 'Not yet.' })
    expect(topics).toEqual(['Reading the roof', 'Checking sources'])

    mockFetch((path) => path === sitePath + '/copilot/stream'
      ? lines({ type: 'thinking', topic: 'Reading the roof' }, { type: 'error', code: 'model_unavailable', message: 'Busy.' })
      : undefined)
    await expect(httpApi.askCopilot(siteId, 'Is the roof ready?')).rejects.toMatchObject({ code: 'model_unavailable', message: 'Busy.' })
    mockFetch((path) => path === sitePath + '/copilot/stream' ? lines({ type: 'thinking', topic: 'Reading the roof' }) : undefined)
    await expect(httpApi.askCopilot(siteId, 'Is the roof ready?')).rejects.toMatchObject({ code: 'stream_ended' })
  })

  it('sends a spoken question as a multipart file and returns what was heard', async () => {
    const audio = new File(['opus'], 'q.webm', { type: 'audio/webm' })
    mockFetch((path, init) => {
      if (path !== sitePath + '/copilot/transcribe') return undefined
      expect((init.body as FormData).get('file')).toBe(audio)
      return json({ text: 'Why is the fuse a problem?' })
    })
    await expect(httpApi.transcribeQuestion(siteId, audio)).resolves.toBe('Why is the fuse a problem?')
  })

  it('creates a revision-checked clarification for a finding and maps its zone', async () => {
    const row = fixture.clarifications[0]
    expectPost(sitePath + '/clarifications', {
      kind: 'request_photo', question: 'Please photograph the closed cabinet.', options: [], unit: null,
      target_role: 'homeowner', item_ids: ['radio'], expected_revision: 4, finding_id: findingId,
    }, { ...row, kind: 'request_photo', options: [], zone: 'utility_room' }, 201)
    await expect(httpApi.createClarification(siteId, {
      kind: 'request_photo', question: 'Please photograph the closed cabinet.', options: [], respondent: 'homeowner',
      itemIds: ['radio'], findingId,
    }, 4)).resolves.toMatchObject({
      id: row.id, findingId, control: { type: 'upload', accept: 'photo' }, respondent: 'homeowner', state: 'open', zone: 'utility_room',
    })
  })

  it('maps a measurement to a number control with its unit', () => {
    expect(mapClarification({ ...fixture.clarifications[0], kind: 'measurement', options: [], unit: 'A' }, id).control)
      .toEqual({ type: 'number', unit: 'A' })
  })

  it('maps a missing or null clarification zone to null', () => {
    expect(mapClarification({ ...fixture.clarifications[0], zone: null }, id).zone).toBeNull()
    expect(mapClarification(fixture.clarifications[0], id).zone).toBeNull()
  })

  it('lists and drafts follow-ups', async () => {
    const fetch = mockFetch((url, init) => {
      if (url !== sitePath + '/followups') return
      if (init.method !== 'POST') return json([followup])
      expect(JSON.parse(String(init.body))).toEqual({ clarification_ids: [] })
      return json(followup, 201)
    })
    const mapped = {
      id: 'fu-1', siteId, clarificationIds: [requestId], draftText: 'Hello', sentText: null, state: 'draft',
      phoneSuffix: null, providerMessageId: null, error: null, inviteUrl: null, createdAt: at, sentAt: null,
    }
    await expect(httpApi.listFollowups(siteId)).resolves.toEqual([mapped])
    await expect(httpApi.draftFollowup(siteId, {})).resolves.toEqual(mapped)
    expect(fetch.mock.calls.map(([, init]) => init.method ?? 'GET')).toEqual(['GET', 'POST'])
  })

  it('sends a follow-up and resolves an unconfigured SMS as a failed follow-up with the invite link', async () => {
    const failed: Wire.Followup = {
      ...followup, state: 'failed', sent_text: 'Hello\nhttps://app/invite/t', phone_suffix: '***678',
      error: 'vonage_unconfigured', invite_url: 'https://app/invite/t', sent_at: at,
    }
    expectPost(sitePath + '/followups/fu-1:send', { text: 'Hello', phone: '+4915112345678' }, failed)
    await expect(httpApi.sendFollowup(siteId, 'fu-1', { text: 'Hello', phone: '+4915112345678' })).resolves.toMatchObject({
      state: 'failed', error: 'vonage_unconfigured', phoneSuffix: '***678', inviteUrl: 'https://app/invite/t', sentAt: at,
    })
  })

  it('looks up references for an entity without a request body', async () => {
    expectPost(sitePath + '/entities/' + entityId + '/references', undefined, [{
      id: 'ref-1', query: 'Meter cabinet', title: 'Data sheet', url: 'https://example.org/ds', snippet: 'Specs',
      source_kind: 'external', fetched_at: at,
    }] satisfies Wire.ExternalReference[])
    await expect(httpApi.lookupReferences(siteId, entityId)).resolves.toEqual([{
      id: 'ref-1', query: 'Meter cabinet', title: 'Data sheet', url: 'https://example.org/ds', snippet: 'Specs',
      sourceKind: 'external', fetchedAt: at,
    }])
  })

  it('reads the homeowner-safe house and maps backend types to UI types', async () => {
    const fetch = mockFetch((url, init) => url === sitePath + '/house' && (init.method ?? 'GET') === 'GET' ? json([
      { type: 'meter_cabinet', zone: 'utility_room', existing: true },
      { type: 'service_connection_box', zone: 'grid_connection', existing: true },
      { type: 'heat_pump_location', zone: 'outside', existing: false },
      { type: 'wallbox', zone: 'outside', existing: true },
    ] satisfies Wire.HouseEntity[]) : undefined)
    await expect(httpApi.getHouse(siteId)).resolves.toEqual([
      { type: 'meter_cabinet', zone: 'utility_room', existing: true },
      { type: 'house_connection', zone: 'grid_connection', existing: true },
      { type: 'heat_pump_location', zone: 'outside', existing: false },
      { type: 'other', zone: 'outside', existing: true },
    ])
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('downloads a just-approved handover on a ready site even though approval bumped revision by 1', async () => {
    const path = sitePath + '/handovers'
    const exported = { handover_id: note.id, changed_since_approval: [] }
    mockFetch((url) => {
      if (url === sitePath) return json({
        ...fixture.site,
        readiness: { ready: true, blocking_finding_ids: [], unresolved_required_item_ids: [] },
      })
      if (url === sitePath + '/findings') return json([])
      if (url === path) return json([{ id: note.id, revision: fixture.site.revision - 1 }])
      if (url === path + '/' + note.id + '/export') return json(exported)
    })
    const result = await httpApi.exportHandover(siteId)
    expect(await result.text()).toBe(JSON.stringify(exported))
  })

  it('lists saved references, fetches A2UI messages, lists/creates visits, and requests evidence from a finding', async () => {
    const a2uiPayload = [
      { version: 'v0.9', createSurface: { surfaceId: 'clarification-' + requestId, catalogId: 'basic' } },
    ]
    const visitWire: Wire.Visit = { id: 'v-1', site_id: siteId, label: 'Visit 02', visited_at: at, created_at: at }
    mockFetch((url, init) => {
      if (url === sitePath + '/entities/' + entityId + '/references' && (init.method ?? 'GET') === 'GET') {
        return json([{
          id: 'ref-1', query: 'Meter', title: 'Sheet', url: 'https://example.org', snippet: 'Info',
          source_kind: 'external', fetched_at: at,
        }])
      }
      if (url === sitePath + '/clarifications/' + requestId + '/a2ui') return json(a2uiPayload)
      if (url === sitePath + '/visits' && init.method === 'POST') return json(visitWire, 201)
      if (url === sitePath + '/visits') return json([visitWire])
      if (url === sitePath + '/clarifications' && init.method === 'POST') return json(fixture.clarifications[0], 201)
    })
    await expect(httpApi.listReferences(siteId, entityId)).resolves.toHaveLength(1)
    await expect(httpApi.getClarificationA2ui(siteId, requestId)).resolves.toEqual(a2uiPayload)
    await expect(httpApi.listVisits(siteId)).resolves.toEqual([{ id: 'v-1', siteId, label: 'Visit 02', visitedAt: at, createdAt: at }])
    await expect(httpApi.createVisit(siteId, { label: 'Visit 02' })).resolves.toMatchObject({ id: 'v-1', label: 'Visit 02' })
    await expect(httpApi.actOnFinding(siteId, findingId, {
      action: 'request_evidence',
      clarification: { findingId, question: 'Send a clearer photo', control: { type: 'upload', accept: 'photo' }, respondent: 'homeowner' },
    }, 4)).resolves.toMatchObject({ revision: 4 })
  })
})
