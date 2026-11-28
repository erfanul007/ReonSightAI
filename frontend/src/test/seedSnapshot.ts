// Stable test data for UI component tests. Independent of the demo fixture so demo edits never break UI tests.
import checklistJson from '../../public/dataset/checklist.example.en.json'
import transcript1 from '../../public/dataset/transcript-1.json'
import type { Checklist, Evidence, Entity, Finding, ItemAnswer, SiteSnapshot, Clarification } from '@/api/types'
import { photoUrl } from '@/api/mock/photos'

export const checklist = checklistJson as unknown as Checklist

/** Look up a part ID by its visible text, so fixtures never hard-code UUIDs. */
export function part(itemId: string, text: string): string {
  for (const b of checklist.blocks)
    for (const s of b.segments)
      for (const i of s.items)
        if (i.id === itemId && 'parts' in i) {
          const p = (i.parts as { id: string; text?: string; title?: string }[]).find((p) => (p.text ?? p.title) === text)
          if (p) return p.id
        }
  throw new Error(`part not found: ${itemId} / ${text}`)
}

const ITEM = {
  roofPhotos: '1aa2942f-cf3c-4dbc-bd41-354d75390a11',
  roofPitch: 'faf31360-166e-49e0-b2e1-0448c2138fc5',
  tileType: 'd9a11fbf-48f0-41ce-a06a-4ff3ad12a64b',
  tilePhoto: '8386b490-4831-4fd2-b8b1-2b2029872d15',
  meterPhotos: '9b1143a1-f60c-4c6a-8344-c20a9f6817ee',
  meterReplacement: '9e18fc3f-02f8-4064-bc94-9179ee9393de',
  meterNumber: 'adf45a2f-3f33-4c4f-a737-c1ea25e40034',
}

const now = '2026-11-28T15:00:00Z'
const photo = (id: string, label: string, area: Evidence['area']): Evidence => ({
  id,
  kind: 'photo',
  label,
  area,
  processing: 'processed',
  contributor: 'professional',
  addedAt: now,
  url: photoUrl(id),
  thumbUrl: photoUrl(id),
})

export const evidence: Evidence[] = [
  photo('photo-01', 'Roof, street side', 'roof'),
  photo('photo-02', 'Roof covering close-up', 'roof'),
  photo('photo-03', 'Meter cabinet, door open', 'electrical'),
  photo('photo-04', 'Heating system', 'heating'),
  {
    id: 'video-01',
    kind: 'video',
    label: 'Walkthrough: basement and meter cabinet',
    area: 'electrical',
    processing: 'processed',
    contributor: 'professional',
    addedAt: now,
    durationSeconds: 58,
    keyframes: [
      { tSeconds: 12, url: photoUrl('photo-04'), evidenceId: 'photo-04' },
      { tSeconds: 42, url: photoUrl('photo-03'), evidenceId: 'photo-03' },
    ],
  },
  {
    id: 'transcript-1',
    kind: 'transcript',
    label: transcript1.meetingName,
    area: null,
    processing: 'processed',
    contributor: 'professional',
    addedAt: now,
    segments: transcript1.segments.map((s, index) => ({
      index,
      timeSeconds: s.timeSeconds,
      speaker: s.speaker,
      role: s.speaker === 'Speaker 1' ? 'consultant' : 'homeowner',
      text: s.text,
    })),
  },
]

const ans = (a: Partial<ItemAnswer> & Pick<ItemAnswer, 'itemId' | 'value' | 'status'>): ItemAnswer => ({
  applicability: 'shown',
  review: 'unreviewed',
  confidence: 0.85,
  reason: '',
  evidence: [],
  changedInRevision: 1,
  ...a,
})

export const answers: Record<string, ItemAnswer> = Object.fromEntries(
  [
    ans({
      itemId: ITEM.roofPhotos,
      value: { type: 'image', slots: { [part(ITEM.roofPhotos, 'Roof surfaces to cover')]: ['photo-01'] } },
      status: 'filled',
      reason: 'South roof surface visible from the street.',
      evidence: [{ evidenceId: 'photo-01', sourceKind: 'seen' }],
    }),
    ans({
      itemId: ITEM.tileType,
      value: { type: 'radio', partId: part(ITEM.tileType, 'Other') },
      status: 'needs_human',
      confidence: 0.7,
      reason: 'Corrugated fibre cement sheets, no matching option.',
      evidence: [{ evidenceId: 'photo-02', sourceKind: 'seen', note: 'Corrugated grey sheets' }],
      nextStep: 'Confirm roof covering on site; do not disturb the material.',
    }),
    ans({
      itemId: ITEM.roofPitch,
      value: null,
      status: 'missing',
      confidence: 0,
      reason: 'Not mentioned and not measurable from photos.',
      nextStep: 'Ask the homeowner or estimate on site.',
    }),
    ans({
      itemId: ITEM.meterReplacement,
      value: { type: 'radio', partId: part(ITEM.meterReplacement, 'Yes') },
      status: 'conflict',
      confidence: 0.55,
      reason: 'Photo shows an old fuse board; homeowner says it was renewed.',
      evidence: [
        { evidenceId: 'photo-03', sourceKind: 'seen', note: 'Screw-in fuses, no RCD' },
        { evidenceId: 'video-01', sourceKind: 'seen', tSeconds: 42 },
        { evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex: 120, quote: transcript1.segments[120].text },
      ],
    }),
    ans({
      itemId: ITEM.meterPhotos,
      value: { type: 'image', slots: { [part(ITEM.meterPhotos, 'Open meter cabinet')]: ['photo-03'] } },
      status: 'filled',
      confidence: 0.9,
      reason: 'Cabinet open, meter visible.',
      evidence: [{ evidenceId: 'photo-03', sourceKind: 'seen' }],
    }),
  ].map((a) => [a.itemId, a]),
)

