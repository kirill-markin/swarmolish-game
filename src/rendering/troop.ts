import { idlePose } from './idle.ts'

export { direction, directions } from '../facing.ts'
export const tile = 32
export const standFrame = 8
export const troopFrames = 12
export const castleY = troopFrames * tile

export function idleFrame(x: number, y: number, ticks: number): number {
  return standFrame + idlePose(x, y, ticks)
}
