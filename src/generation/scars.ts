import type { LegendarySpell } from '../content/spells.ts'
import type { Point } from '../world.ts'

export type Scar = Readonly<Point & { spell: LegendarySpell, radius: number, reserveGrowth?: true }>

export function validScars(value: unknown): value is readonly Scar[] {
  return Array.isArray(value) && value.every(s => s && (s.reserveGrowth === undefined || s.reserveGrowth === true) && Number.isFinite(s.x) && Number.isFinite(s.y)
    && Math.abs(s.x) <= 200000 && Math.abs(s.y) <= 200000 && Number.isFinite(s.radius) && s.radius > 0 && s.radius <= 20000
    && (s.spell === 'armageddon' || s.spell === 'blackHole' || s.spell === 'cataclysm' || s.spell === 'moonfall'))
}

export function hitBy(scar: Scar, x: number, y: number) {
  return (x - scar.x) ** 2 + (y - scar.y) ** 2 <= scar.radius ** 2
}

export function touches({ x, y, radius }: Point & { radius: number }, left: number, top: number, right: number, bottom: number) {
  return Math.max(0, left - x, x - right) ** 2 + Math.max(0, top - y, y - bottom) ** 2 <= radius ** 2
}
