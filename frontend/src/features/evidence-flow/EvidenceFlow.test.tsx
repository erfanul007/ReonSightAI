import { afterEach, expect, it } from 'vitest'
import { cleanup, render as rtlRender, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { seedSnapshot } from '@/test/seedSnapshot'
import { EvidenceFlow } from '.'

afterEach(cleanup)

// the activity log under the steps reads through a query, so the diagram needs a client around it
const render = (ui: ReactElement) => rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>)

it('draws the real counts and maps the run stage to business-language steps', () => {
  const run = { ...seedSnapshot.run, status: 'running' as const, stage: 'linking' as const, processedSources: 4, totalSources: 6 }
  const { container } = render(<EvidenceFlow snapshot={{ ...seedSnapshot, run }} />)
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('2 facts, 3 components, 2 answered')
  expect(container.querySelectorAll('[data-link]')).toHaveLength(5)
  expect(screen.getByText('4 of 6 sources read')).toBeTruthy()
  const state = (label: string) => screen.getByText(label).closest('li')?.getAttribute('data-state')
  expect(state('Reading photos and clips')).toBe('done')
  expect(state('Building the house picture')).toBe('current')
  expect(state('Double-checking the answers')).toBe('upcoming')
})

it('keeps every box inside the drawing, however long the transcript is', () => {
  const note = { ...seedSnapshot.evidence[0], id: 'note-01', kind: 'note' as const, keyframes: undefined }
  const { container } = render(<EvidenceFlow snapshot={{ ...seedSnapshot, evidence: [...seedSnapshot.evidence, note] }} />)
  const height = Number(screen.getByRole('img').getAttribute('viewBox')!.split(' ')[3])
  const boxes = [...container.querySelectorAll('[data-node] rect')].map((r) => ({ y: Number(r.getAttribute('y')), h: Number(r.getAttribute('height')) }))
  expect(boxes.length).toBeGreaterThanOrEqual(8) // four kinds of source and the four later columns
  for (const b of boxes) {
    expect(b.y).toBeGreaterThanOrEqual(0)
    expect(b.y + b.h).toBeLessThanOrEqual(height)
  }
})
