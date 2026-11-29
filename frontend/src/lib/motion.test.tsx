import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ThreadMessage } from '@/features/assistant'
import { ThreadPanel } from '@/features/assistant/ThreadPanel'
import { buildHouseModel, IsoHouse } from '@/features/house'
import { entities, findings } from '@/test/seedSnapshot'
import { Enter, LiveScope, messageIn, Tick, useChangedIds, useLive } from './motion'

afterEach(cleanup)

type Reduce = 'always' | 'never'
const msg = (live: boolean): ThreadMessage => ({ id: `m-${live}`, from: 'assistant', text: live ? 'live one' : 'restored one', at: '2026-11-29T10:00:00Z', live })
const thread = (reduce: Reduce, messages: ThreadMessage[]) =>
  render(<MotionConfig reducedMotion={reduce}><ThreadPanel messages={messages} /></MotionConfig>)
const item = (text: string) => screen.getByText(text).closest('li') as HTMLElement
// End state = fully visible and untransformed; motion writes the initial pose inline at mount.
const atEnd = (el: HTMLElement) => el.style.opacity !== '0' && (el.style.transform === '' || el.style.transform === 'none')

describe('M3 motion: reduced motion shows end states at once', () => {
  it('a live message animates in normally (control)', () => {
    thread('never', [msg(true)])
    expect(item('live one').style.opacity).toBe('0')
    expect(atEnd(item('live one'))).toBe(false)
  })

  it('a live message is fully visible with no transform when reduced', () => {
    thread('always', [msg(true)])
    expect(atEnd(item('live one'))).toBe(true)
  })

  it('house markers pop on completion, but not under reduced motion; no ring is drawn when reduced', () => {
    const model = buildHouseModel(entities, { findings })
    const id = model.zones[0].shown[0].id
    const house = (reduce: Reduce) => render(
      <MotionConfig reducedMotion={reduce}><IsoHouse model={model} reveal={1} ringIds={new Set([id])} ringKey={1} /></MotionConfig>)
    const markerVisual = (c: HTMLElement) => c.querySelector('[role="button"] > g') as SVGGElement

    const normal = house('never')
    expect(markerVisual(normal.container).style.transform).toMatch(/scale/)
    expect(normal.container.querySelectorAll('circle.stroke-sky[fill="none"]').length).toBe(1)
    cleanup()

    const reduced = house('always')
    expect(markerVisual(reduced.container).style.transform).not.toMatch(/scale\(0/)
    expect(reduced.container.querySelectorAll('circle.stroke-sky[fill="none"]').length).toBe(0)
  })
})

describe('M3 motion: no replay on reload', () => {
  it('restored messages (live: false) render in their end state; only live ones start hidden', () => {
    thread('never', [msg(false), msg(true)])
    expect(atEnd(item('restored one'))).toBe(true)
    expect(atEnd(item('live one'))).toBe(false)
  })

  it('inside a LiveScope, what mounts with the first data render is restored and what mounts later is live', () => {
    function Probe({ name }: { name: string }) {
      return <span data-testid={name}>{String(useLive())}</span>
    }
    function Page() {
      const [later, setLater] = useState(false)
      return (
        <LiveScope>
          <Probe name="first" />
          <Enter preset={messageIn} data-testid="first-enter">restored card</Enter>
          {later && <Probe name="later" />}
          {later && <Enter preset={messageIn} data-testid="later-enter">new card</Enter>}
          <button type="button" onClick={() => setLater(true)}>event</button>
        </LiveScope>
      )
    }
    render(<MotionConfig reducedMotion="never"><Page /></MotionConfig>)
    expect(screen.getByTestId('first').textContent).toBe('false')
    expect(atEnd(screen.getByTestId('first-enter'))).toBe(true)
    fireEvent.click(screen.getByText('event'))
    expect(screen.getByTestId('later').textContent).toBe('true')
    expect(screen.getByTestId('later-enter').style.opacity).toBe('0')
  })

  it('a snapshot diff reports nothing on first render, then only the changed ids', () => {
    let seen: ReadonlySet<string> = new Set()
    function Diff({ sigs }: { sigs: Record<string, string> }) {
      seen = useChangedIds(sigs).ids
      return null
    }
    const { rerender } = render(<Diff sigs={{ a: '1', b: '1' }} />)
    expect([...seen]).toEqual([])
    rerender(<Diff sigs={{ a: '1', b: '2', c: '1' }} />)
    expect([...seen].sort()).toEqual(['b', 'c'])
  })

  it('a counter mounts at its value instead of counting up', () => {
    render(<MotionConfig reducedMotion="never"><p data-testid="n"><Tick value={31} /></p></MotionConfig>)
    expect(screen.getByTestId('n').textContent).toBe('31')
  })

  it('a counter jumps to the new value under reduced motion', async () => {
    const { rerender } = render(<MotionConfig reducedMotion="always"><p data-testid="n"><Tick value={3} /></p></MotionConfig>)
    await act(async () => rerender(<MotionConfig reducedMotion="always"><p data-testid="n"><Tick value={48} /></p></MotionConfig>))
    expect(screen.getByTestId('n').textContent).toBe('48')
  })
})
