import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { demoSnapshot } from '@/api/mock/fixture'
import { ITEM } from '@/api/mock/demoAnswers'
import type { SiteSnapshot } from '@/api/types'
import { mockApi } from '@/api/mock/mockApi'
import { demoLedger, mapLedger } from './api'
import { groupMeter, PromiseLedgerPage } from './PromiseLedgerPage'

afterEach(cleanup)

const clone = () => structuredClone(demoSnapshot) as SiteSnapshot

describe('demo ledger (real detector output, statuses from the replayed checklist)', () => {
  it('counts every promise and flags the empty outdoor-unit slot in the consultant’s words', () => {
    const ledger = demoLedger(clone())
    expect(ledger.analysed).toBe(true)
    expect(ledger.counts).toEqual({ promised: 16, kept: 12, missing: 4, waiting: 0, noted: 0 })
    const outdoor = ledger.promises.find((p) => p.rule === 'outdoor')!
    expect(outdoor.status).toBe('missing')
    expect(outdoor.quote).toContain('with a bit of the surroundings')
    expect(outdoor.homeownerSafe).toBe(true)
    const cabinet = ledger.promises.find((p) => p.rule === 'meter_cabinet')!
    expect(cabinet.status).toBe('kept')
    expect(cabinet.keptEvidence.map((e) => e.sourceId)).toEqual(['photo-25'])
  })

  it('waits for the analysis before calling anything missing', () => {
    const snapshot = clone()
    snapshot.run.status = 'idle'
    for (const answer of Object.values(snapshot.answers)) answer.value = null
    const ledger = demoLedger(snapshot)
    expect(ledger.analysed).toBe(false)
    expect(ledger.counts.missing).toBe(0)
    expect(ledger.counts.waiting).toBe(16)
  })

  it('never offers a homeowner request for the open meter cabinet', () => {
    const snapshot = clone()
    snapshot.answers[ITEM.meterPhotos].value = null
    const cabinet = demoLedger(snapshot).promises.find((p) => p.rule === 'meter_cabinet')!
    expect(cabinet.status).toBe('missing')
    expect(cabinet.homeownerSafe).toBe(false)
    expect(cabinet.requestQuestion).toBeNull()
  })

  it('checks spoken meter numbers against the checklist', () => {
    const meters = demoLedger(clone()).readings.filter((r) => r.kind === 'meter_number')
    expect(meters.map((m) => m.value)).toEqual(['1ESY1161842907', '1EBZ0104472318'])
    const reading = demoLedger(clone()).readings.find((r) => r.kind === 'register_1_8_0')!
    expect([reading.value, reading.unit, reading.meter]).toEqual(['61874', 'kWh', '1ESY1161842907'])
  })
})

it('maps the wire ledger', () => {
  const ledger = mapLedger({
    consultant_speaker: 'Speaker 1', analysed: true,
    counts: { promised: 1, kept: 0, missing: 1, waiting: 0, noted: 0 },
    promises: [{
      id: 'transcript-01-s130', source_id: 'transcript-01', segment: 130, t_seconds: 772.6, quote: 'I’ll take a picture.',
      medium: 'photo', subject: 'Service connection box, closed', rule: 'connection_box', item_ids: ['i1'],
      item_title: 'Photo of the service connection box', status: 'missing', kept_evidence: [], shots: 1,
      homeowner_safe: true, request_question: 'Could you…', finding_id: 'f1', clarification_id: 'c1',
      request_state: 'answered', homeowner_evidence: [{ evidence_id: 'e9', source_id: 'photo-09' }],
    }],
    readings: [],
  })
  expect(ledger.promises[0]).toMatchObject({
    sourceId: 'transcript-01', tSeconds: 772.6, itemIds: ['i1'], findingId: 'f1', requestState: 'answered',
    homeownerEvidence: [{ evidenceId: 'e9', sourceId: 'photo-09' }],
  })
})

it('groups a meter number the way it is printed', () => {
  expect(groupMeter('1ESY1161842907')).toBe('1 ESY 1161 8429 07')
  expect(groupMeter('n/a')).toBe('n/a')
})

describe('PromiseLedgerPage', () => {
  const renderPage = () =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/sites/site-demo/promises']}>
          <Routes>
            <Route path="/sites/:siteId/promises" element={<PromiseLedgerPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

  it('leads with what is missing and asks the homeowner with the safe wording', async () => {
    renderPage()
    expect((await screen.findByRole('heading', { name: /promised|photos/ })).textContent).toBe('4 promised photos are not in the visit.')
    // the assistant already asked for the heat pump spot: the ledger shows that request instead of a second one
    const outdoor = screen.getByRole('listitem', { name: 'Outdoor unit location with surroundings' })
    expect(within(outdoor).getByText('Not in the visit')).toBeTruthy()
    expect(within(outdoor).getByText('Asked the homeowner')).toBeTruthy()
    expect(within(outdoor).queryByRole('button', { name: 'Ask the homeowner' })).toBeNull()

    const card = screen.getByRole('listitem', { name: 'Feed-in reading 2.8.0' })
    expect(within(card).getByText(/without opening anything/)).toBeTruthy() // the safe request wording
    const ask = within(card).getByRole('button', { name: 'Ask the homeowner' })
    // one primary per view: only the first missing card's button is the sun-yellow one
    const buttons = screen.getAllByRole('button', { name: 'Ask the homeowner' })
    expect(buttons.filter((b) => b.className === 'rs-btn')).toHaveLength(1)
    fireEvent.click(ask)
    await waitFor(() => expect(within(card).getByText('Asked the homeowner')).toBeTruthy())
    expect(within(card).queryByRole('button', { name: 'Ask the homeowner' })).toBeNull()
    // a real request: it is on the site, where the homeowner's page reads its tasks
    const site = await mockApi.getSnapshot('site-demo')
    expect(site.clarifications.find((c) => c.id === 'clr-promise-transcript-1-s125')).toMatchObject({
      respondent: 'homeowner', state: 'open', control: { type: 'upload', accept: 'photo' },
    })
  })

  it('filters to the missing ones and lists the readings', async () => {
    renderPage()
    await screen.findByRole('heading', { name: /promised|photos/ })
    fireEvent.click(screen.getByRole('button', { name: /^Not in the visit/ }))
    expect(screen.getAllByRole('listitem').filter((li) => li.classList.contains('rs-card'))).toHaveLength(4)
    expect(screen.getByText('1 ESY 1161 8429 07')).toBeTruthy()
    expect(screen.getAllByText('Matches the checklist').length).toBeGreaterThan(0)
  })
})
