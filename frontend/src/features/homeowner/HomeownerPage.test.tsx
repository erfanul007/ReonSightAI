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
})
