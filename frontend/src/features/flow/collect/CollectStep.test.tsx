import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { CollectStep } from './CollectStep'

afterEach(cleanup)

const idleRun = { id: 'run-0', status: 'idle', stage: null, processedSources: 0, totalSources: 0, startedAt: null, finishedAt: null } as const
const empty: SiteSnapshot = { ...seedSnapshot, evidence: [], findings: [], entities: [], run: idleRun }
const withEvidence: SiteSnapshot = {
  ...empty,
  evidence: seedSnapshot.evidence.slice(0, 2).map((item) => ({ ...item, processing: 'uploaded' as const })),
}

function renderStep(snapshot: SiteSnapshot) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <CollectStep snapshot={snapshot} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('CollectStep', () => {
  it('disables Analyse visit with a one-line reason while there is no evidence', () => {
    renderStep(empty)
    expect(screen.getByRole('heading', { name: 'What did you see on site?' })).toBeTruthy()
    const primary = screen.getByRole('button', { name: /Analyse visit/ }) as HTMLButtonElement
    expect(primary.disabled).toBe(true)
    expect(screen.getByText(/Add a photo, clip, transcript or note/)).toBeTruthy()
  })

  it('enables Analyse visit once evidence exists and lists it calmly', () => {
    renderStep(withEvidence)
    expect((screen.getByRole('button', { name: /Analyse visit/ }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getAllByText('Not analysed')).toHaveLength(2)
  })

  it('offers Continue and a quiet Analyse again when the visit is analysed and nothing is new', () => {
    renderStep(seedSnapshot)
    expect(screen.getByRole('button', { name: 'Continue →' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Analyse again' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Analyse visit/ })).toBeNull()
  })

  it('reveals the inline transcript/note form from the text link, without tabs or a dialog', () => {
    renderStep(empty)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add a transcript or note instead' }))
    expect(screen.getByRole('textbox')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add note' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('tab')).toBeNull()
    fireEvent.click(screen.getByLabelText('A transcript'))
    expect(screen.getByRole('button', { name: 'Add transcript' })).toBeTruthy()
  })

  it('has a keyboard-reachable dropzone and states the file limits', () => {
    renderStep(empty)
    expect(screen.getByRole('button', { name: /Drop photos and clips here/ })).toBeTruthy()
    expect(screen.getByText(/2 minutes and 200 MB/)).toBeTruthy()
  })
})
