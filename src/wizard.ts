import type { Point } from './world.ts'

export const wizardStart: Point = { x: -234, y: -198 }
export const wizardGroveVersion = 25

export function openingWizard(width: number, height: number, version: number): Point {
  // On narrow screens and older checkpoints use the open edge inside the same grove.
  return width < 560 || height < 510 || height > width || version < wizardGroveVersion
    ? { x: -102, y: -90 } : wizardStart
}

export const wizardRadius = 3072

export function inWizardRange(wizard: Point, point: Point): boolean {
  return (point.x - wizard.x) ** 2 + (point.y - wizard.y) ** 2 <= wizardRadius ** 2
}
