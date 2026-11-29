import type { Assertion, Clarification, Entity, EvidenceRef, Finding, SiteSnapshot } from '../types'
import { checklist, recompute } from './checklist'
import { answers, cabinetPhoto, corrugatedPhoto, glarePhoto, hpLocationQuote, ITEM } from './demoAnswers'
import { evidence, moment, said, seen, visitDate } from './demoEvidence'

export { checklist, part } from './checklist'
export { answers } from './demoAnswers'
export { evidence } from './demoEvidence'

export const HP_FINDING = 'fnd-hp-photo'
export const HP_CLARIFICATION = 'clr-hp-photo'
export const HP_ENTITY = 'ent-hp-location'
export const FUSE_FINDING = 'fnd-main-fuse'
export const FUSE_CLARIFICATION = 'clr-main-fuse'

const servicePhoto = seen('photo-48', 'The closed box has no readable fuse marking.')
const cabinetStatement = said(110)
const tank = seen('photo-46', 'Storage cylinder visible. The nameplate and volume are unverified.')
const indoorMark = seen('photo-42')
const outdoorMark = seen('photo-17')

const claim = (key: string, label: string, value: string, confidence: number, ...refs: EvidenceRef[]): Assertion => ({
  key, label, value, confidence, sourceKind: refs[0].sourceKind, evidence: refs,
})

export const entities: Entity[] = [
  {
    id: 'ent-roof', type: 'roof', label: 'Main tiled roof', area: 'roof', zone: 'roof', existing: true,
    assertions: [
      claim('material', 'Main roof covering', 'Frankfurt pan tiles', 0.88, said(64), seen('photo-45')),
      claim('pitch', 'Main roof pitch', 'About 40°', 0.75, said(62)),
    ],
    itemIds: [ITEM.roofPhotos, ITEM.tile, ITEM.tilePhoto, ITEM.pitch, ITEM.solarCollectors], findingIds: ['fnd-photo-blur'],
  },
  {
    id: 'ent-lower-roof', type: 'roof', label: 'Lower corrugated roof', area: 'roof', zone: 'roof', existing: true,
    assertions: [claim('material', 'Lower roof covering', 'Corrugated sheets consistent with fibre cement', 0.68, corrugatedPhoto)],
    itemIds: [ITEM.roofPhotos], findingIds: ['fnd-asbestos'],
  },
  {
    id: 'ent-meter', type: 'meter_cabinet', label: 'Meter cabinet', area: 'electrical', zone: 'basement', existing: true,
    assertions: [{
      ...claim('condition', 'Cabinet suitability', 'Legacy screw-in fuses visible. Reuse unverified.', 0.7, cabinetPhoto, moment(42)),
      competing: [{ value: 'Replaced in 2000 with spare capacity. Consultant expects to reuse it.', evidence: [cabinetStatement, said(111)] }],
    }],
    itemIds: [ITEM.meterPhotos, ITEM.meterReplacement, ITEM.cabinetNumber, ITEM.meterNumberPv, ITEM.meterNumberHp],
    findingIds: ['fnd-meter', 'fnd-meter-glare'],
  },
  {
    id: 'ent-service', type: 'house_connection', label: 'House connection box', area: 'electrical', zone: 'grid_connection', existing: true,
    assertions: [claim('main_fuse_a', 'Main fuse rating', 'Unknown from the closed box photo', 0.9, servicePhoto, said(137), said(138))],
    itemIds: [ITEM.servicePhoto], findingIds: [FUSE_FINDING],
  },
  {
    id: 'ent-heating', type: 'heating_system', label: 'Oil boiler', area: 'heating', zone: 'basement', existing: true,
    assertions: [claim('boiler', 'Existing boiler', 'Low-temperature oil boiler, 35 kW, 1997', 0.88, said(142), said(144), moment(12))],
    itemIds: [ITEM.heating, ITEM.indoorLocation, ITEM.roomNotes], findingIds: [],
  },
  {
    id: 'ent-tank', type: 'hot_water_tank', label: 'Solar hot water tank', area: 'heating', zone: 'basement', existing: true,
    assertions: [claim('volume_l', 'Solar tank volume', '300 L reported under the stairs', 0.83, said(154), tank)],
    itemIds: [ITEM.waterSupply, ITEM.waterNotes], findingIds: [],
  },
  {
    id: HP_ENTITY, type: 'heat_pump_location', label: 'Proposed outdoor heat pump', area: 'outdoor', zone: 'outside', existing: false,
    assertions: [
      claim('location', 'Proposed location', 'Along the garage wall', 0.8, hpLocationQuote),
      claim('distance', 'Distance to neighbour', '7.40 m to back wall', 0.9, said(202)),
    ],
    itemIds: [ITEM.hpPhoto, ITEM.outdoorNotes, ITEM.distance], findingIds: [HP_FINDING],
  },
  {
    id: 'ent-opening', type: 'wall_opening', label: 'Proposed wall penetration', area: 'heating', zone: 'unplaced', existing: false,
    assertions: [claim('route', 'Proposed route', 'Via the storage room and out above the garage window. Photo marks need matching.', 0.52,
      said(177), said(181), indoorMark, outdoorMark)],
    itemIds: [ITEM.insideOpening, ITEM.outsideOpening], findingIds: ['fnd-penetration'],
  },
  {
    id: 'ent-battery', type: 'battery_location', label: 'Proposed battery location', area: 'electrical', zone: 'basement', existing: false,
    assertions: [claim('location', 'Proposed location', 'Tank room after removing oil tanks', 0.85, said(163))],
    itemIds: [ITEM.roomNotes], findingIds: [],
  },
  {
    id: 'ent-inverter', type: 'inverter_location', label: 'Proposed inverter location', area: 'electrical', zone: 'basement', existing: false,
    assertions: [claim('location', 'Proposed location', 'Basement tank room', 0.8, said(265))],
    itemIds: [ITEM.roomNotes], findingIds: [],
  },
]

