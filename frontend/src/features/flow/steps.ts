import type { SiteSnapshot } from '@/api/types'

export const STEPS = [
  { id: 'collect', title: 'Collect', hint: 'Add what you saw on site' },
  { id: 'analyse', title: 'Analyse', hint: 'The copilot reads the evidence' },
  { id: 'review', title: 'Review', hint: 'Decide on what was found' },
  { id: 'checklist', title: 'Checklist', hint: 'Fix what still needs you' },
  { id: 'handover', title: 'Handover', hint: 'Export for planning' },
] as const

export type StepId = (typeof STEPS)[number]['id']

export const isStepId = (value: string | undefined): value is StepId => STEPS.some((s) => s.id === value)

export const stepPath = (siteId: string, step: StepId) => `/sites/${encodeURIComponent(siteId)}/${step}`

export const stepIndex = (step: StepId) => STEPS.findIndex((s) => s.id === step)

export const nextStep = (step: StepId): StepId | null => STEPS[stepIndex(step) + 1]?.id ?? null
export const previousStep = (step: StepId): StepId | null => STEPS[stepIndex(step) - 1]?.id ?? null

export const openFindings = (snapshot: SiteSnapshot) => snapshot.findings.filter((f) => f.state === 'open')

/** Where `/sites/:siteId` lands: the first step that still needs the user. */
export function defaultStep(snapshot: SiteSnapshot): StepId {
  if (snapshot.run.status === 'running') return 'analyse'
  if (snapshot.evidence.length === 0) return 'collect'
  if (snapshot.run.status === 'idle') return 'collect'
  if (openFindings(snapshot).length > 0) return 'review'
  return 'checklist'
}

/** A step counts as done when the user could reasonably move past it. Drives the stepper ticks. */
export function stepDone(snapshot: SiteSnapshot, step: StepId): boolean {
  switch (step) {
    case 'collect':
      return snapshot.evidence.length > 0
    case 'analyse':
      return snapshot.run.status === 'completed' || snapshot.run.status === 'partial'
    case 'review':
      return stepDone(snapshot, 'analyse') && openFindings(snapshot).length === 0
    case 'checklist':
      return stepDone(snapshot, 'analyse') && snapshot.readiness.missingRequired.length === 0
    case 'handover':
      return snapshot.readiness.ready
  }
}
