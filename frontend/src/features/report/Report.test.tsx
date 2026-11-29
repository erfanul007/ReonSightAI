import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { recompute } from '@/api/mock/checklist'
import { demoSnapshot } from '@/api/mock/fixture'
import type { Finding, SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { Report } from './Report'
import { EntityInspector } from './EntityInspector'
import { checklistBars, reportModel } from './reportModel'

// Seed readiness is hand-written; recompute it with the mock's rule so the bars have a real total to sum to.
const consistent = (patch: Partial<SiteSnapshot> = {}) => {
  const s = { ...structuredClone(seedSnapshot), ...patch }
  recompute(s)
  return s
}

function Where() {
  return <output data-testid="search">{useLocation().search}</output>
}

const renderReport = (snapshot: SiteSnapshot) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/sites/site-demo?view=report']}>
        <Report snapshot={snapshot} siteId="site-demo" />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  )

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Report', () => {
  it('says "Not yet." with a blocker and keeps Approve disabled with its reason', () => {
    const s = consistent()
    expect(s.readiness.ready).toBe(false)
    renderReport(s)
    expect(screen.getByTestId('verdict').textContent).toBe('Not yet.')
    const n = reportModel(s).attention.filter((r) => r.blocks).length
    expect(screen.getByText(`${n} items left`)).toBeTruthy()
    const approve = screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement
    expect(approve.disabled).toBe(true)
    expect(document.getElementById(approve.getAttribute('aria-describedby')!)?.textContent).toBe(`Blocked by ${n} items`)
  })

  it('ranks attention by who acts: you, then the homeowner, then the planner', () => {
    const planner: Finding = { ...seedSnapshot.findings[0], id: 'fnd-planner', title: 'Grid operator approval', actor: 'planner', itemIds: [] }
    const s = consistent({ findings: [planner, ...seedSnapshot.findings] })
    renderReport(s)
    const who = [...document.querySelectorAll('[data-who]')].map((e) => e.getAttribute('data-who'))
    // Missing required items (recomputed) are all yours, so "you" repeats; the order of groups is what counts.
    expect(who.filter((w, i) => w !== who[i - 1])).toEqual(['you', 'homeowner', 'planner'])
    expect(who.slice(0, 2)).toEqual(['you', 'you']) // the two consultant blockers lead
    expect(screen.getByRole('list', { name: 'Needs attention' }).textContent).toContain('Grid operator approval')
  })

  it('shows an accepted blocker as booked, still blocking', () => {
    const s = consistent({ findings: seedSnapshot.findings.map((f) => f.id === 'fnd-asbestos' ? { ...f, state: 'accepted' as const } : f) })
    s.readiness = { ...s.readiness, ready: false, blockers: ['fnd-asbestos', ...s.readiness.blockers] } // D26: the backend keeps it
    renderReport(s)
    expect(screen.getByText(/Booked, still blocks/)).toBeTruthy()
  })

  it('checklist bars sum to readiness', () => {
    for (const s of [consistent(), demoSnapshot]) {
      const bars = checklistBars(s)
      expect(bars.reduce((n, b) => n + b.answered, 0)).toBe(s.readiness.answered)
      expect(bars.reduce((n, b) => n + b.applicable, 0)).toBe(s.readiness.applicable)
    }
    const s = consistent()
    renderReport(s)
    const rendered = [...document.querySelectorAll('[data-testid="bar"]')]
    expect(rendered.reduce((n, e) => n + Number(e.getAttribute('data-applicable')), 0)).toBe(s.readiness.applicable)
  })

  it('"Why?" opens the item trail', () => {
    renderReport(consistent())
    fireEvent.click(screen.getAllByRole('button', { name: 'Why?' })[0])
    expect(decodeURIComponent(screen.getByTestId('search').textContent!)).toMatch(/view=why:[\w-]+/)
  })

  it('says "Ready" and approves at the snapshot revision once nothing blocks', async () => {
    const approve = vi.spyOn(api, 'approveHandover').mockResolvedValue({ id: 'h-1', revision: 1 })
    const s = structuredClone(seedSnapshot)
    s.readiness = { ...s.readiness, ready: true, blockers: [], missingRequired: [] }
    renderReport(s)
    expect(screen.getByTestId('verdict').textContent).toBe('Ready')
    expect(reportModel(s).verdict.left).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(approve).toHaveBeenCalledWith('site-demo', s.revision))
    expect(await screen.findByRole('button', { name: 'Approved' })).toBeTruthy()
  })

  it('opens a checklist block drill-down and jumps to WhyTrail on item click', () => {
    const s = consistent()
    renderReport(s)
    const firstBar = document.querySelector('[data-testid="bar"] button') as HTMLButtonElement
    fireEvent.click(firstBar)
    const drawer = screen.getByRole('region', { name: /^Checklist:/ })
    expect(drawer).toBeTruthy()
    const itemBtn = drawer.querySelector('ul button') as HTMLButtonElement
    fireEvent.click(itemBtn)
    expect(decodeURIComponent(screen.getByTestId('search').textContent!)).toMatch(/view=why:/)
  })

  it('inspects a house component and looks up external web references', async () => {
    vi.spyOn(api, 'listReferences').mockResolvedValue([])
    const lookup = vi.spyOn(api, 'lookupReferences').mockResolvedValue([{
      id: 'ref-1', query: 'Meter', title: 'Hager ZB datasheet', url: 'https://example.org/zb',
      snippet: 'Meter cabinet specifications', sourceKind: 'external', fetchedAt: '2026-11-29T10:00:00Z',
    }])
    const entity = seedSnapshot.entities[0]
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <EntityInspector
          siteId="site-demo"
          snapshot={seedSnapshot}
          entity={entity}
          onOpenEvidence={() => {}}
          onOpenItem={() => {}}
          onOpenFinding={() => {}}
          onClose={() => {}}
        />
      </QueryClientProvider>,
    )
    expect(screen.getByRole('region', { name: `Component: ${entity.label}` })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Look up web references/ }))
    await waitFor(() => expect(lookup).toHaveBeenCalledWith('site-demo', entity.id))
    expect(await screen.findByText('Hager ZB datasheet')).toBeTruthy()
  })
})
