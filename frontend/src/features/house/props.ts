import type { HouseMarker, HouseModel, MarkerTone } from './types'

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
  /** Optional: a marker shown as hovered (lifted), e.g. while its callout card is hovered. */
  hoveredId?: string | null
  /** Optional: permanent label chips beside markers (H3 homeowner style). Default off; tooltips always. */
  showLabels?: boolean
  /** Optional: draw the daylight sky panel (default true). Off when a parent provides the panel. */
  backdrop?: boolean
  /** Optional: the "Schematic · not to scale" footer and the unplaced tray (default true for hero and card). */
  footer?: boolean
}

export type Callout = { title: string; detail?: string; tag?: { tone: MarkerTone; text: string } }

export type HouseWithCalloutsProps = Omit<IsoHouseProps, 'size'> & {
  /** Text for a marker's callout card; markers without one get no card. */
  describe: (marker: HouseMarker) => Callout | null
  maxCallouts?: number
}