export const findings: Finding[] = [
  {
    id: 'fnd-asbestos', kind: 'risk', severity: 'high', certainty: 'suspected', area: 'roof', actor: 'consultant',
    title: 'Possible asbestos-containing fibre cement',
    whyItMatters: 'Work on or near the lower roof depends on what the sheets contain.',
    nextStep: 'Have a qualified professional identify the material before anyone disturbs it.',
    entityIds: ['ent-lower-roof'], itemIds: [ITEM.roofPhotos], evidence: [corrugatedPhoto], blocksReadiness: true, state: 'open',
  },
  {
    id: 'fnd-meter', kind: 'conflict', severity: 'high', certainty: 'suspected', area: 'electrical', actor: 'consultant',
    title: 'Old cabinet fittings challenge the reuse plan',
    whyItMatters: 'The consultant recommended reuse after hearing the cabinet was renewed. The pictured screw-in fuse fittings raise a suitability question for PV and the heat pump.',
    nextStep: 'Have the electrician verify cabinet identification, spare capacity and suitability.',
    entityIds: ['ent-meter'], itemIds: [ITEM.meterReplacement], evidence: [cabinetPhoto, moment(42), cabinetStatement, said(111)],
    blocksReadiness: true, state: 'open',
  },
  {
    id: FUSE_FINDING, kind: 'gap', severity: 'high', certainty: 'established', area: 'electrical', actor: 'consultant',
    title: 'Main fuse rating unknown',
    whyItMatters: 'The electrician needs the verified service rating to plan the heat pump connection.',
    nextStep: 'Ask the electrician to verify the rating from service records or on site.',
    entityIds: ['ent-service'], itemIds: [ITEM.servicePhoto], evidence: [servicePhoto], blocksReadiness: true, state: 'open',
  },
  {
    id: HP_FINDING, kind: 'gap', severity: 'medium', certainty: 'established', area: 'outdoor', actor: 'homeowner',
    title: 'No photo of the heat pump location',
    whyItMatters: 'The planner needs a view of the ground, the wall and the nearby boundary.',
    nextStep: 'Ask the homeowner for a wide photo of the proposed outdoor location.',
    entityIds: [HP_ENTITY], itemIds: [ITEM.hpPhoto, ITEM.outdoorNotes], evidence: [hpLocationQuote], blocksReadiness: false, state: 'open',
  },
  {
    id: 'fnd-photo-blur', kind: 'quality', severity: 'info', certainty: 'established', area: 'roof', actor: 'consultant',
    title: 'Blurred street-side roof photo',
    whyItMatters: 'Blur and sunlight hide the roof edge.',
    nextStep: 'Use the sharper street-side photo for the overview.',
    entityIds: ['ent-roof'], itemIds: [ITEM.roofPhotos], evidence: [seen('photo-20'), seen('photo-28')], blocksReadiness: false, state: 'open',
  },
  {
    id: 'fnd-meter-glare', kind: 'quality', severity: 'info', certainty: 'established', area: 'electrical', actor: 'consultant',
    title: 'Flash obscures the meter display',
    whyItMatters: 'The reading and serial cannot be checked from this image.',
    nextStep: 'Retake the front of the meter without flash.',
    entityIds: ['ent-meter'], itemIds: [ITEM.consumptionPv, ITEM.consumptionHp], evidence: [glarePhoto], blocksReadiness: false, state: 'open',
  },
  {
    id: 'fnd-penetration', kind: 'gap', severity: 'medium', certainty: 'established', area: 'heating', actor: 'planner',
    title: 'Wall penetration marks need matching',
    whyItMatters: 'The low wall marks cannot establish the higher route discussed on the visit.',
    nextStep: 'Confirm a matching route on both sides before planning the opening.',
    entityIds: ['ent-opening'], itemIds: [ITEM.insideOpening, ITEM.outsideOpening], evidence: [indoorMark, outdoorMark, said(181), said(212)],
    blocksReadiness: false, state: 'open',
  },
]

