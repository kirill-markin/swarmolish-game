import { deathTicks } from '../world.ts'
import { deathFrames } from './effects.ts'
import { squash } from './vanish.ts'

// Width, height, horizontal shear and opacity, relative to the feet.
type Transform = readonly [number, number, number, number]
function fall(frame: number, side: number): Transform {
  return [1, [1, .84, .60, .34, .27, .23][frame], -side * [0, 1, 2, 4, 5, 5][frame] / 14,
    Math.min(1, (deathFrames - frame) / 3)]
}

export const unitTransforms: readonly Transform[] = [
  [1, 1, 0, 1],
  ...squash.map(([width, height], frame): Transform => [width / 32, height / 32, 0, 1 - frame / squash.length]),
  ...Array.from({ length: deathFrames }, (_, frame) => fall(frame, 1)),
  ...Array.from({ length: deathFrames }, (_, frame) => fall(frame, -1)),
  // Project the same pose from the feet onto the ground, including headgear and weapons.
  [.82, -.28, -.48, .32],
]

export const shadowTransform = unitTransforms.length - 1
export const eraseTransform = (frame: number) => frame + 1
export const deathTransform = (frame: number, facing: number) =>
  1 + squash.length + frame + (Math.cos(facing) < 0 ? deathFrames : 0)

export function fallingElevation(elevation: number, age: number): number {
  return Math.round(elevation * Math.max(0, 1 - (age / (deathTicks * 2 / 3)) ** 2))
}
