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
