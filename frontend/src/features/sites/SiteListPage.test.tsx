import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { seedSnapshot } from '@/test/seedSnapshot'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { SiteListPage } from './SiteListPage'

// UI tests run against the stable seed, not the live demo mock.
beforeEach(() => {
  vi.spyOn(api, 'listSites').mockResolvedValue([seedSnapshot.site])
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderSiteList() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <SiteListPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('SiteListPage', () => {
  it('links the whole site row and is the only control on the page', async () => {
    renderSiteList()

    const row = await screen.findByRole('link', { name: /Example property/i })
    expect(row.getAttribute('href')).toBe('/sites/site-demo')
    expect(row.textContent).toContain(seedSnapshot.site.address)
    expect(row.textContent).toContain('Ready for review · 3 open')
    expect(screen.getByText('Demo')).toBeTruthy()

    // The whole row is the one control: no extra buttons, and the name is plain text.
    expect(screen.queryAllByRole('button')).toHaveLength(0)

    const profile = screen.getByText('Clara Consultant')
    profile.click()
    expect(profile.closest('details')?.open).toBe(true)
    expect(screen.getByText('consultant@demo.local')).toBeTruthy()
  })
})
