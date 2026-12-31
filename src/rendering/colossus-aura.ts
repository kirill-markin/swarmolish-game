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
    const size = Math.round(124 + 8 * Math.sin(tick / 13))
    labels.push(Math.round(x - size / 2), Math.round(feet - size / 2), sigilX.presence, -abilityY,
      size, size, sigilSize, sigilSize)
    // Motes rise from the halo to the hovering Judge.
    for (let i = 0; i < 3; i++) {
      const t = (tick / 27 + i / 3) % 1
      const dx = Math.cos(tick / 10 + i * 2) * 38 * (1 - t)
      const width = Math.round(7 + Math.sin(t * Math.PI) * 7)
      labels.push(Math.round(x + dx - width / 2), Math.round(feet - elevation * t - width / 2),
        sigilX.star, -abilityY, width, width, sigilSize, sigilSize)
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
