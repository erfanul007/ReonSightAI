import type { AnswerValue, EvidenceRef, ItemAnswer } from '../types'
import { answerableItems, itemId, part } from './checklist'
import { moment, said, seen } from './demoEvidence'

const pv = (title: string) => itemId('PV: Basic customer information', title)
const building = (title: string) => itemId('PV: Building and scaffolding', title)
const roof = (title: string) => itemId('PV: Roof planning', title)
const meter = (title: string) => itemId('PV: Meter cabinet', title)
const hotWater = (title: string) => itemId('HP: Basic planning information', title)
const indoor = (title: string) => itemId('HP: Indoor technical feasibility', title)
const outdoor = (title: string) => itemId('HP: Outdoor technical feasibility', title)
const gridPv = (title: string) => itemId('PV system', title)
const gridHp = (title: string) => itemId('Heat pump', title)

export const ITEM = {
  desiredSize: pv('Desired system size in kWp'),
  management: pv('Does the customer want smart energy management?'),
  timing: pv('When should the project be carried out?'),
  offer: pv('Competing offer received?'),
  wishes: pv('Other customer wishes'),
  listed: building('Is the building listed (heritage protection)?'),
  ownership: building('Ownership'),
  scaffold: building('Can scaffolding be put up?'),
  scaffoldPhoto: building('Scaffolding area'),
  buildingNotes: building('More information about the building'),
  roofPhotos: roof('Photos of the roof surfaces'),
  pitch: roof('Roof pitch'),
  tile: roof('Tile type'),
  tilePhoto: roof('Photo of a roof tile'),
  meterPhotos: meter('Photos of the meter cabinet'),
  meterReplacement: meter('Meter cabinet replacement'),
  cabinetNumber: meter('Meter cabinet number'),
  waterSupply: hotWater('How is hot water supplied?'),
  solarThermal: hotWater('Is there a solar thermal system?'),
  solarCollectors: hotWater('Photos of the solar thermal system'),
  waterNotes: hotWater('More information about the hot water'),
  heating: indoor('Photos of the current heating system'),
  passage: indoor("What are the dimensions of the narrowest and lowest passage on the way to the room where the new heat pump's indoor unit will stand?"),
  indoorLocation: indoor("Location of the new heat pump's indoor unit"),
  insideOpening: indoor('Wall penetration, inside'),
  roomNotes: indoor('Anything else noticeable'),
  hpPhoto: outdoor('Heat pump location outdoors'),
  outsideOpening: outdoor('Wall penetration, outside'),
  distance: outdoor("How far is the heat pump's location from neighbouring buildings?"),
  outdoorNotes: outdoor('More information about the outdoor area'),
  birthPv: gridPv("Customer's date of birth"),
  feePv: gridPv('Option for reduced grid fees (§ 14a EnWG)'),
  controlPv: gridPv('Connection to the control box'),
  existingPv: gridPv('Existing PV system (incl. balcony solar)'),
  existingSpecs: gridPv('Details of the existing system (kWp, inverter type, year installed)'),
  meterNumberPv: gridPv('Meter number'),
  meterLocationPv: gridPv('Meter location'),
  meterNumbers: gridPv('If meters are merged: both meter numbers'),
  propertyType: gridPv('Property type'),
  mergeMeters: gridPv('Meters need merging?'),
  changeMeter: gridPv('Meter change needed?'),
  consumptionPv: gridPv('Photo of meter 1.8.0 (readable meter number and reading)'),
  feedIn: gridPv('Photo of meter 2.8.0 (readable meter number and reading)'),
  servicePhoto: gridPv('Photo of the service connection box'),
  attorneyPv: gridPv('Photo or file of the power of attorney'),
  qualityPv: gridPv('Photo quality check'),
  birthHp: gridHp("Customer's date of birth"),
  feeHp: gridHp('Option for reduced grid fees (§ 14a EnWG)'),
  controlHp: gridHp('Connection to the control box'),
  meterNumberHp: gridHp('Meter number'),
  meterLocationHp: gridHp('Meter location'),
  applyMeter: gridHp('Apply for a meter?'),
  consumptionHp: gridHp('Photo of meter 1.8.0 (readable meter number and reading)'),
  attorneyHp: gridHp('Photo or file of the power of attorney'),
  qualityHp: gridHp('Photo quality check'),
}

