import type { Clarification, Evidence, ItemAnswer, Run, RunEvent, RunStage, SiteSnapshot } from '../types'
import { items, segments } from './checklist'
import { hpLocationQuote, hpPhotoSlot, ITEM } from './demoAnswers'
import { seen } from './demoEvidence'
import { demoSnapshot, HP_ENTITY, HP_FINDING } from './fixture'
import { commit, currentState, locked, snapshot } from './store'
import type { HomeownerJob } from './store'

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const hpPhotoItem = items.find((item) => item.id === ITEM.hpPhoto)
const maxLocationPhotos = hpPhotoItem?.type === 'Image' ? hpPhotoItem.parts.find((part) => part.id === hpPhotoSlot)?.maxAttachments : 0
const retained = (answer: ItemAnswer | undefined) => answer?.review === 'accepted' || answer?.review === 'corrected'

export function runFor(site: SiteSnapshot, totalSources: number): Run {
  return {
    id: `run-${site.site.id}-${site.revision + 1}`, status: 'running', stage: 'planning', processedSources: 0, totalSources,
    startedAt: new Date().toISOString(), finishedAt: null,
  }
}

type Step = (site: SiteSnapshot) => void

function replaySteps(siteId: string, runId: string) {
  async function step(wait: number, work: Step) {
    await pause(wait)
    return locked(() => {
      const site = snapshot(siteId)
      if (site.run.id !== runId || site.run.status !== 'running') return false
      work(site)
      return true
    })
  }

  async function failed(error: unknown) {
    await step(0, (site) => {
      delete currentState().homeownerJobs[siteId]
      const message = error instanceof Error ? error.message : 'The mock run could not finish.'
      site.run = { ...site.run, status: 'failed', stage: null, finishedAt: new Date().toISOString(), error: message }
      commit(site, { kind: 'analysis.failed', payload: { message } })
    })
  }

  return { step, failed }
}

function complete(site: SiteSnapshot) {
  site.run = { ...site.run, status: 'completed', stage: null, finishedAt: new Date().toISOString() }
  commit(site, { kind: 'analysis.completed', payload: {} })
}

function updateStage(site: SiteSnapshot, stage: RunStage) {
  site.run.stage = stage
  commit(site)
}

function processSource(site: SiteSnapshot, id: string, keyframes?: Evidence['keyframes'], stage: RunStage = 'extracting') {
  const source = site.evidence.find((entry) => entry.id === id)
  if (!source || source.processing === 'processed') return
  source.processing = 'processed'
  if (keyframes) source.keyframes = keyframes
  site.run.stage = stage
  site.run.processedSources++
  commit(site, { kind: 'evidence.processed', payload: { evidenceId: id, stage } })
}

export function putLocationPhoto(site: SiteSnapshot, sources: Evidence[]) {
  const imageAnswer = site.answers[ITEM.hpPhoto]
  const notesAnswer = site.answers[ITEM.outdoorNotes]
  const refs = sources.map((source) => seen(source.id))
  const revision = site.revision + 1
  const itemIds: string[] = []
  if (!retained(imageAnswer)) {
    site.answers[ITEM.hpPhoto] = {
      ...demoSnapshot.answers[ITEM.hpPhoto],
      value: { type: 'image', slots: { [hpPhotoSlot]: sources.slice(0, maxLocationPhotos ?? 0).map((source) => source.id) } },
      status: 'filled', confidence: 0.93, reason: 'The proposed site is documented in the attached photo.',
      evidence: [hpLocationQuote, ...refs], nextStep: undefined, changedInRevision: revision,
    }
    itemIds.push(ITEM.hpPhoto)
  }
  if (notesAnswer && !retained(notesAnswer) && notesAnswer.value?.type === 'text') {
    site.answers[ITEM.outdoorNotes] = {
      ...notesAnswer,
      reason: 'The proposed location is now documented. Confirm clearances on site.',
      evidence: [...notesAnswer.evidence, ...refs.filter((ref) => !notesAnswer.evidence.some((old) => old.evidenceId === ref.evidenceId))],
      changedInRevision: revision,
    }
    itemIds.push(ITEM.outdoorNotes)
  }
  const entity = site.entities.find((entry) => entry.id === HP_ENTITY)
  if (entity) {
    entity.assertions = entity.assertions.filter((assertion) => assertion.key !== 'location_photo')
    entity.assertions.push({
      key: 'location_photo', label: 'Homeowner site photo', value: 'Proposed installation area documented',
      sourceKind: 'seen', confidence: 0.93, evidence: refs,
    })
  }
  return itemIds
}

function resolveHomeownerPhoto(site: SiteSnapshot, sources: Evidence[], respondent: Clarification['respondent']) {
  const finding = site.findings.find((entry) => entry.id === HP_FINDING)
  if (finding?.state !== 'open') return false
  finding.state = 'resolved'
  finding.evidence = [...finding.evidence, ...sources.map((source) => seen(source.id))]
  finding.resolution = { by: respondent, at: new Date().toISOString(), note: 'A photo of the proposed location was supplied.' }
  return true
}

