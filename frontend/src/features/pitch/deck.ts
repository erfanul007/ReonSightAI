// Deck position: a slide index plus how many of that slide's reveal steps are showing.
export type Pos = { i: number; step: number }

/** One press forward or back. `steps[i]` is the number of reveals on slide i. Going back lands on a fully revealed slide. */
export function advance({ i, step }: Pos, dir: 1 | -1, steps: number[]): Pos {
  if (dir === 1) {
    if (step < steps[i]) return { i, step: step + 1 }
    return i < steps.length - 1 ? { i: i + 1, step: 0 } : { i, step }
  }
  if (step > 0) return { i, step: step - 1 }
  return i > 0 ? { i: i - 1, step: steps[i - 1] } : { i, step }
}

/** Hours an installer gets back per month. Every input is the presenter's own assumption, never a measured figure. */
export function hoursSavedPerMonth(a: { visits: number; checklistMin: number; reviewMin: number; secondVisitPct: number; secondVisitHours: number; avoidedShare: number }) {
  const paperwork = (a.visits * Math.max(0, a.checklistMin - a.reviewMin)) / 60
  const trips = a.visits * (a.secondVisitPct / 100) * a.avoidedShare * a.secondVisitHours
  return { paperwork, trips, total: paperwork + trips }
}
