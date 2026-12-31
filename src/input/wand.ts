import type { Point } from '../world.ts'

export type WizardPose = Point & { facing: number, frame: number, castPhase: number }

export const heading = (dx: number, dy: number) => (Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8

// A tap finishes one gesture. A held brush repeats even when no troop changes.
export function createWand() {
  let target: Point | undefined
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
      return base
    }
    const phase = age % duration
    const dx = target.x - base.x, dy = target.y - base.y
    return { ...base, facing: dx || dy ? heading(dx, dy) : base.facing,
      frame: phase < raise && !reduced ? 3 : 4, castPhase: Math.max(0, phase - raise) / (duration - raise) }
  }
  return { cast, pose }
}