export const hpPhotoSlot = part(ITEM.hpPhoto, 'Location, showing some of the surroundings')
export const hpLocationQuote = said(194)
export const cabinetPhoto = seen('photo-25', 'Two meters on the board, with screw-in fuses at the upper left.')
export const glarePhoto = seen('photo-18', 'The flash reflection covers the display.')
export const corrugatedPhoto = seen('photo-24', 'Weathered corrugated sheets above a lower eave.')

export function missing(itemId: string, nextStep: string, evidence: EvidenceRef[] = [], value: AnswerValue | null = null): ItemAnswer {
  return {
    itemId, value, status: 'missing', applicability: 'shown', review: 'unreviewed', confidence: 0,
    reason: value ? 'The evidence covers only part of this item.' : 'The visit evidence does not establish this answer.',
    evidence, nextStep, changedInRevision: 1,
  }
}

const filled = (itemId: string, value: AnswerValue, reason: string, evidence: EvidenceRef[]): ItemAnswer => ({
  itemId, value, status: 'filled', applicability: 'shown', review: 'unreviewed', confidence: 0.88,
  reason, evidence, changedInRevision: 1,
})
const radioValue = (id: string, label: string): AnswerValue => ({ type: 'radio', partId: part(id, label) })
const radio = (id: string, label: string, reason: string, ...refs: EvidenceRef[]) => filled(id, radioValue(id, label), reason, refs)
const text = (id: string, value: string, reason: string, ...refs: EvidenceRef[]) => filled(id, { type: 'text', text: value }, reason, refs)
const imageValue = (id: string, slots: Record<string, string[]>): AnswerValue => ({
  type: 'image', slots: Object.fromEntries(Object.entries(slots).map(([label, ids]) => [part(id, label), ids])),
})
const images = (id: string, slots: Record<string, string[]>, reason: string, ...refs: EvidenceRef[]) =>
  filled(id, imageValue(id, slots), reason, refs)
const checkboxes = (id: string, labels: string[], reason: string, ...refs: EvidenceRef[]) =>
  filled(id, { type: 'checkbox', partIds: labels.map((label) => part(id, label)) }, reason, refs)

const meterNumber = '1ESY1161842907'
const meterLocation = 'Basement, next to the boiler room'
const qualityReason = 'The cabinet and connection area have wide and detail views. The glare check stays unchecked.'
const qualityPart = 'Important areas photographed from different angles'

