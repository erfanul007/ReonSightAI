import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { seedSnapshot as demoSnapshot } from '@/test/seedSnapshot'
import type { SiteSnapshot } from '@/api/types'
import { PropertyExplorer } from './PropertyExplorer'

afterEach(cleanup)

function renderProperty(snapshot: SiteSnapshot, initialEntry = '/sites/site-demo?mode=list') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <PropertyExplorer snapshot={snapshot} />
    </MemoryRouter>,
  )
}

describe('PropertyExplorer', () => {
  it('shows unplaced entities under an Unplaced heading in list view', () => {
    renderProperty(demoSnapshot, '/sites/site-demo?mode=list')

    const unplacedHeading = screen.getByRole('heading', { name: 'Unplaced' })
    expect(unplacedHeading).toBeTruthy()
    expect(screen.getByText('Possible heat pump location')).toBeTruthy()
  })

  it('labels candidate entities (existing: false) as Candidate', () => {
    renderProperty(demoSnapshot, '/sites/site-demo?mode=list')

    const candidateBadges = screen.getAllByText('Candidate')
    expect(candidateBadges.length).toBeGreaterThanOrEqual(1)
  })

  it('falls back to the component list with a note when WebGL is unavailable in 3D mode', () => {
    renderProperty(demoSnapshot, '/sites/site-demo?mode=3d')

    expect(screen.getByRole('status').textContent).toContain('3D view is unavailable')
    expect(screen.getByRole('heading', { name: 'Unplaced' })).toBeTruthy()
  })
})
