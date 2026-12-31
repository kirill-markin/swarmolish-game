import { footfallPhase } from '../colossus-step.ts'
import type { Race } from '../content/races.ts'
import { unit, unitFor } from '../content/units.ts'
import { projection } from '../world-core.ts'
import { debris } from './damage.ts'
import { sigilSize, sigilX } from './magic-tiles.ts'
import { abilityY, damageY } from './sheet.ts'

type Stamp = (x: number, y: number, u: number, v: number, w: number, h: number, feet: number) => void

export function drawColossusAura(race: Race, x: number, feet: number, elevation: number, phase: number,
  tick: number, labels: number[], facing: number, stamp: Stamp): void {
  if (race === 'humans') {
    if (!elevation) return
    const pulse = Math.round(3 * Math.sin(tick / 13))
    const radius = 68 + 2 * pulse
    labels.push(x - radius, Math.round(feet - radius * projection), sigilX.star, -abilityY,
      2 * radius, 2 * radius * projection, sigilSize, sigilSize)
    for (let i = -1; i <= 1; i++) {
      const height = Math.round(elevation * (i ? .66 : .95)) + pulse * i
      labels.push(x + 21 * i - 5, Math.round(feet - height), sigilX.judgment, -abilityY, 10, height, sigilSize, sigilSize)
    }
    return
  }
  if (phase < 0) return
  // Subtract the distance walked since contact so the puff stays on the planted foot.
  const age = phase % footfallPhase
  const frame = Math.floor(age * debris.frames / (footfallPhase * .8))
  if (frame >= debris.frames) return
  const side = phase < footfallPhase ? 18 : -18
  const forward = 8 - age / unitFor('demons', unit.legendary).runPhasePerUnit
  const dx = Math.cos(facing), dy = Math.sin(facing)
  const left = Math.round(x + forward * dx - side * dy) - debris.size / 2
  const top = Math.round(feet + (forward * dy + side * dx) * projection) - 28
  stamp(left, top, debris.u + frame * debris.size, damageY, debris.size, debris.size, feet)
}
