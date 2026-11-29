import { expect, test } from 'vitest'
import { advance, hoursSavedPerMonth } from './deck'

test('advance reveals steps before changing slide, and stops at both ends', () => {
  const steps = [1, 0, 2]
  expect(advance({ i: 0, step: 0 }, 1, steps)).toEqual({ i: 0, step: 1 })
  expect(advance({ i: 0, step: 1 }, 1, steps)).toEqual({ i: 1, step: 0 })
  expect(advance({ i: 2, step: 2 }, 1, steps)).toEqual({ i: 2, step: 2 })
  expect(advance({ i: 2, step: 0 }, -1, steps)).toEqual({ i: 1, step: 0 })
  expect(advance({ i: 1, step: 0 }, -1, steps)).toEqual({ i: 0, step: 1 }) // back lands fully revealed
  expect(advance({ i: 0, step: 0 }, -1, steps)).toEqual({ i: 0, step: 0 })
})

test('hours saved: paperwork minutes plus avoided second trips', () => {
  const r = hoursSavedPerMonth({ visits: 40, checklistMin: 45, reviewMin: 10, secondVisitPct: 15, secondVisitHours: 3, avoidedShare: 0.5 })
  expect(r.paperwork).toBeCloseTo(23.33, 2)
  expect(r.trips).toBeCloseTo(9, 5)
  expect(r.total).toBeCloseTo(32.33, 2)
  // a review slower than today's typing never counts as negative saving
  expect(hoursSavedPerMonth({ visits: 10, checklistMin: 5, reviewMin: 10, secondVisitPct: 0, secondVisitHours: 3, avoidedShare: 0.5 }).total).toBe(0)
})
