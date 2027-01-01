import { deathTicks, projection } from '../world.ts'
import { deathFrames } from './effects.ts'
import { materialize } from './summon.ts'
import { squash } from './vanish.ts'

// The instance style packs the team and equipment palette (-1 through 6) below the transform index.
export const teamCount = 8

// Width, height, horizontal shear and opacity, relative to the feet.
type Transform = readonly [number, number, number, number]

export const unitTransforms: readonly Transform[] = [
  [1, 1, 0, 1],
  ...squash.map(([width, height], frame): Transform => [width / 32, height / 32, 0, 1 - frame / squash.length]),
  ...Array.from({ length: 3 }, (_, fade): Transform => [1, 1, 0, 1 - fade / 3]),
  ...materialize.map(([width, height, , alpha]): Transform => [width, height, 0, alpha]),
  // Project the same pose from the feet onto the ground, including headgear and weapons.
  [.82, -.48 * projection, -.48, .32],
  [.72, .72, 0, 1],
  ...Array.from({ length: 6 }, (_, i): Transform => [1.06 + i * .06, 1.02 + i * .02, 0, 1]),
]

export const sentryTransform = unitTransforms.length - 7
export const mealTransform = (meals: number) => sentryTransform + Math.min(meals, 6)
export const shadowTransform = sentryTransform - 1
export const summonTransform = (frame: number) => shadowTransform - materialize.length + frame
export const eraseTransform = (frame: number) => frame + 1
export const deathTransform = (frame: number) => 1 + squash.length + Math.max(0, frame - (deathFrames - 3))

export function fallingElevation(elevation: number, age: number): number {
  return Math.round(elevation * Math.max(0, 1 - (age / (deathTicks * 2 / 3)) ** 2))
}