const demoAnswers = [
  radio(ITEM.desiredSize, 'As much as possible', 'The homeowner wants as much of the roof used as will fit.', said(77), said(78)),
  radio(ITEM.management, 'Yes', 'The homeowner wants the equipment controlled by a single app.', said(276)),
  radio(ITEM.timing, 'In 2-3 months', 'The basement needs clearing before the combined installation.', said(314), said(315), said(317)),
  missing(ITEM.offer, 'Ask whether another installer has already sent an offer.'),
  text(ITEM.wishes, 'Use the whole usable roof. Install PV, battery and heat pump in one visit. Discuss a solar balcony railing separately.',
    'The homeowners described their roof, timing and balcony preferences.', said(77), said(79), said(317)),
  radio(ITEM.listed, 'No', 'The homeowner says the house is not listed.', said(17)),
  {
    ...radio(ITEM.ownership, 'Owner and primary residence', 'The homeowner lives here and describes carrying out the renovation.',
      said(21), said(38)),
    status: 'needs_human' as const, confidence: 0.62, nextStep: 'Confirm legal ownership with the account holder.',
  },
  radio(ITEM.scaffold, 'Yes', 'The consultant identified usable pavement at the front and paving at the garden side.', said(93), said(95), said(96)),
  images(ITEM.scaffoldPhoto, { 'Scaffolding area on every side of the house that needs it': ['photo-28', 'photo-15'] },
    'The two photos show front and garden access for the scaffolder.', seen('photo-28'), seen('photo-15'), said(231)),
  text(ITEM.buildingNotes, 'Original section from 1920. Extended in the 1940s and gutted around 1999–2000. Officially a single-family house.',
    'The homeowners described the building and its legal configuration.', said(19), said(20), said(33), said(36)),
  images(ITEM.roofPhotos, { 'Roof surfaces to cover': ['photo-28', 'photo-30'], 'Roof surfaces not to cover': ['photo-24'] },
    'Main faces are candidates. Exclude the corrugated covering from the layout pending inspection.',
    seen('photo-28'), seen('photo-30'), corrugatedPhoto, said(68)),
  text(ITEM.pitch, 'About 40° on the main roof; dormers are flatter.', 'Homeowner estimate.', said(62)),
  radio(ITEM.tile, 'Frankfurt pan tile', 'The homeowner identifies the main roof tiles. The corrugated sheets are a separate lower roof.',
    said(64), seen('photo-45')),
  images(ITEM.tilePhoto, { 'Roof tile': ['photo-45'] }, 'Close view of grey interlocking tiles at the eaves.', seen('photo-45')),
  images(ITEM.meterPhotos, { 'Open meter cabinet': ['photo-25'] }, 'Open cabinet with two meters and old fuse fittings.', cabinetPhoto, moment(42)),
  {
    ...radio(ITEM.meterReplacement, 'Not sure', 'Old fittings are visible. The homeowner reports a full refit and the consultant proposed keeping the cabinet.',
      cabinetPhoto, moment(42), said(110), said(111)),
    status: 'conflict' as const, confidence: 0.58, nextStep: 'Ask the electrician to verify cabinet suitability for the combined installation.',
  },
  missing(ITEM.cabinetNumber, 'Photograph the cabinet identification label. The meter serial belongs to a different checklist field.', [cabinetPhoto]),
  checkboxes(ITEM.waterSupply, ['Hot water storage tank'], 'The homeowner describes a solar tank and boiler storage.', said(154)),
  radio(ITEM.solarThermal, 'Yes', 'The homeowner describes the collectors and their purpose.', said(13), said(15), said(51)),
  images(ITEM.solarCollectors, { 'Solar thermal system, outside view': ['photo-30'] }, 'Roof-mounted collectors are visible from outside.',
    seen('photo-30'), said(70)),
  text(ITEM.waterNotes, 'The 300 L solar tank works with the oil boiler, which has another 200 L of storage. Check replacement size against simultaneous showers.',
    'The homeowner describes storage volumes and demand. The cylinder photo does not identify which tank is pictured.', said(154), said(156), seen('photo-46')),
  missing(ITEM.heating, 'Upload a readable boiler nameplate. The boiler overview is already attached.',
    [seen('photo-05'), moment(12), said(142), said(144)], imageValue(ITEM.heating, { 'Current heating system': ['photo-05'] })),
  text(ITEM.passage, '76 cm clear width × 185 cm minimum height.', 'Consultant measured the clear doorway and the low point under the vault.',
    said(169), said(170), said(171)),
  images(ITEM.indoorLocation, { 'Location of the heat pump indoor unit': ['photo-14'] }, 'Floor space beside the existing boiler is documented for the indoor-unit proposal.',
    seen('photo-14'), said(162)),
  {
    ...images(ITEM.insideOpening, { 'Wall penetration, inside': ['photo-42'] }, 'The reference photo shows a low wall mark. The visit discussion puts the proposed entry near the ceiling.',
      seen('photo-42'), said(181)),
    status: 'needs_human' as const, confidence: 0.47, nextStep: 'Have the planner mark the intended entry on the inside wall.',
  },
  text(ITEM.roomNotes, 'The boiler room is reached only by the basement stairs. The homeowner needs two weeks to clear it. Keep the chimney for a possible stove.',
    'Recorded during the indoor walkthrough.', said(165), said(166), said(182), said(190)),
  missing(ITEM.hpPhoto, 'Ask the homeowner for a wide view of the proposed outdoor site.', [hpLocationQuote]),
  {
    ...images(ITEM.outsideOpening, { 'Wall penetration, outside': ['photo-17'] }, 'The photo marks the wall below a basement window. The garage-window route needs confirmation.',
      seen('photo-17'), said(212)),
    status: 'needs_human' as const, confidence: 0.45, nextStep: 'Match inside and outside marks before planning drilled work.',
  },
  radio(ITEM.distance, '5-10 m', 'The consultant measured 7.40 m to the neighbour’s back wall.', said(202)),
  text(ITEM.outdoorNotes, 'Candidate along the garage wall. Plan delivery through the garage and keep the route clear of the future balcony.',
    'The homeowner described the location, access and future building work.', hpLocationQuote, said(198), said(208)),
  missing(ITEM.birthPv, 'Collect the account holder’s date of birth privately through the registration form.', [said(319), said(321)]),
  radio(ITEM.feePv, 'Module 1', 'The homeowner chose Module 1 on the shared meter.', said(134), said(135)),
  missing(ITEM.controlPv, 'Ask the electrician to confirm the connection type on site.', [said(136)]),
  radio(ITEM.existingPv, 'Yes', 'There is a plug-in PV system on the top balcony.', said(83), said(84)),
  text(ITEM.existingSpecs, 'About 0.8 kWp across two panels with an 800 W microinverter. Installed in 2024. Inverter make unknown.',
    'The homeowner provided approximate specifications and the installation year.', said(86), said(88), said(90)),
  text(ITEM.meterNumberPv, meterNumber, 'The consultant read out the main meter number.', said(118)),
  text(ITEM.meterLocationPv, meterLocation, 'The homeowner pointed to the cabinet in the basement.', said(106), said(107)),
  text(ITEM.meterNumbers, `Main: ${meterNumber}. Second: 1EBZ0104472318.`, 'The consultant read both meter numbers aloud.', said(118), said(121)),
  radio(ITEM.propertyType, 'Single-family house', 'The homeowner confirmed the official classification.', said(35), said(36)),
  radio(ITEM.mergeMeters, 'Yes', 'The consultant proposed merging both meters and the homeowner agreed.', said(115), said(116)),
  radio(ITEM.changeMeter, 'Yes', 'The consultant expects the existing digital meter to be changed to a smart meter.', said(126), said(128)),
  missing(ITEM.consumptionPv, 'Retake a sharp photo with the serial and 1.8.0 value in the same frame.', [glarePhoto, said(118), said(120)]),
  missing(ITEM.feedIn, 'Upload a clear photo of the 2.8.0 register.', [said(124)]),
  images(ITEM.servicePhoto, { 'Service connection box': ['photo-48'] }, 'Closed box is visible. The rating and PV sticker cannot be verified in this frame.',
    seen('photo-48'), said(137), said(138)),
  missing(ITEM.attorneyPv, 'Collect the signed registration authorisation independently of the visit photos.', [said(323)]),
  checkboxes(ITEM.qualityPv, [qualityPart], qualityReason, cabinetPhoto, glarePhoto, seen('photo-48')),
  missing(ITEM.birthHp, 'Collect the account holder’s date of birth privately through the registration form.', [said(319), said(321)]),
  radio(ITEM.feeHp, 'Module 1', 'The homeowner chose Module 1 for the heat pump.', said(134), said(135)),
  missing(ITEM.controlHp, 'Ask the electrician to confirm the connection type on site.', [said(136)]),
  text(ITEM.meterNumberHp, meterNumber, 'The heat pump is planned on the main meter. The consultant read its number aloud.', said(118), said(134)),
  text(ITEM.meterLocationHp, meterLocation, 'The existing main meter is in the cabinet by the boiler room.', said(106), said(107)),
  radio(ITEM.applyMeter, 'No', 'The consultant specified that no separate heat-pump meter is needed.', said(129), said(130), said(134)),
  missing(ITEM.consumptionHp, 'Retake the main meter photo with the 1.8.0 reading and serial in view.', [glarePhoto, said(120)]),
  missing(ITEM.attorneyHp, 'Collect the signed registration authorisation independently of the visit photos.', [said(323)]),
  checkboxes(ITEM.qualityHp, [qualityPart], qualityReason, cabinetPhoto, glarePhoto, seen('photo-48')),
]

if (demoAnswers.length !== answerableItems.length) throw new Error('Incomplete demo checklist fixture')

export const answers = Object.fromEntries(demoAnswers.map((answer) => [answer.itemId, answer]))
