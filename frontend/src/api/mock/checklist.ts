import checklistJson from '../../../public/dataset/checklist.example.en.json'
import type { AnswerValue, Applicability, Checklist, SiteSnapshot } from '../types'

export const checklist = checklistJson as unknown as Checklist
export const segments = checklist.blocks.flatMap((block) => block.segments)
export const items = segments.flatMap((segment) => segment.items)
type Item = (typeof items)[number]
type Answerable = Extract<Item, { type: 'Radio' | 'Checkbox' | 'Image' | 'Freetext' }>

export const answerableItems = items.filter(
  (item): item is Answerable => ['Radio', 'Checkbox', 'Image', 'Freetext'].includes(item.type),
)

export function part(itemId: string, label: string): string {
  const item = items.find((entry) => entry.id === itemId)
  if (item && 'parts' in item) {
    const match = item.parts.find((entry) => ('text' in entry ? entry.text : entry.title) === label)
    if (match) return match.id
  }
  throw new Error(`Unknown checklist part: ${itemId} / ${label}`)
}

export function itemId(segmentName: string, title: string): string {
  const item = segments.find((segment) => segment.name === segmentName)?.items.find((entry) => entry.title === title)
  if (!item) throw new Error(`Unknown checklist item: ${segmentName} / ${title}`)
  return item.id
}

function selectedParts(value: AnswerValue | null | undefined): string[] {
  switch (value?.type) {
    case 'radio': return value.partId ? [value.partId] : []
    case 'checkbox': return value.partIds
    case 'image': return Object.keys(value.slots).filter((id) => value.slots[id].length > 0)
    default: return []
  }
}

function required(item: Answerable) {
  return 'required' in item ? item.required : item.parts.some((entry) => entry.required)
}

export function recompute(snapshot: SiteSnapshot) {
  let answered = 0
  let applicable = 0
  const missingRequired: string[] = []
  const applicability = new Map<string, Applicability>()
  for (const block of snapshot.checklist.blocks) {
    for (const segment of block.segments) {
      for (const item of segment.items) {
        if (!answerableItems.some((entry) => entry.id === item.id)) continue
        const answer = snapshot.answers[item.id]
        let visibility: Applicability = 'shown'
        for (const action of [block.conditionalAction, segment.conditionalAction, item.conditionalAction]) {
          if (!action || visibility === 'hidden') continue
          const condition = action.condition
          const controlling = snapshot.answers[condition.itemId]
          const controllerVisibility = applicability.get(condition.itemId)
          const value = controlling?.value
          if (
            controlling?.status !== 'filled' || !value || (value.type === 'radio' && value.partId === null) ||
            controllerVisibility === undefined || controllerVisibility === 'pending'
          ) {
            visibility = 'pending'
            break
          }
          const filled = controllerVisibility !== 'hidden' && selectedParts(value).includes(condition.partId)
          const satisfied = filled === condition.filled
          if (action.action === 'show' ? !satisfied : satisfied) visibility = 'hidden'
        }
        applicability.set(item.id, visibility)
        if (answer) answer.applicability = visibility
        if (visibility !== 'shown') continue
        applicable++
        if (answer?.status === 'filled') answered++
        if ((!answer || answer.status === 'missing' || answer.status === 'conflict') && required(item as Answerable)) {
          missingRequired.push(item.id)
        }
      }
    }
  }
  const open = snapshot.findings.filter((finding) => finding.state === 'open')
  // D24/D26: accepted = confirmed and still unresolved, so it keeps blocking; only dismissed/resolved unblock.
  const blockers = snapshot.findings
    .filter((finding) => finding.blocksReadiness && (finding.state === 'open' || finding.state === 'accepted'))
    .map((finding) => finding.id)
  snapshot.readiness = { ready: blockers.length === 0 && missingRequired.length === 0, blockers, missingRequired, answered, applicable }
  Object.assign(snapshot.site, { answered, applicable, openActions: open.length })
}

export function validValue(item: Answerable, value: AnswerValue, snapshot: SiteSnapshot) {
  const validParts = (ids: string[]) => 'parts' in item && ids.every((id) => item.parts.some((entry) => entry.id === id))
  switch (value.type) {
    case 'radio': return item.type === 'Radio' && !!value.partId && validParts([value.partId])
    case 'checkbox': return item.type === 'Checkbox' && validParts(value.partIds)
    case 'text': return item.type === 'Freetext' && value.text.trim().length > 0
    case 'image': return item.type === 'Image' && Object.entries(value.slots).every(([id, ids]) => {
      const slot = item.parts.find((entry) => entry.id === id)
      return slot && ids.length <= slot.maxAttachments && ids.every((evidenceId) => snapshot.evidence.some((e) => e.id === evidenceId))
    })
  }
}
