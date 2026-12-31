import { tile, troopFrames } from './troop.ts'
import { gateY, wallTile } from './rampart.ts'

export const archerY = gateY + wallTile
export const arrowY = archerY + troopFrames * tile
export const arrowSize = 16
