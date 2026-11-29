import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Clarification, Followup, SiteSnapshot } from '@/api/types'
import { PhonePreview, SmsDraftCard } from '.'

const fake = vi.hoisted(() => ({ listFollowups: vi.fn(), sendFollowup: vi.fn(), getSnapshot: vi.fn() }))
vi.mock('@/api', () => ({ api: fake }))

const FULL = '+4915112345678'
const draft: Followup = {
  id: 'fu-1', siteId: 'site-demo', clarificationIds: ['clr-1'], draftText: 'Hello, we still need a photo.\nAnswer here:',
  sentText: null, state: 'draft', phoneSuffix: null, providerMessageId: null, error: null, inviteUrl: null,
  createdAt: '2026-11-29T10:22:00Z', sentAt: null,
}
const invite = 'http://localhost:5173/invite/tok'
const sent: Followup = {
  ...draft, state: 'sent', sentText: `${draft.draftText}\n${invite}`, phoneSuffix: '***678', providerMessageId: 'm-1',
  inviteUrl: invite, sentAt: '2026-11-29T10:24:00Z',
}
const unconfigured: Followup = { ...sent, state: 'failed', error: 'vonage_unconfigured', providerMessageId: null }

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <SmsDraftCard siteId="site-demo" followupId="fu-1" />
    </QueryClientProvider>,
  )
}

async function approveWith(phone: string) {
  fireEvent.change(await screen.findByLabelText("Homeowner's mobile number"), { target: { value: phone } })
  const button = screen.getByRole('button', { name: 'Approve and send' })
  fireEvent.click(button)
  fireEvent.click(button)
}

beforeEach(() => {
  fake.listFollowups.mockResolvedValue([draft])
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('SmsDraftCard', () => {
  it('sends exactly once on a double click', async () => {
    fake.sendFollowup.mockResolvedValue(sent)
    renderCard()
    await approveWith('+49 151 12345678')
    await screen.findByText(/Sent to \*\*\*678/)
    expect(fake.sendFollowup).toHaveBeenCalledTimes(1)
    expect(fake.sendFollowup).toHaveBeenCalledWith('site-demo', 'fu-1', { text: draft.draftText, phone: FULL })
  })

  it('does not send an invalid number', async () => {
    renderCard()
    await approveWith('0151 123')
    expect(fake.sendFollowup).not.toHaveBeenCalled()
    expect(screen.getByText(/international format/)).toBeTruthy()
  })

  it('shows only the 3-digit suffix after sending, never the full number', async () => {
    fake.sendFollowup.mockResolvedValue(sent)
    const { container } = renderCard()
    await approveWith(FULL)
    await screen.findByText(/Sent to \*\*\*678/)
    fireEvent.click(screen.getByRole('button', { name: 'Preview on a phone' }))
    expect(container.innerHTML).not.toContain('12345678')
    expect(container.querySelector('input[type="tel"]')).toBeNull()
  })

  it('offers copy text and link when SMS is not set up', async () => {
    fake.sendFollowup.mockResolvedValue(unconfigured)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderCard()
    await approveWith(FULL)
    fireEvent.click(await screen.findByRole('button', { name: 'Copy text and link' }))
    expect(screen.getByText(/SMS isn't set up/)).toBeTruthy()
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${draft.draftText}\n${invite}`))
  })

  it('shows an HTTP error on the card and lets the user retry', async () => {
    fake.sendFollowup.mockRejectedValueOnce(new Error('500 Server error')).mockResolvedValueOnce(sent)
    renderCard()
    await approveWith(FULL)
    expect((await screen.findByRole('alert')).textContent).toContain('500 Server error')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText(/Sent to \*\*\*678/)
    expect(fake.sendFollowup).toHaveBeenCalledTimes(2)
  })
})

describe('PhonePreview timeline', () => {
  const steps = (container: HTMLElement) =>
    [...container.querySelectorAll('li')].map((li) => `${li.dataset.done === 'true' ? 'done' : 'open'}: ${li.textContent}`)
  const snapshotWith = (state: Clarification['state']) =>
    ({ clarifications: [{ id: 'clr-1', state }] }) as unknown as SiteSnapshot

  it('does not show sent before sending', () => {
    const { container } = render(<PhonePreview followup={draft} snapshot={snapshotWith('open')} />)
    const lines = steps(container)
    expect(lines[0]).toMatch(/^done: Drafted/)
    expect(lines.join('\n')).not.toMatch(/sent/i)
    expect(lines.filter((line) => line.startsWith('done'))).toHaveLength(1)
  })

  it('marks sent and answered only when the data shows it', () => {
    const { container } = render(<PhonePreview followup={sent} snapshot={snapshotWith('answered')} />)
    const lines = steps(container)
    expect(lines[1]).toMatch(/^done: Approved and sent to \*\*\*678/)
    expect(lines[2]).toMatch(/^done: Homeowner answered/)
  })
})
