import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { seedSnapshot as demoSnapshot } from '@/test/seedSnapshot'
import { Inspector } from './Inspector'

afterEach(() => cleanup())

function renderInspector(initialUrl: string) {
  return render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Inspector snapshot={demoSnapshot} />
    </MemoryRouter>,
  )
}

describe('Inspector', () => {
  it('renders the empty state when nothing is selected', () => {
    renderInspector('/sites/site-demo')
    expect(screen.getByText('Select a component, item or finding')).toBeTruthy()
  })

  it('renders a transcript citation with speaker, inferred role, timestamp, and neighbouring segments', () => {
    const transcript = demoSnapshot.evidence.find((e) => e.id === 'transcript-1')!
    const seg120 = transcript.segments![120]
    const seg119 = transcript.segments![119]
    const seg121 = transcript.segments![121]

    renderInspector('/sites/site-demo?sel=evidence:transcript-1:s120')

    expect(screen.getByText(transcript.label)).toBeTruthy()
    expect(screen.getByText('Speaker roles are inferred')).toBeTruthy()
    expect(screen.getByText(seg120.text)).toBeTruthy()
    expect(screen.getByText(seg119.text)).toBeTruthy()
    expect(screen.getByText(seg121.text)).toBeTruthy()

    const citedEl = document.querySelector('[data-cited="true"]')
    expect(citedEl).toBeTruthy()
    expect(citedEl?.textContent).toContain(seg120.speaker)
    expect(citedEl?.textContent).toContain('inferred')
    expect(citedEl?.textContent).toContain('9:52')
  })

  it('labels a keyframe as a still, with its real time, for a video without a stream URL', () => {
    renderInspector('/sites/site-demo?sel=evidence:video-01:t42')

    expect(screen.getByText('Walkthrough: basement and meter cabinet')).toBeTruthy()
    expect(screen.getByText('Still from walkthrough at 0:42')).toBeTruthy()
    expect(screen.queryByText(/Seen in video/)).toBeNull()
    expect(document.querySelector('video')).toBeNull()
  })

  it('shows the nearest still and the citation separately when no keyframe matches the cited second', () => {
    renderInspector('/sites/site-demo?sel=evidence:video-01:t35')

    expect(screen.getByText('Still at 0:42 · cited at 0:35')).toBeTruthy()
    expect(document.querySelector('video')).toBeNull()
  })

  it('renders an entity with confidence percentage, competing values side by side, and checklist titles', () => {
    renderInspector('/sites/site-demo?sel=entity:ent-meter')

    expect(screen.getByText('Meter cabinet')).toBeTruthy()
    expect(screen.getByText('Existing')).toBeTruthy()
    expect(screen.getByText(/60%/)).toBeTruthy()
    expect(screen.getAllByText('Old screw-in fuses').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Renewed recently')).toBeTruthy()
    expect(screen.getByText('Meter cabinet: photo and statement disagree')).toBeTruthy()
  })
})
