import type { HouseMarker, MarkerTone, PlacedZone } from './types'

export const ZONE_LABEL: Record<PlacedZone, string> = {
  roof: 'Roof',
  attic: 'Attic',
  living: 'Living space',
  utility_room: 'Utility room',
  basement: 'Basement',
  grid_connection: 'Grid connection',
  outside: 'Outside',
}

/** Zone phrase for sentences: "2 more in the basement". */
export const ZONE_PHRASE: Record<PlacedZone, string> = {
  roof: 'on the roof',
  attic: 'in the attic',
  living: 'in the living space',
  utility_room: 'in the utility room',
  basement: 'in the basement',
  grid_connection: 'at the grid connection',
  outside: 'outside',
}

const TONE_FALLBACK: Record<MarkerTone, string> = {
  coral: 'risk',
  sun: 'conflict',
  sky: 'waiting on someone else',
  leaf: 'existing',
  stone: 'unknown',
}

/** "conflict", "blocks planning", "proposed"… */
export const markerStatus = (m: HouseMarker) => m.status ?? (m.proposed ? 'proposed' : TONE_FALLBACK[m.tone])

/** The accessible name: "3 · Meter cabinet, conflict". */
export const markerName = (m: HouseMarker) => `${m.n} · ${m.label}, ${markerStatus(m)}`

export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Solid marker fills (existing) and dashed ghost styles (proposed). Tokens only. */
export const MARKER_SOLID: Record<MarkerTone, string> = {
  leaf: 'bg-leaf text-white',
  coral: 'bg-coral text-white',
  sun: 'bg-sun text-ink',
  sky: 'bg-sky text-white',
  stone: 'bg-stone text-ink',
}

export const MARKER_GHOST: Record<MarkerTone, string> = {
  leaf: 'border-leaf text-leaf',
  coral: 'border-coral text-coral-text',
  sun: 'border-sun text-sun-text',
  sky: 'border-sky text-sky',
  stone: 'border-stone text-muted',
}

export const TONE_DOT: Record<MarkerTone, string> = {
  leaf: 'bg-leaf',
  coral: 'bg-coral',
  sun: 'bg-sun',
  sky: 'bg-sky',
  stone: 'bg-stone',
}

/** Highlight ring colour: sun for conflicts and decisions, coral for everything else. */
export const RING: Record<MarkerTone, string> = {
  leaf: 'border-coral',
  coral: 'border-coral',
  sun: 'border-sun',
  sky: 'border-coral',
  stone: 'border-coral',
}
