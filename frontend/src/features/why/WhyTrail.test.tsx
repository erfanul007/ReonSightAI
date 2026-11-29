import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { SiteSnapshot } from '@/api/types'
import { seedSnapshot } from '@/test/seedSnapshot'
import { EvidenceViewer, WhyTrail } from '.'

afterEach(cleanup)

const METER_REPLACEMENT = '9e18fc3f-02f8-4064-bc94-9179ee9393de'
const ROOF_PITCH = 'faf31360-166e-49e0-b2e1-0448c2138fc5'
const steps = (c: HTMLElement) => [...c.querySelectorAll('[data-step]')].map((s) => s.getAttribute('data-step'))

describe('WhyTrail', () => {
  it('lists seen, said, the conflict, who decided and the Skeptic for the meter cabinet', () => {
    const answer = seedSnapshot.answers[METER_REPLACEMENT]
    // The seed has no review yet; a professional's correction gives the "decided" step a who.
    const snapshot: SiteSnapshot = {
      ...seedSnapshot,
      answers: {
        ...seedSnapshot.answers,
        [METER_REPLACEMENT]: {
          ...answer,
          review: 'corrected',
          history: [
            { revision: 1, value: answer.value, by: 'copilot', at: '2026-11-28T15:00:00Z' },
            { revision: 2, value: answer.value, by: 'professional', at: '2026-11-28T15:10:00Z' },
          ],
        },
      },
    }
    const onOpen = vi.fn()
    const { container } = render(<WhyTrail snapshot={snapshot} itemId={METER_REPLACEMENT} onOpenEvidence={onOpen} />)

    expect(steps(container)).toEqual(['seen', 'said', 'conflict', 'decided', 'skeptic'])
    expect(screen.getByText('Conflict')).toBeTruthy() // status chip
    expect(screen.getByText(/55%/)).toBeTruthy() // D16: number in the trail
    expect(screen.getByText('Screw-in fuses, no RCD')).toBeTruthy()
    expect(screen.getByText(`“${answer.evidence[2].quote}”`)).toBeTruthy()
    expect(screen.getByText('Corrected by a professional')).toBeTruthy()
    expect(screen.getByText(/a professional set/)).toBeTruthy()
    expect(screen.getByText('Renewed recently')).toBeTruthy()
    expect(screen.getByText('Meter cabinet: photo and statement disagree')).toBeTruthy()
    expect(screen.queryByText('No sources')).toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: /^Said at/ })[0])
    expect(onOpen).toHaveBeenCalledWith(answer.evidence[2])
  })

  it('says "No sources" when the item has no evidence, and invents no seen or said step', () => {
    const { container } = render(<WhyTrail snapshot={seedSnapshot} itemId={ROOF_PITCH} onOpenEvidence={() => {}} />)
    expect(screen.getByText('No sources')).toBeTruthy()
    expect(steps(container)).toEqual(['decided'])
    expect(screen.getByText('Left open for a person')).toBeTruthy()
  })

  it('lets a professional accept, correct, or reject an answer when onReview is provided', async () => {
    const onReview = vi.fn().mockResolvedValue(undefined)
    render(<WhyTrail snapshot={seedSnapshot} itemId={METER_REPLACEMENT} onOpenEvidence={() => {}} onReview={onReview} />)
    fireEvent.click(screen.getByRole('button', { name: 'Accept answer' }))
    await waitFor(() => expect(onReview).toHaveBeenCalledWith({ action: 'accept' }))

    fireEvent.click(screen.getByRole('button', { name: 'Correct' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save correction' }))
    await waitFor(() => expect(onReview).toHaveBeenCalledWith(expect.objectContaining({ action: 'correct' })))

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reject answer' }))
    await waitFor(() => expect(onReview).toHaveBeenCalledWith({ action: 'reject' }))
  })
})

describe('EvidenceViewer', () => {
  it('highlights the cited transcript segment and closes on Escape', () => {
    const onClose = vi.fn()
    const { container } = render(<EvidenceViewer snapshot={seedSnapshot} evidenceId="transcript-1" segmentIndex={120} onClose={onClose} />)
    expect(container.querySelector('[data-cited]')?.textContent).toContain(seedSnapshot.evidence[5].segments![120].text)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('seeks a video to the cited moment', () => {
    const snap = { ...seedSnapshot, evidence: [{ ...seedSnapshot.evidence[4], url: '/clip.mp4' }] }
    const { container } = render(<EvidenceViewer snapshot={snap} evidenceId="video-01" tSeconds={42} onClose={() => {}} />)
    expect(container.querySelector('video')?.getAttribute('src')).toBe('/clip.mp4#t=42')
  })
})
