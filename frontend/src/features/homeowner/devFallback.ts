import type { Clarification } from '@/api/types'

/**
 * Local development fallback used only when `api.getInvitation` rejects with "not implemented".
 * Never used when a real invitation endpoint responds.
 */
export const DEV_FALLBACK_INVITATION: {
  siteName: string
  askedBy: string
  requests: Clarification[]
} = {
  siteName: 'Example property · Lindenweg 7',
  askedBy: 'Your ReonSight solar & heating consultant',
  requests: [
    {
      id: 'clr-hp-photo',
      findingId: null,
      question: 'Please take a photo of the place next to the house where the heat pump could stand.',
      example: 'Stand about 5 m away so the exterior wall and the ground are both visible.',
      control: { type: 'upload', accept: 'photo' },
      respondent: 'homeowner',
      state: 'open',
    },
    {
      id: 'clr-wall-distance',
      findingId: null,
      question: 'Roughly how far is that spot from the boundary with your neighbour?',
      example: 'An approximate measurement from the house wall to the fence or hedge is enough.',
      control: { type: 'number', unit: 'm' },
      respondent: 'homeowner',
      state: 'open',
    },
  ],
}
