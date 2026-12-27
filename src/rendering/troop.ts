import { infantry } from '../content/creatures.ts'
import { idlePose } from './idle.ts'

export const directions = 16
export const tile = 32
export const troopFrames = 12
export const castleY = troopFrames * tile

export function infantryAttackFrame(swing: number): number {
  return swing < 4 ? 4 : swing < infantry.attacks[0].impactTick ? 5 : swing < 10 ? 6 : swing < 14 ? 7 : 0
}

export function movementFrame(x: number, y: number, phase: number, tick: number): number {
  if (phase >= 0) return Math.floor(phase / 3)
  const pose = idlePose(x, y, tick + phase)
  return pose ? 7 + pose : 0
}
