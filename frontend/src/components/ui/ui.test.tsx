import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { X } from 'lucide-react'
import { Field, IconButton, Select, StatusChip, citeLabel, type ChipStatus } from '.'

describe('StatusChip', () => {
  const cases: [ChipStatus, string][] = [
    ['filled', 'Filled'],
    ['missing', 'Missing'],
    ['conflict', 'Conflict'],
    ['needs_human', 'Needs review'],
    ['pending', 'Pending'],
  ]
  it.each(cases)('%s renders an icon and its text', (status, label) => {
    const { container } = render(<StatusChip status={status} />)
    expect(screen.getByText(label)).toBeTruthy()
    expect(container.querySelector('svg')).not.toBeNull()
  })
})

describe('citeLabel', () => {
  it('names the source in business terms', () => {
    expect(citeLabel({ evidenceId: 'photo-23', sourceKind: 'seen' })).toBe('Seen in photo-23')
    expect(citeLabel({ evidenceId: 'transcript-2', sourceKind: 'said', segmentIndex: 4, tSeconds: 653 })).toBe('Said at 10:53')
  })
})

describe('form primitives', () => {
  it('Field names its control and Select keeps native options', () => {
    render(
      <Field label="For">
        <Select defaultValue="b">
          <option value="a">Lindenweg 7</option>
          <option value="b">Birkenallee 3</option>
        </Select>
      </Field>,
    )
    expect((screen.getByRole('combobox', { name: 'For' }) as HTMLSelectElement).value).toBe('b')
  })
  it('IconButton is named by its label', () => {
    render(<IconButton label="Close" icon={X} />)
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
  })
})
