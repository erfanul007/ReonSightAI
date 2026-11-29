import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import type { Evidence, SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { overlay, sitePhase } from './phase'
import { SitePage } from './SitePage'

const snap = (patch: Partial<SiteSnapshot> = {}, run: Partial<SiteSnapshot['run']> = {}): SiteSnapshot => ({
  ...structuredClone(seedSnapshot),
  ...patch,
  run: { ...seedSnapshot.run, ...run },
})

const states: Record<string, SiteSnapshot> = {
  start: snap({ evidence: [], entities: [], findings: [], clarifications: [] }, { status: 'idle', finishedAt: null }),
  working: snap({}, { status: 'running', stage: 'extracting', processedSources: 3, finishedAt: null }),
  'needs-you': seedSnapshot,
  report: snap({
    findings: seedSnapshot.findings.map((f) => ({ ...f, state: 'accepted' as const })),
    clarifications: seedSnapshot.clarifications.filter((c) => c.respondent === 'homeowner'),
  }),
}

describe('sitePhase', () => {
  it.each(Object.entries(states))('%s', (phase, s) => expect(sitePhase(s)).toBe(phase))

  it('evidence but never analysed is still start; an open professional question needs you', () => {
    expect(sitePhase(snap({}, { status: 'idle' }))).toBe('start')
    const q = snap({ findings: [], clarifications: [{ id: 'q', findingId: null, question: '?', control: { type: 'text' },
      respondent: 'professional', state: 'open' }] })
    expect(sitePhase(q)).toBe('needs-you')
  })

  it('failed and stale overlay the phase without changing it', () => {
    expect(overlay(seedSnapshot)).toBeNull()
    const failed = snap({}, { status: 'failed' })
    expect([sitePhase(failed), overlay(failed)]).toEqual(['needs-you', 'failed'])
    expect(overlay(snap({}, { status: 'stale' }))).toBe('stale')
  })
})

function renderSite(s: SiteSnapshot) {
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(s)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/sites/${s.site.id}`]}>
        <Routes>
          <Route path="/sites/:siteId" element={<SitePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.spyOn(api, 'subscribe').mockReturnValue(() => {})
  vi.spyOn(api, 'listFollowups').mockResolvedValue([])
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('SitePage layout per phase', () => {
  it('start: the chat is the stage with a drop zone', async () => {
    renderSite(states.start)
    expect(await screen.findByRole('region', { name: 'Drop the visit' })).toBeTruthy()
    expect(document.querySelector('[data-layout="stage"]')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Waiting for evidence')
  })

  it.each([['working', 'Evidence flow'], ['needs-you', 'Questions']])('%s: chat left, canvas right', async (phase, slot) => {
    renderSite(states[phase])
    expect(await screen.findByRole('region', { name: slot })).toBeTruthy()
    expect(document.querySelector('[data-layout="split"]')).toBeTruthy()
    expect(document.querySelector(`[data-slot="${phase}"]`)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Assistant' })).toBeTruthy()
  })

  it('report: full width with a floating bubble that opens the chat', async () => {
    renderSite(states.report)
    fireEvent.click(await screen.findByRole('button', { name: /Ask about this report/ }))
    expect(document.querySelector('[data-layout="report"] [data-slot="report"]')).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Assistant' })).toBeTruthy()
  })

  it('failed run: greyed canvas with the last-result ribbon', async () => {
    renderSite(snap({}, { status: 'failed', finishedAt: '2026-11-28T09:42:00Z' }))
    expect(await screen.findByText(/Analysis failed · Last result/)).toBeTruthy()
    expect(document.querySelector('[data-overlay="failed"]')).toBeTruthy()
  })
})

it('upload: dropped files stream into the thread as cards, then the assistant offers Start', async () => {
  const added: Evidence = { id: 'photo-40', kind: 'photo', label: 'Roof', area: null, processing: 'uploaded',
    contributor: 'professional', addedAt: '2026-11-29T09:00:00Z' }
  const upload = vi.spyOn(api, 'uploadEvidence').mockResolvedValue([added])
  renderSite(states.start)
  const zone = await screen.findByRole('region', { name: 'Drop the visit' })
  const file = new File(['x'], 'roof.jpg', { type: 'image/jpeg' })
  vi.mocked(api.getSnapshot).mockResolvedValue({ ...states.start, evidence: [added] })
  fireEvent.drop(within(zone).getByRole('button', { name: /Attach files/ }), { dataTransfer: { files: [file] } })

  await waitFor(() => expect(upload).toHaveBeenCalledWith('site-demo', [file]))
  const thread = screen.getByRole('log')
  expect(await within(thread).findByText('roof.jpg')).toBeTruthy()
  expect(await within(thread).findByText('Got 1 photo.')).toBeTruthy()
  expect(within(screen.getByRole('list', { name: 'Added evidence' })).getByText('photo-40')).toBeTruthy()
  expect(await screen.findByRole('button', { name: 'Start' })).toBeTruthy()
})

describe('layoutFor after a failed run', () => {
  it('keeps the assistant in view instead of the full-width report', async () => {
    const { layoutFor } = await import('./SitePage')
    expect(layoutFor('report', '', true)).toBe('working')
    expect(layoutFor('report', 'report', true)).toBe('report')
    expect(layoutFor('report', '', false)).toBe('report')
  })
})
