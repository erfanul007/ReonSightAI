import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LongWait } from './LongWait'

const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString()

describe('LongWait', () => {
  it('stays hidden for a short (replayed) run', () => {
    render(<LongWait startedAt={ago(20)} />)
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('after a minute says how long it has run and that leaving is safe', () => {
    render(<LongWait startedAt={ago(185)} />)
    expect(screen.getByRole('status').textContent).toMatch(/Running for 3 min.*close this tab/)
  })
})