export const clarifications: Clarification[] = [
  {
    id: HP_CLARIFICATION, findingId: HP_FINDING, question: 'Please take a photo of the place next to the house where the heat pump could stand.',
    example: 'Step back so the wall, the ground and the fence are all visible.',
    control: { type: 'upload', accept: 'photo' }, respondent: 'homeowner', zone: 'outside', state: 'open',
  },
  {
    id: FUSE_CLARIFICATION, findingId: FUSE_FINDING, question: 'What is the verified per-phase main fuse rating for the house connection?',
    control: { type: 'number', unit: 'A' }, respondent: 'professional', zone: 'grid_connection', state: 'open',
  },
]

const emptyReadiness = { ready: false, blockers: [], missingRequired: [], answered: 0, applicable: 0 }

export const demoSnapshot: SiteSnapshot = {
  site: {
    id: 'site-demo', name: 'Example property · Lindenweg 7', address: 'Lindenweg 7, 14467 Potsdam',
    isDemo: true, visitLabel: 'Visit 01', scope: ['pv', 'battery', 'heat_pump'],
    lastUpdated: visitDate, openActions: 0, answered: 0, applicable: 0,
  },
  revision: 1, checklist, answers, evidence, entities, findings, clarifications,
  run: {
    id: 'run-1', status: 'completed', stage: null, processedSources: evidence.length, totalSources: evidence.length,
    startedAt: visitDate, finishedAt: visitDate,
  },
  readiness: emptyReadiness,
}

export const emptySnapshot: SiteSnapshot = {
  site: {
    id: 'site-new', name: 'New site · Birkenallee 3', address: 'Birkenallee 3, 14467 Potsdam',
    isDemo: false, visitLabel: 'Visit 01', scope: ['pv', 'battery', 'heat_pump'],
    lastUpdated: visitDate, openActions: 0, answered: 0, applicable: 0,
  },
  revision: 1, checklist, answers: {}, evidence: [], entities: [], findings: [], clarifications: [],
  run: { id: 'run-0', status: 'idle', stage: null, processedSources: 0, totalSources: 0, startedAt: null, finishedAt: null },
  readiness: emptyReadiness,
}

recompute(demoSnapshot)
recompute(emptySnapshot)
