import { directions, marchAngle as desiredAngle } from '../facing.ts'

const sector = 2 * Math.PI / directions
const turnTicks = 3
const maxTurn = 2

function signedSectors(angle: number): number {
  const half = directions / 2
  return (Math.round(angle / sector) + directions + half) % directions - half
}

export function marchAngle(previous: number, dx: number, dy: number, turns: Int8Array, index: number): number {
  const desired = desiredAngle(previous, dx, dy)
  if (Number.isNaN(previous) || desired === previous) {
    turns[index] = 0
    return desired
  }
  const offset = signedSectors(desired - previous)
  const side = Math.sign(offset)
  // The sign records which way to turn, the magnitude counts consecutive steps.
  const intent = turns[index] * side > 0 ? turns[index] + side : side
  if (Math.abs(intent) < turnTicks) {
    turns[index] = intent
    return previous
  }
  turns[index] = 0
  return Math.abs(offset) <= maxTurn ? desired : signedSectors(previous + side * maxTurn * sector) * sector
}