export async function replay(siteId: string, runId: string, previous: SiteSnapshot) {
  const { step, failed } = replaySteps(siteId, runId)
  const demo = previous.site.isDemo
  const findingCandidates = demo ? demoSnapshot.findings.filter((finding) =>
    !previous.findings.some((published) => published.id === finding.id),
  ) : []
  const requests = demo ? demoSnapshot.clarifications.filter((request) =>
    !previous.clarifications.some((published) => published.id === request.id),
  ) : []

  try {
    const interval = Math.min(380, 6500 / Math.max(previous.evidence.length, 1))
    if (!await step(1300, (site) => updateStage(site, 'extracting'))) return
    for (const [index, source] of previous.evidence.entries()) {
      if (!await step(interval, (site) => {
        const last = index === previous.evidence.length - 1
        if (last && demo) {
          const newEntities = demoSnapshot.entities.filter((entity) => !site.entities.some((published) => published.id === entity.id))
          site.entities.push(...structuredClone(newEntities))
        }
        processSource(site, source.id, source.keyframes, last ? 'linking' : 'extracting')
      })) return
    }
    if (previous.evidence.length === 0 && !await step(700, (site) => updateStage(site, 'linking'))) return
    if (!await step(900, (site) => updateStage(site, 'analysing'))) return
    for (const finding of findingCandidates) {
      if (!await step(350, (site) => {
        if (site.findings.some((published) => published.id === finding.id)) return
        site.findings.push(structuredClone(finding))
        commit(site, { kind: 'finding.proposed', payload: { findingId: finding.id, stage: 'analysing' } })
      })) return
    }
    if (!await step(850, (site) => updateStage(site, 'verifying'))) return
    for (const request of requests) {
      if (!await step(300, (site) => {
        if (site.clarifications.some((published) => published.id === request.id)) return
        site.clarifications.push(structuredClone(request))
        const notifications = request.state === 'open'
          ? [{ kind: 'clarification.required' as const, payload: { findingId: request.findingId ?? undefined, clarificationId: request.id, stage: 'verifying' as const } }]
          : []
        commit(site, ...notifications)
      })) return
    }
    if (!await step(750, (site) => updateStage(site, 'publishing'))) return
    for (const segment of segments) {
      const batch = demo ? segment.items.flatMap(({ id }) => {
        const generated = demoSnapshot.answers[id]
        return generated ? [generated] : []
      }) : []
      if (batch.length === 0) continue
      if (!await step(340, (site) => {
        const itemIds: string[] = []
        for (const answer of batch) {
          const id = answer.itemId
          const published = site.answers[id]
          const hasLocationPhoto = site.answers[ITEM.hpPhoto]?.status === 'filled'
          if (retained(published) || (hasLocationPhoto && (id === ITEM.hpPhoto || id === ITEM.outdoorNotes))) continue
          const next = structuredClone(answer)
          // Republishing an unchanged answer should not trigger a change highlight.
          if (published) {
            next.changedInRevision = published.changedInRevision
            next.applicability = published.applicability
          }
          if (JSON.stringify(next) !== JSON.stringify(published)) next.changedInRevision = site.revision + 1
          site.answers[id] = next
          itemIds.push(id)
        }
        if (itemIds.length) commit(site, { kind: 'answer.published', payload: { itemIds, stage: 'publishing' } })
      })) return
    }
    await step(650, complete)
  } catch (error) {
    await failed(error)
  }
}

export async function replayHomeowner(job: HomeownerJob, resolveGap: (site: SiteSnapshot) => string | null | undefined) {
  const { siteId, runId, sourceIds, updateLocation, respondent } = job
  const { step, failed } = replaySteps(siteId, runId)
  try {
    for (const id of sourceIds) {
      if (!await step(300, (site) => processSource(site, id))) return
    }
    if (!await step(480, (site) => {
      const active = currentState().homeownerJobs[siteId]
      if (active?.phase !== 'processing') return
      active.phase = 'published'
      site.run.stage = 'publishing'
      const sources = site.evidence.filter((entry) => sourceIds.includes(entry.id))
      const itemIds = updateLocation ? putLocationPhoto(site, sources) : []
      commit(site, ...(itemIds.length ? [{ kind: 'answer.published' as const, payload: { itemIds, stage: 'publishing' as const } }] : []))
    })) return
    if (!await step(320, (site) => {
      const active = currentState().homeownerJobs[siteId]
      if (active?.phase !== 'published') return
      active.phase = 'resolved'
      const sources = site.evidence.filter((entry) => sourceIds.includes(entry.id))
      const findingId = updateLocation ? (resolveHomeownerPhoto(site, sources, respondent) ? HP_FINDING : undefined)
        : resolveGap(site)
      commit(site, ...(findingId ? [{ kind: 'finding.reviewed' as const, payload: { findingId, stage: 'publishing' as const } }] : []))
    })) return
    await step(300, (site) => {
      delete currentState().homeownerJobs[siteId]
      complete(site)
    })
  } catch (error) {
    await failed(error)
  }
}

export function startNotification(run: Run): Pick<RunEvent, 'kind' | 'payload'> {
  return { kind: 'analysis.started', payload: { stage: run.stage ?? 'planning' } }
}
