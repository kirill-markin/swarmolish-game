import { idlePose } from './idle.ts'

export const directions = 16
export const tile = 32
export const troopFrames = 12
export const castleY = troopFrames * tile

export function direction(angle: number) {
  return (Math.round(angle * directions / (2 * Math.PI)) + directions) % directions
}

export function idleFrame(x: number, y: number, ticks: number): number {
  const pose = idlePose(x, y, ticks)
  return pose ? 7 + pose : 0
}

export function movementFrame(x: number, y: number, phase: number, tick: number): number {
  if (phase >= 0) return Math.floor(phase / 3)
  return idleFrame(x, y, tick + phase)
}
