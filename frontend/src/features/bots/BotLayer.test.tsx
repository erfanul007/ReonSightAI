import { act, cleanup, render, screen } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { afterEach, expect, it } from 'vitest'
import { BotLayer, bots } from './BotLayer'

afterEach(() => {
  act(() => bots.home())
  cleanup()
})

const mount = (reducedMotion: 'always' | 'never') =>
  render(<MotionConfig reducedMotion={reducedMotion}><i data-bot-home /><BotLayer /></MotionConfig>)

it('mounts one bot per named job and none before a job', () => {
  mount('never')
  expect(screen.queryAllByTestId('bot')).toHaveLength(0)
  act(() => bots.work([{ name: 'Lens', sel: 'body', at: 'top', say: 'Looking: 1 of 2 read' }, { name: 'Tick', sel: 'body', at: 'top', say: '3 answered' }]))
  expect(screen.getAllByTestId('bot')).toHaveLength(2)
  expect(screen.getByText('Looking: 1 of 2 read').textContent).toBe('LensLooking: 1 of 2 read')
})

it('renders nothing under reduced motion and never takes a click', () => {
  const { container, unmount } = mount('always')
  act(() => bots.work([{ name: 'Rig', sel: 'body', at: 'top', say: 'x' }]))
  expect(screen.queryAllByTestId('bot')).toHaveLength(0)
  unmount()
  mount('never')
  expect(container.ownerDocument.querySelector('.pointer-events-none[aria-hidden]')).not.toBeNull()
})
