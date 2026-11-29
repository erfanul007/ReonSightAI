import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoSnapshot } from '@/api/mock/fixture'
import { buildHouseModel, ComponentList, HouseWithCallouts, IsoHouse } from '.'

afterEach(cleanup)

// jsdom has no ResizeObserver; HouseWithCallouts measures its leaders with one.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver

const model = buildHouseModel(demoSnapshot.entities, demoSnapshot.findings)

describe('IsoHouse', () => {
  it('renders every drawn marker as a named button and selects on click', () => {
    const onSelect = vi.fn()
    render(<IsoHouse model={model} size="hero" onSelect={onSelect} selectedId="ent-meter" />)
    const meter = screen.getByRole('button', { name: '3 · Meter cabinet, conflict' })
    expect(meter.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: '2 · Lower corrugated roof, blocks planning' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^1 · Main tiled roof/ }))
    expect(onSelect).toHaveBeenCalledWith('ent-roof')
    // the unplaced tray is a button too, "+2" names what it hides
    expect(screen.getByRole('button', { name: /^10 · Proposed wall penetration/ })).toBeTruthy()
    expect(screen.getByRole('note', { name: /2 more in the basement/ })).toBeTruthy()
    expect(screen.getByText('Schematic · not to scale')).toBeTruthy()
  })

  it('draws the empty state and no markers without entities', () => {
    render(<IsoHouse model={buildHouseModel([])} size="hero" />)
    expect(screen.getByText('The house appears here as the agents find things')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('mini has no interactive markers', () => {
    render(<IsoHouse model={model} size="mini" />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(screen.getByRole('img', { name: /Schematic house, 10 components/ })).toBeTruthy()
  })
})

describe('ComponentList', () => {
  it('lists everything the house shows, including "+n" and unplaced items', () => {
    const onSelect = vi.fn()
    render(<ComponentList model={model} onSelect={onSelect} />)
    const rows = screen.getAllByRole('button')
    expect(rows).toHaveLength(10)
    fireEvent.click(screen.getByRole('button', { name: /^6 · Proposed battery location/ }))
    expect(onSelect).toHaveBeenCalledWith('ent-battery')
  })
})

describe('HouseWithCallouts', () => {
  it('renders a card per described marker, up to maxCallouts', () => {
    const onSelect = vi.fn()
    render(<HouseWithCallouts model={model} maxCallouts={4} onSelect={onSelect} describe={(m) => (m.tone === 'leaf' && m.n > 1 ? null : { title: m.label })} />)
    const cards = document.querySelectorAll('[data-callout-id]')
    expect([...cards].map((c) => c.getAttribute('data-callout-id')).sort()).toEqual(['ent-hp-location', 'ent-lower-roof', 'ent-meter', 'ent-roof'])
    fireEvent.click(cards[0])
    expect(onSelect).toHaveBeenCalled()
  })
})
