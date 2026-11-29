import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { seedSnapshot } from '@/test/seedSnapshot'
import { EvidenceFlow } from '.'

afterEach(cleanup)

it('draws the real counts and maps the run stage to business-language steps', () => {
  const run = { ...seedSnapshot.run, status: 'running' as const, stage: 'linking' as const, processedSources: 4, totalSources: 6 }
  const { container } = render(<EvidenceFlow snapshot={{ ...seedSnapshot, run }} />)
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('2 facts, 3 components, 2 answered')
  expect(container.querySelectorAll('[data-link]')).toHaveLength(5)
  expect(screen.getByText('4 of 6 sources read')).toBeTruthy()
  const state = (label: string) => screen.getByText(label).closest('li')?.getAttribute('data-state')
  expect(state('Reading the photos')).toBe('done')
  expect(state('Linking what belongs together')).toBe('current')
  expect(state('Skeptic double-checks')).toBe('upcoming')
})
