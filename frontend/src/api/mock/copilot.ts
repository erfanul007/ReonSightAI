// Mock copilot and follow-ups: answers come only from the snapshot, so the demo never invents evidence.
import type { CopilotReply, EvidenceRef, Followup, SiteSnapshot } from '../types'

export function mockCopilot(site: SiteSnapshot, question: string): CopilotReply {
  const q = question.toLowerCase()
  const open = site.findings.filter((f) => f.state === 'open')
  const blockers = open.filter((f) => f.blocksReadiness)
  const firstRef = (refs: EvidenceRef[]) => refs.slice(0, 2)

  if (/block|plan|ready|open|missing|what.*left|status/.test(q)) {
    if (blockers.length === 0) {
      const missing = site.readiness.missingRequired.length
      const answer = missing
        ? `No finding blocks planning, but ${missing} required ${missing === 1 ? 'answer is' : 'answers are'} still open. The report lists each one and who acts on it.`
        : 'Nothing blocks planning, and every required answer is in. A person still approves the handover.'
      return { answer, citations: [], unknowns: [], actions: [] }
    }
    return {
      answer: `${blockers.length === 1 ? 'One thing blocks' : `${blockers.length} things block`} planning: ${blockers.map((f) => f.title.toLowerCase()).join('; ')}.`,
      citations: blockers.flatMap((f) => firstRef(f.evidence)),
      unknowns: blockers.filter((f) => f.certainty === 'suspected').map((f) => `Whether "${f.title.toLowerCase()}" is real; it is suspected, not established.`),
      actions: [
        ...blockers.slice(0, 1).flatMap((f) => f.entityIds.slice(0, 1).map((entityId) => ({ type: 'highlight_entity' as const, entityId }))),
        ...blockers.slice(0, 1).flatMap((f) => f.evidence.slice(0, 1).map((evidence) => ({ type: 'open_evidence' as const, evidence }))),
      ],
    }
  }

  // Look for an entity the question names.
  const entity = site.entities.find((e) => e.label.toLowerCase().split(/\s+/).some((w) => w.length > 3 && q.includes(w)))
  if (entity) {
    const facts = entity.assertions
    const known = facts.filter((a) => !/unknown|unverified|not readable/i.test(a.value))
    const unknown = facts.filter((a) => /unknown|unverified|not readable/i.test(a.value))
    return {
      answer: known.length
        ? `${entity.label}: ${known.map((a) => `${a.label.toLowerCase()} ${a.value.toLowerCase()}`).join('; ')}.`
        : `I can't find a confirmed value for the ${entity.label.toLowerCase()} in this visit.`,
      citations: facts.flatMap((a) => firstRef(a.evidence)),
      unknowns: unknown.map((a) => `${a.label}: ${a.value}.`),
      actions: [{ type: 'highlight_entity', entityId: entity.id }, ...entity.itemIds.slice(0, 1).map((itemId) => ({ type: 'focus_item' as const, itemId }))],
    }
  }

  return {
    answer: "I can't find evidence for that in this visit.",
    citations: [],
    unknowns: [`Nothing in the photos, clips or transcript answers "${question.trim()}".`],
    actions: [{ type: 'propose_clarification', question: question.trim(), respondent: 'homeowner' }],
  }
}

const followups = new Map<string, Followup[]>()

export function mockDraft(site: SiteSnapshot, ids: string[] = []): Followup {
  const requests = site.clarifications.filter(
    (c) => c.respondent === 'homeowner' && c.state === 'open' && (ids.length === 0 || ids.includes(c.id)),
  )
  if (requests.length === 0) throw new Error('409 There is nothing open to ask the homeowner.')
  const street = site.site.name.split('·').pop()?.trim() ?? site.site.name
  const asks = requests.length === 1 ? 'one thing' : `${requests.length} things`
  const draft: Followup = {
    id: `fu-${Date.now().toString(36)}`,
    clarificationIds: requests.map((r) => r.id),
    draftText: `Hello, this is Clara, your installer. For your solar and heat pump plan at ${street} we need ${asks} from you. It takes about two minutes:`,
    sentText: null, state: 'draft', phoneSuffix: null, error: null, inviteUrl: null,
    createdAt: new Date().toISOString(), sentAt: null,
  }
  followups.set(site.site.id, [...(followups.get(site.site.id) ?? []), draft])
  return structuredClone(draft)
}

export function mockList(siteId: string): Followup[] {
  return structuredClone(followups.get(siteId) ?? [])
}

export function mockSend(siteId: string, id: string, text: string, phone: string, inviteUrl: string): Followup {
  const list = followups.get(siteId) ?? []
  const f = list.find((x) => x.id === id)
  if (!f) throw new Error('404 This draft no longer exists.')
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('422 Enter the number with the country code, like +49 151 2345 6789.')
  Object.assign(f, { sentText: text, state: 'sent', phoneSuffix: phone.slice(-3), inviteUrl, sentAt: new Date().toISOString() })
  return structuredClone(f)
}
