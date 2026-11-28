import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Run, SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { AnalyseStep } from './AnalyseStep'
import * as propertyMeta from './house/propertyMeta'
import { plainRunError, summarise } from './summary'

vi.mock('./house/HouseScene3D', () => ({ default: () => null }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const run = (patch: Partial<Run>): Run => ({ ...seedSnapshot.run, ...patch })
const withRun = (patch: Partial<Run>, extra: Partial<SiteSnapshot> = {}): SiteSnapshot => ({ ...seedSnapshot, ...extra, run: run(patch) })

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderStep(snapshot: SiteSnapshot) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/sites/site-demo/analyse']}>
        <Routes>
          <Route path="*" element={<><AnalyseStep snapshot={snapshot} /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('AnalyseStep', () => {
  it('shows the real stages with the current one marked and the source count while running', () => {
    renderStep(withRun({ status: 'running', stage: 'linking', processedSources: 3, totalSources: 6 }))
    expect(screen.getAllByRole('listitem').filter((li) => li.getAttribute('aria-current') === 'step')).toHaveLength(1)
    expect(screen.getByText(/Linking what belongs together/).closest('li')?.getAttribute('aria-current')).toBe('step')
    expect(screen.getByText('3 of 6 sources read')).toBeTruthy()
    expect((screen.getByRole('button', { name: /Review findings/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows indeterminate progress with processed primary evidence when no stage is reported', () => {
    const evidence: SiteSnapshot['evidence'] = [
      { ...seedSnapshot.evidence[0], processing: 'processed' },
      { ...seedSnapshot.evidence[1], processing: 'processing' },
      { ...seedSnapshot.evidence[2], processing: 'failed' },
      { ...seedSnapshot.evidence[3], processing: 'processed', derivedFrom: { videoId: 'video-01', tSeconds: 12 } },
    ]
    renderStep(withRun({ status: 'running', stage: null, processedSources: 0, totalSources: 0 }, { evidence }))
    expect(screen.getByRole('status').textContent).toContain('Analysing…')
    expect(screen.getByText('1 of 3 sources read')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Analysis stages' })).toBeNull()
  })

  it('shows a failed run without the exception class and offers Try again', () => {
    renderStep(withRun({ status: 'failed', error: 'RuntimeError: Extraction timed out for video-01' }))
    expect(screen.getByRole('alert').textContent).toContain('Extraction timed out for video-01.')
    expect(document.body.textContent).not.toContain('RuntimeError')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Back to collect/ })).toBeTruthy()
  })

  it('falls back to a generic sentence when the error is a trace', () => {
    renderStep(withRun({ status: 'failed', error: 'Traceback (most recent call last):\n  File "x.py", line 3' }))
    expect(screen.getByRole('alert').textContent).toContain('Something went wrong while reading the evidence.')
  })

  it('summarises a completed run and goes to review', () => {
    renderStep(withRun({ status: 'completed' }))
    expect(screen.getByText(summarise(seedSnapshot))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Review findings →' }))
    expect(screen.getByTestId('where').textContent).toBe('/sites/site-demo/review')
  })

  it('counts missing required answers when there are no findings to review and goes to the checklist', () => {
    const closed = withRun({ status: 'completed' }, {
      findings: seedSnapshot.findings.map((f) => ({ ...f, state: 'accepted' as const })),
      readiness: { ...seedSnapshot.readiness, missingRequired: ['one', 'two'] },
    })
    renderStep(closed)
    expect(screen.getByText(/No findings to review\. 2 required checklist items still need answers\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Go to checklist →' }))
    expect(screen.getByTestId('where').textContent).toBe('/sites/site-demo/checklist')
  })

  it.each([true, false])('lists unplaced entities with WebGL support = %s', (supported) => {
    vi.spyOn(propertyMeta, 'detectWebGLSupport').mockReturnValue(supported)
    const [one, two, placed] = seedSnapshot.entities
    renderStep(withRun({ status: 'completed' }, {
      entities: [{ ...one, zone: 'unplaced' }, { ...two, zone: 'unplaced' }, { ...placed, zone: 'roof' }],
    }))
    expect(screen.getByText(`Not placed on the house: ${one.label}, ${two.label}`)).toBeTruthy()
    expect(Boolean(screen.queryByRole('img', { name: /Schematic of the property/ }))).toBe(supported)
  })

  it('explains an idle run in one line and offers Start analysis', () => {
    renderStep(withRun({ status: 'idle' }))
    expect(screen.getByRole('button', { name: 'Start analysis' })).toBeTruthy()
  })
})

describe('summary', () => {
  it('counts open findings and blockers only', () => {
    const open = seedSnapshot.findings.filter((f) => f.state === 'open')
    const blocking = open.filter((f) => f.blocksReadiness).length
    const sentence = summarise(seedSnapshot)
    expect(sentence).toContain(`${seedSnapshot.entities.length} components`)
    expect(sentence).toContain(`${open.length} thing`)
    if (blocking > 0) expect(sentence).toContain('block')
  })

  it('cleans error text', () => {
    expect(plainRunError('httpx.ReadTimeout: model call timed out')).toBe('Model call timed out.')
    expect(plainRunError('')).toBeNull()
    expect(plainRunError(undefined)).toBeNull()
  })
})
