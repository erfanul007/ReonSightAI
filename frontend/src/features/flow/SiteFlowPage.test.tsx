import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, it } from 'vitest'
import { keys } from '@/api/hooks'
import { seedSnapshot } from '@/test/seedSnapshot'
import { SiteFlowPage } from './SiteFlowPage'
import { defaultStep } from './steps'

afterEach(cleanup)

it.each(['failed', 'stale'] as const)('opens Analyse for a %s run even when there are open findings', (status) => {
  expect(seedSnapshot.findings.some((finding) => finding.state === 'open')).toBe(true)
  expect(defaultStep({ ...seedSnapshot, run: { ...seedSnapshot.run, status } })).toBe('analyse')
})

it('focuses the new step heading on navigation and leaves initial and query-only focus alone', () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } })
  const base = `/sites/${seedSnapshot.site.id}`
  client.setQueryData(keys.snapshot(seedSnapshot.site.id), seedSnapshot)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`${base}/checklist`]}>
        <Link to={`${base}/handover?details=1`}>Focus sentinel</Link>
        <Routes>
          <Route path="/sites/:siteId/:step" element={<SiteFlowPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const sentinel = screen.getByRole('link', { name: 'Focus sentinel' })
  expect(document.activeElement).toBe(document.body)

  fireEvent.click(screen.getByRole('button', { name: /Continue to handover/ }))
  const heading = screen.getByRole('heading', { level: 1, name: 'Hand over for planning' })
  expect(heading.tabIndex).toBe(-1)
  expect(document.activeElement).toBe(heading)

  sentinel.focus()
  fireEvent.click(sentinel)
  expect(document.activeElement).toBe(sentinel)
})
