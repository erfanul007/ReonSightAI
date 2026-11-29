import type { HouseModel } from './types'

export type IsoHouseProps = {
  model: HouseModel
  /** hero: report and site canvas · card: side panels · mini: home chips (no labels, no interaction) */
  size?: 'hero' | 'card' | 'mini'
  selectedId?: string | null
  onSelect?: (markerId: string) => void
  /** Marker IDs to ring (the risk, the one being asked about). */
  highlightIds?: string[]
  /** Greyed for a failed or stale run (X1). */
  dimmed?: boolean
  /** Reveal choreography on first mount with data (M3); skipped under reduced motion. */
  reveal?: boolean
  className?: string
}

// shortcut: placeholder until the D35 renderer lands (T2).
export function IsoHouse({ className }: IsoHouseProps) {
  return <div className={className} aria-label="Schematic house" />
}

export type Callout = { title: string; detail?: string; tag?: { tone: 'leaf' | 'coral' | 'sun' | 'sky' | 'stone'; text: string } }

export type HouseWithCalloutsProps = Omit<IsoHouseProps, 'size'> & {
  /** Text for a marker's callout card; markers without one get no card. */
  describe: (marker: import('./types').HouseMarker) => Callout | null
  maxCallouts?: number
}

// shortcut: placeholder until T2 lands. RF report hero: the house with numbered callout cards and dashed leaders.
export function HouseWithCallouts({ className }: HouseWithCalloutsProps) {
  return <div className={className} aria-label="Schematic house with callouts" />
}
