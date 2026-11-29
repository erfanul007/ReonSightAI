import type { Clarification } from '@/api/types'

/**
 * Local development fallback, used only when `api.getInvitation` rejects with "not implemented".
 * Never used when a real invitation endpoint responds; anything "sent" from it is labelled as a preview.
 */
export const DEV_FALLBACK_INVITATION: { siteName: string; askedBy: string; requests: Clarification[] } = {
  siteName: 'Lindenweg 7',
  askedBy: 'Your installer',
  requests: [
    {
      id: 'clr-hp-photo',
      findingId: null,
      question: 'Please take a photo of the place next to the house where the heat pump could stand.',
      example: 'Step back so the wall, the ground and the fence are all visible.',
      control: { type: 'upload', accept: 'photo' },
      respondent: 'homeowner',
      zone: 'outside',
      state: 'open',
    },
    {
      id: 'clr-yearly-use',
      findingId: null,
      question: 'How much electricity does your home use in a year?',
      example: 'It is on your last annual electricity bill, in kWh.',
      control: { type: 'number', unit: 'kWh' },
      respondent: 'homeowner',
      zone: null,
      state: 'open',
    },
  ],
}