export const entities: Entity[] = [
  {
    id: 'ent-roof',
    type: 'roof',
    label: 'Main roof',
    area: 'roof',
    zone: 'roof',
    existing: true,
    assertions: [
      {
        key: 'material',
        label: 'Roof covering',
        value: 'Corrugated fibre cement (suspected)',
        sourceKind: 'seen',
        confidence: 0.7,
        evidence: [{ evidenceId: 'photo-02', sourceKind: 'seen' }],
      },
    ],
    itemIds: [ITEM.roofPhotos, ITEM.tileType, ITEM.roofPitch],
    findingIds: ['fnd-asbestos'],
  },
  {
    id: 'ent-meter',
    type: 'meter_cabinet',
    label: 'Meter cabinet',
    area: 'electrical',
    zone: 'basement',
    existing: true,
    assertions: [
      {
        key: 'condition',
        label: 'Condition',
        value: 'Old screw-in fuses',
        sourceKind: 'seen',
        confidence: 0.6,
        evidence: [{ evidenceId: 'photo-03', sourceKind: 'seen' }],
        competing: [
          { value: 'Renewed recently', evidence: [{ evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex: 120 }] },
        ],
      },
    ],
    itemIds: [ITEM.meterPhotos, ITEM.meterReplacement, ITEM.meterNumber],
    findingIds: ['fnd-meter'],
  },
  {
    id: 'ent-hp-location',
    type: 'heat_pump_location',
    label: 'Possible heat pump location',
    area: 'outdoor',
    zone: 'unplaced',
    existing: false,
    assertions: [],
    itemIds: [],
    findingIds: ['fnd-hp-photo'],
  },
]

export const findings: Finding[] = [
  {
    id: 'fnd-asbestos',
    kind: 'risk',
    severity: 'high',
    certainty: 'suspected',
    title: 'Possible asbestos-containing fibre cement',
    whyItMatters: 'Mounting on asbestos sheets needs a specialist and changes cost and schedule.',
    nextStep: 'Professional confirms the roof covering. Never ask the homeowner to touch it.',
    actor: 'consultant',
    area: 'roof',
    entityIds: ['ent-roof'],
    itemIds: [ITEM.tileType],
    evidence: [{ evidenceId: 'photo-02', sourceKind: 'seen' }],
    blocksReadiness: true,
    state: 'open',
  },
  {
    id: 'fnd-meter',
    kind: 'conflict',
    severity: 'high',
    certainty: 'established',
    title: 'Meter cabinet: photo and statement disagree',
    whyItMatters: 'An outdated cabinet must be replaced before PV or a heat pump can be connected.',
    nextStep: 'Check the cabinet on site or ask for a photo of the type label.',
    actor: 'consultant',
    area: 'electrical',
    entityIds: ['ent-meter'],
    itemIds: [ITEM.meterReplacement],
    evidence: [
      { evidenceId: 'photo-03', sourceKind: 'seen' },
      { evidenceId: 'transcript-1', sourceKind: 'said', segmentIndex: 120, quote: transcript1.segments[120].text },
    ],
    blocksReadiness: true,
    state: 'open',
  },
  {
    id: 'fnd-hp-photo',
    kind: 'gap',
    severity: 'medium',
    certainty: 'established',
    title: 'No photo of the heat pump location',
    whyItMatters: 'The planner needs to see distance to the wall and neighbours.',
    nextStep: 'Homeowner uploads a photo of the side yard.',
    actor: 'homeowner',
    area: 'outdoor',
    entityIds: ['ent-hp-location'],
    itemIds: [],
    evidence: [],
    blocksReadiness: false,
    state: 'open',
  },
]

export const clarifications: Clarification[] = [
  {
    id: 'clr-hp-photo',
    findingId: 'fnd-hp-photo',
    question: 'Please take a photo of the place next to the house where the heat pump could stand.',
    example: 'Stand about 5 m away so the wall and the ground are both visible.',
    control: { type: 'upload', accept: 'photo' },
    respondent: 'homeowner',
    state: 'open',
  },
]

export const seedSnapshot: SiteSnapshot = {
  site: {
    id: 'site-demo',
    name: 'Example property · Lindenweg 7',
    address: 'Lindenweg 7, 14467 Potsdam',
    isDemo: true,
    visitLabel: 'Visit 01',
    scope: ['pv', 'battery', 'heat_pump'],
    lastUpdated: now,
    openActions: 3,
    answered: 3,
    applicable: 24,
  },
  revision: 1,
  checklist,
  answers,
  evidence,
  entities,
  findings,
  clarifications,
  run: { id: 'run-1', status: 'completed', stage: null, processedSources: 6, totalSources: 6, startedAt: now, finishedAt: now },
  readiness: { ready: false, blockers: ['fnd-asbestos', 'fnd-meter'], missingRequired: [ITEM.roofPitch], answered: 3, applicable: 24 },
}
