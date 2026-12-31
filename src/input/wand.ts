import { direction, marchAngle } from '../facing.ts'
import type { Point } from '../world.ts'

export type WizardPose = Point & {
  facing: number
  frame: number
  strideTips?: readonly (readonly [number, number])[]
  castPhase?: number
}

export const heading = (dx: number, dy: number) => direction(Math.atan2(dy, dx))

// A tap finishes one gesture. A held brush repeats even when no troop changes.
export function createWand() {
  let target: Point | undefined
  let angle = NaN
  let started = 0
  const release = 150, recover = 340, duration = 480

  function cast(point: Point, time: number) {
    if (!target) started = time
    target = point
  }

  function pose(base: WizardPose, time: number, held: boolean, reduced: boolean): WizardPose {
    if (!target) return base
    const age = Math.max(0, time - started)
    if (!held && age >= duration) {
      target = undefined
      angle = NaN
      return base
    }
    const phase = age % duration
    // Finish the current cycle on release, even after a long, stationary hold.
    if (held && age >= duration) started = time - phase
    const castPhase = phase >= release && phase < recover ? (phase - release) / (recover - release) : undefined
    if (base.strideTips) {
      angle = NaN
      return castPhase === undefined ? base : { ...base, castPhase }
    }
    const frame = reduced ? 4
      : phase < 50 ? 3
      : phase < 110 ? 10
      : phase < release ? 5
      : phase < 230 ? 4
      : phase < recover ? 11 : 12
    const dx = target.x - base.x, dy = target.y - base.y
    if (dx || dy) angle = marchAngle(angle, dx, dy)
    return { ...base, facing: Number.isNaN(angle) ? base.facing : direction(angle), frame, castPhase }
  }
  return { cast, pose }
}
