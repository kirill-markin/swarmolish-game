import type { Point } from './world.ts'

export const wizardStart: Point = { x: 0, y: -480 }
export const wizardRadius = 3072

export function inWizardRange(wizard: Point, point: Point): boolean {
  return (point.x - wizard.x) ** 2 + (point.y - wizard.y) ** 2 <= wizardRadius ** 2
}
