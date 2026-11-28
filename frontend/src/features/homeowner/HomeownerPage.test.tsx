import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/api'
import { HomeownerPage } from './HomeownerPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderHomeowner(token = 'demo-invite') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/invite/${token}`]}>
        <Routes>
          <Route path="/invite/:token" element={<HomeownerPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('HomeownerPage', () => {
  it('always offers "I don\'t know" and allows completing the flow', async () => {
    vi.spyOn(api, 'getInvitation').mockResolvedValue({
      siteName: 'Example property · Lindenweg 7',
      askedBy: 'Alex Meyer',
      requests: [
        {
          id: 'clr-1',
          findingId: null,
          question: 'Please upload a photo of the outdoor spot.',
          example: 'Stand 5 m back.',
          control: { type: 'upload', accept: 'photo' },
          respondent: 'homeowner',
          state: 'open',
        },
        {
          id: 'clr-2',
          findingId: null,
          question: 'Is there a side gate to the yard?',
          control: { type: 'choice', options: ['Yes', 'No'] },
          respondent: 'homeowner',
          state: 'open',
        },
      ],
    })
    const submitSpy = vi.spyOn(api, 'submitInvitation').mockResolvedValue(undefined)

    renderHomeowner()

    await screen.findByText('1 of 2')
    expect(screen.getByText('Example property · Lindenweg 7')).toBeTruthy()
    expect(screen.getByText('Asked by Alex Meyer')).toBeTruthy()

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement
    expect(fileInput.getAttribute('accept')).toBe('image/*')
    expect(fileInput.getAttribute('capture')).toBe('environment')

    const unknownBtn1 = screen.getByRole('button', { name: /I don’t know|I don't know/i })
    expect(unknownBtn1).toBeTruthy()
    fireEvent.click(unknownBtn1)
    fireEvent.click(screen.getByRole('button', { name: 'Send and continue' }))

    await waitFor(() => expect(submitSpy).toHaveBeenCalledWith('demo-invite', 'clr-1', 'unknown'))

    await screen.findByText('2 of 2')
    const unknownBtn2 = screen.getByRole('button', { name: /I don’t know|I don't know/i })
    expect(unknownBtn2).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send response' }))

    await waitFor(() => expect(submitSpy).toHaveBeenCalledWith('demo-invite', 'clr-2', 'Yes'))
    await screen.findByText('Submitted, thank you. The installer will check it.')
  })

  it('shows the dev fallback request list with "I don\'t know" when invitation API rejects with not implemented', async () => {
    vi.spyOn(api, 'getInvitation').mockRejectedValue(new Error('mockApi.getInvitation not implemented yet'))

    renderHomeowner()

    await screen.findByText('Local preview fallback')
    expect(screen.getByRole('button', { name: /I don’t know|I don't know/i })).toBeTruthy()
  })

  const textInvitation = {
    siteName: 'Example property',
    askedBy: 'Alex Meyer',
    requests: [
      {
        id: 'clr-text',
        findingId: null,
        question: 'Is there a side gate?',
        control: { type: 'text' as const },
        respondent: 'homeowner' as const,
        state: 'open' as const,
      },
    ],
  }

  it('keeps the input and offers Retry when a submission is rejected, then succeeds on retry', async () => {
    vi.spyOn(api, 'getInvitation').mockResolvedValue(textInvitation)
    const submitSpy = vi
      .spyOn(api, 'submitInvitation')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce(undefined)

    renderHomeowner()
    const field = (await screen.findByLabelText('Your answer')) as HTMLTextAreaElement
    fireEvent.change(field, { target: { value: 'Yes, on the left' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send response' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Network down')
    expect(screen.queryByText('Submitted, thank you. The installer will check it.')).toBeNull()
    expect((screen.getByLabelText('Your answer') as HTMLTextAreaElement).value).toBe('Yes, on the left')

    fireEvent.click(screen.getByRole('button', { name: /Retry/ }))
    await screen.findByText('Submitted, thank you. The installer will check it.')
    expect(submitSpy).toHaveBeenCalledTimes(2)
  })

  it('treats "not implemented" as an error for a real invitation (no fake success)', async () => {
    vi.spyOn(api, 'getInvitation').mockResolvedValue(textInvitation)
    vi.spyOn(api, 'submitInvitation').mockRejectedValue(new Error('submitInvitation not implemented yet'))

    renderHomeowner()
    fireEvent.change(await screen.findByLabelText('Your answer'), { target: { value: 'Yes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send response' }))

    expect((await screen.findByRole('alert')).textContent).toContain('not implemented')
    expect(screen.queryByText('Submitted, thank you. The installer will check it.')).toBeNull()
  })

  it('labels the simulated success of the dev fallback', async () => {
    vi.spyOn(api, 'getInvitation').mockRejectedValue(new Error('mockApi.getInvitation not implemented yet'))
    vi.spyOn(api, 'submitInvitation').mockRejectedValue(new Error('submitInvitation not implemented yet'))

    renderHomeowner()
    await screen.findByText('Local preview fallback')
    fireEvent.click(screen.getByRole('button', { name: /I don’t know|I don't know/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Send and continue' }))
    fireEvent.click(await screen.findByRole('button', { name: /I don’t know|I don't know/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Send response' }))

    await screen.findByText('Submitted, thank you. The installer will check it.')
    expect(screen.getByText(/Preview only: nothing was sent/)).toBeTruthy()
  })

  it('tells the demo user, in mock mode, to open the link in a normal window', async () => {
    vi.spyOn(api, 'getInvitation').mockResolvedValue(textInvitation)
    renderHomeowner()
    await screen.findByLabelText('Your answer')
    expect(screen.getByText('Demo replay · open this link in a normal window of the same browser')).toBeTruthy()
  })
})
