import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { seedSnapshot } from '@/test/seedSnapshot'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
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
  it('renders the demo site with scope chips, counts, and disabled New site button', async () => {
    renderSiteList()

    await waitFor(() => {
      expect(screen.getByText(/Example property/i)).toBeTruthy()
    })

    expect(screen.getByText('Demo site')).toBeTruthy()
    expect(screen.getByText('Visit 01')).toBeTruthy()
    expect(screen.getByText('PV')).toBeTruthy()
    expect(screen.getByText('Battery')).toBeTruthy()
    expect(screen.getByText('Heat pump')).toBeTruthy()
    expect(screen.getByText('3/24')).toBeTruthy()
    expect(screen.getByText('3 actions open')).toBeTruthy()

    const profile = screen.getByText('Clara Consultant')
    profile.click()
    expect(profile.closest('details')?.open).toBe(true)
    expect(screen.getByText('consultant@demo.local')).toBeTruthy()

    const newSiteBtn = screen.getByRole('button', { name: /New site/i }) as HTMLButtonElement
    expect(newSiteBtn.disabled).toBe(true)
    expect(newSiteBtn.getAttribute('title')).toBe('Coming soon')
  })
})
