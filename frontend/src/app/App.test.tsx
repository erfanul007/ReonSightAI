import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { HttpError } from '@/api/http/client'
import type { SiteSummary } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'

const site = { ...seedSnapshot.site, id: 'a', name: 'Birkenallee 3', address: 'Birkenallee 3, 14467 Potsdam' } as SiteSummary

// App keeps one query client for the page's lifetime, so each test loads a fresh copy of the app and its api.
async function load() {
  vi.resetModules()
  const { api } = await import('@/api')
  const { App } = await import('./App')
  return { api, App }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('a browser left in the homeowner role is switched back, not told the API is offline', async () => {
  const { api, App } = await load()
  const list = vi.spyOn(api, 'listSites').mockRejectedValueOnce(new HttpError(403, 'forbidden', 'Not allowed.')).mockRejectedValueOnce(new HttpError(403, 'forbidden', 'Not allowed.')).mockResolvedValue([])
  const back = vi.spyOn(api, 'asProfessional').mockResolvedValue(undefined)
  render(<App />)
  await waitFor(() => expect(back).toHaveBeenCalledTimes(1), { timeout: 4000 })
  expect(await screen.findByText('No sites yet', undefined, { timeout: 4000 })).toBeTruthy()
  expect(screen.queryByText(/API offline/)).toBeNull()
  expect(list.mock.calls.length).toBeGreaterThanOrEqual(3)
})

it('the user chip opens a profile menu with both users; the homeowner profile needs a site', async () => {
  const { api, App } = await load()
  vi.spyOn(api, 'listSites').mockResolvedValue([site])
  vi.spyOn(api, 'getSnapshot').mockResolvedValue(seedSnapshot)
  const invite = vi.spyOn(api, 'createInvitation').mockResolvedValue({ url: 'http://localhost/invite/tok' } as Awaited<ReturnType<typeof api.createInvitation>>)
  render(<App />)
  expect(screen.queryByRole('menu')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Clara Consultant/ }))
  const menu = screen.getByRole('menu', { name: 'Switch profile' })
  expect(within(menu).getByRole('menuitemradio', { name: /Clara Consultant.*Installer/ }).getAttribute('aria-checked')).toBe('true')
  fireEvent.click(await within(menu).findByRole('menuitemradio', { name: /Hanna Fischer.*Homeowner.*Birkenallee 3/ }))
  await waitFor(() => expect(invite).toHaveBeenCalledWith('a'))
})
