import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { Evidence, SiteSnapshot } from '@/api/types'
import { demoSnapshot } from '@/api/mock/fixture'
import { EvidenceDrawer } from './EvidenceDrawer'
import { speakerLine } from './evidenceView'
import { useEvidenceDrawer } from './useEvidenceDrawer'

afterEach(() => cleanup())

const clone = () => structuredClone(demoSnapshot) as SiteSnapshot

function renderDrawer(snapshot: SiteSnapshot, url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <EvidenceDrawer snapshot={snapshot} />
    </MemoryRouter>,
  )
}

describe('EvidenceDrawer', () => {
  it('shows nothing until evidence is selected', () => {
    renderDrawer(clone(), '/sites/site-demo/review')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens a transcript citation with speaker and time, the cited line highlighted and two neighbours each side', () => {
    const snapshot = clone()
    const segments = snapshot.evidence.find((e) => e.id === 'transcript-1')!.segments!
    renderDrawer(snapshot, '/sites/site-demo/review?sel=evidence:transcript-1:s110')

    const dialog = screen.getByRole('dialog')
    const cited = dialog.querySelector('[aria-current="true"]')!
    expect(cited.textContent).toContain(segments[110].text)
    expect(cited.textContent).toContain(speakerLine(segments[110]))
    expect(cited.textContent).toMatch(/\d+:\d{2}/)
    for (const offset of [-2, -1, 1, 2]) expect(within(dialog).getByText(segments[110 + offset].text)).toBeTruthy()
    expect(within(dialog).queryByText(segments[107].text)).toBeNull()
    expect(within(dialog).queryByText(segments[113].text)).toBeNull()
  })

  it('names the role only when it is known', () => {
    expect(speakerLine({ index: 1, timeSeconds: 65, speaker: 'Speaker 2', role: 'homeowner', text: '' })).toBe(
      'Speaker 2 · homeowner, inferred · 1:05',
    )
    expect(speakerLine({ index: 1, timeSeconds: 65, speaker: 'Speaker 2', role: 'unknown', text: '' })).toBe('Speaker 2 · 1:05')
  })

  it('returns focus to what opened it when Escape closes the drawer', () => {
    function Harness() {
      const drawer = useEvidenceDrawer()
      return (
        <>
          <button onClick={() => drawer.open({ id: 'transcript-1', seg: 110 })}>Open source</button>
          <EvidenceDrawer snapshot={clone()} />
        </>
      )
    }
    render(
      <MemoryRouter initialEntries={['/sites/site-demo/review']}>
        <Harness />
      </MemoryRouter>,
    )
    const trigger = screen.getByRole('button', { name: 'Open source' })
    trigger.focus()
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog')
    expect(dialog.contains(document.activeElement)).toBe(true)

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('shows the nearest still with its real time next to the cited time when there is no clip', () => {
    const snapshot = clone()
    const video = snapshot.evidence.find((e) => e.id === 'video-01') as Evidence
    video.keyframes = [{ tSeconds: 12, url: '/a.jpg', evidenceId: 'photo-a' }, { tSeconds: 42, url: '/b.jpg', evidenceId: 'photo-b' }]
    delete video.url
    renderDrawer(snapshot, '/sites/site-demo/review?sel=evidence:video-01:t35')
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Still at 0:42 · cited at 0:35/)).toBeTruthy()
    expect(dialog.querySelector('video')).toBeNull()
  })

  it('plays the clip when a stream exists', () => {
    const snapshot = clone()
    snapshot.evidence.find((e) => e.id === 'video-01')!.url = '/clip.mp4'
    renderDrawer(snapshot, '/sites/site-demo/review?sel=evidence:video-01:t35')
    expect(screen.getByRole('dialog').querySelector('video')?.getAttribute('src')).toBe('/clip.mp4')
    expect(screen.getByText('Plays from 0:35')).toBeTruthy()
  })

  it('marks homeowner contributions and shows note text', () => {
    const snapshot = clone()
    snapshot.evidence.push({
      id: 'note-h', kind: 'note', label: 'Message from the homeowner', area: null, processing: 'processed',
      contributor: 'homeowner', addedAt: '2026-11-28T10:00:00Z', text: 'The fuse box is in the cellar.',
    })
    renderDrawer(snapshot, '/sites/site-demo/review?sel=evidence:note-h')
    expect(screen.getByText(/From homeowner/)).toBeTruthy()
    expect(screen.getByText('The fuse box is in the cellar.')).toBeTruthy()
  })

  it('falls back to the nearest still, with its real time, when the clip fails to play', () => {
    const snapshot = clone()
    const video = snapshot.evidence.find((e) => e.id === 'video-01') as Evidence
    video.url = '/clip.mp4'
    video.keyframes = [{ tSeconds: 12, url: '/a.jpg', evidenceId: 'photo-a' }, { tSeconds: 42, url: '/b.jpg', evidenceId: 'photo-b' }]
    renderDrawer(snapshot, '/sites/site-demo/review?sel=evidence:video-01:t35')
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Plays from 0:35')).toBeTruthy()
    fireEvent.error(dialog.querySelector('video')!)
    expect(dialog.querySelector('video')).toBeNull()
    expect(within(dialog).queryByText(/Plays from/)).toBeNull()
    expect(within(dialog).getByText('Still at 0:42 · cited at 0:35')).toBeTruthy()
    expect(within(dialog).getByText('The clip could not be played.')).toBeTruthy()
    expect(dialog.querySelector('img')?.getAttribute('src')).toBe('/b.jpg')
  })

  it('says so when the clip fails and there is no still either', () => {
    const snapshot = clone()
    const video = snapshot.evidence.find((e) => e.id === 'video-01') as Evidence
    video.url = '/clip.mp4'
    video.keyframes = []
    renderDrawer(snapshot, '/sites/site-demo/review?sel=evidence:video-01:t35')
    fireEvent.error(screen.getByRole('dialog').querySelector('video')!)
    expect(screen.getByText(/The clip could not be played\. No still is available/)).toBeTruthy()
  })
})
