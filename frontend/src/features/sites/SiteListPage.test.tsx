import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { SiteListPage } from './SiteListPage'

afterEach(() => cleanup())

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

    const newSiteBtn = screen.getByRole('button', { name: /New site/i }) as HTMLButtonElement
    expect(newSiteBtn.disabled).toBe(true)
    expect(newSiteBtn.getAttribute('title')).toBe('Coming soon')
  })
})
