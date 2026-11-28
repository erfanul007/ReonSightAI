import { cleanup, renderHook } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it } from 'vitest'
import { useWorkspaceState } from './selection'

afterEach(cleanup)

it.each([
  ['?view=wat&mode=globe&area=unknown&filter=filled', 'property', '3d', 'overview', 'all'],
  ['?view=review&mode=list&area=electrical&filter=conflict', 'review', 'list', 'electrical', 'conflict'],
])('reads validated workspace state from %s', (url, view, mode, area, filter) => {
  const { result } = renderHook(useWorkspaceState, {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>,
  })
  expect(result.current).toMatchObject({ view, mode, area, filter })
})
