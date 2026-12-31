import { direction, marchAngle } from '../facing.ts'
import type { Point } from '../world.ts'

export type WizardPose = Point & { facing: number, frame: number, castPhase: number }

export const heading = (dx: number, dy: number) => direction(Math.atan2(dy, dx))

// A tap finishes one gesture. A held brush repeats even when no troop changes.
export function createWand() {
  let target: Point | undefined
  let angle = NaN
  let started = -Infinity
  const duration = 320, raise = 105

  function cast(point: Point, time: number) {
    target = point
    if (time - started >= duration) started = time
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
    const castPhase = Math.max(0, phase - raise) / (duration - raise)
    const frame = reduced ? 4
      : phase < raise ? (phase < raise / 2 ? 3 : 10)
      : castPhase < .5 ? 4 : 11
    const dx = target.x - base.x, dy = target.y - base.y
    if (dx || dy) angle = marchAngle(angle, dx, dy)
    return { ...base, facing: Number.isNaN(angle) ? base.facing : direction(angle), frame, castPhase }
  }
  return { cast, pose }
}
