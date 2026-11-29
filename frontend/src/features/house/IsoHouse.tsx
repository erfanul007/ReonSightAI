// The one house renderer (D35): an isometric SVG built from a HouseModel, with accessible HTML markers on top.
import { IsoHouseView } from './IsoHouseView'
import type { IsoHouseProps } from './props'

export type { IsoHouseProps, Callout, HouseWithCalloutsProps } from './props'
export { HouseWithCallouts } from './HouseWithCallouts'

export function IsoHouse(props: IsoHouseProps) {
  return <IsoHouseView {...props} />
}
