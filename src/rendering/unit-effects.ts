import { deathTicks, projection } from '../world.ts'
import { deathFrames } from './effects.ts'
import { materialize } from './summon.ts'
import { squash } from './vanish.ts'

// The instance style packs the team (-1 through 3) below the transform index.
export const teamCount = 5

// Width, height, horizontal shear and opacity, relative to the feet.
type Transform = readonly [number, number, number, number]
function fall(frame: number, side: number): Transform {
  if (frame >= 3) return [1, 1, 0, (deathFrames - frame) / 3]
  return [1, [1, .84, .60][frame], -side * frame / 14, 1]
}

export const unitTransforms: readonly Transform[] = [
  [1, 1, 0, 1],
  ...squash.map(([width, height], frame): Transform => [width / 32, height / 32, 0, 1 - frame / squash.length]),
  ...Array.from({ length: deathFrames }, (_, frame) => fall(frame, 1)),
  ...Array.from({ length: deathFrames }, (_, frame) => fall(frame, -1)),
  ...materialize.map(([width, height, , alpha]): Transform => [width, height, 0, alpha]),
  // Project the same pose from the feet onto the ground, including headgear and weapons.
  [.82, -.48 * projection, -.48, .32],
  [.72, .72, 0, 1],
]

export const sentryTransform = unitTransforms.length - 1
export const shadowTransform = sentryTransform - 1
export const summonTransform = (frame: number) => shadowTransform - materialize.length + frame
export const eraseTransform = (frame: number) => frame + 1
export const deathTransform = (frame: number, facing: number) =>
  1 + squash.length + frame + (Math.cos(facing) < 0 ? deathFrames : 0)

export function fallingElevation(elevation: number, age: number): number {
  return Math.round(elevation * Math.max(0, 1 - (age / (deathTicks * 2 / 3)) ** 2))
}
