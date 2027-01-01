import { archer, faction } from '../content/creatures.ts'
import { bolt } from '../content/buildings.ts'
import { bombard } from '../content/bombard.ts'
import { deflectionTicks, effectTicks, projection, type GameSnapshot, type View } from '../world.ts'
import { fireArrow, fireTile, pulse, pulseTile } from './abilities.ts'
import { arrowSize, arrowY, shotDirection } from './archer.ts'
import { shellX, towerY } from './bombard.ts'
import { depthMargin, exposed, neutral, untinted } from './frame.ts'
import { castX, castY } from './lighting.ts'
import { boulderX, spineX, spineSize } from './magic-tiles.ts'
import { shade, type Shadow } from './shadows.ts'
import { abilityY, boltTiles } from './sheet.ts'
import type { Site } from './site-art.ts'
import type { DisasterFrame } from './disaster-frame.ts'

type Actor = (x: number, y: number, u: number, v: number, w: number, h: number, feet: number, style?: number, depth?: number) => void
type Cast = (x: number, y: number, shadow: Shadow, feet: number) => void

export function drawProjectiles(view: View, now: DisasterFrame, towers: readonly Site[], alpha: number, reduced: boolean,
  cast: Cast, actor: Actor) {
  for (const shot of now.arrows) {
    const t = 1 - (shot.impact - now.tick - alpha) / (shot.flightTicks ?? archer.attacks[0].flightTicks)
    const dx = shot.toX - shot.x, dy = (shot.toY - shot.y) * projection
    const stone = shot.projectile === 'boulder'
    const arc = stone ? 240 : Math.min(60, Math.hypot(dx, shot.toY - shot.y))
    const pulled = now.pulled?.get(shot)
    const x = view.cx + (pulled?.x ?? shot.x + dx * t)
    const groundY = view.cy + (pulled ? pulled.y * projection : shot.y * projection + dy * t)
    const sourceElevation = shot.sourceElevation ?? 0
    const lift = (shot.elevation ?? 0) - sourceElevation
    const height = 9 + sourceElevation + lift * t + arc * t * (1 - t)
    cast(Math.round(x) + castX(height), Math.round(groundY) + castY(height),
      stone ? (shot.flaming ? shade.shell : shade.rock) : shade.arrows[shotDirection(dx, dy)], Math.round(groundY))
    const dir = shotDirection(dx, dy - lift + arc * (2 * t - 1))
    if (stone) {
      actor(Math.round(x) - 10, Math.round(groundY - height) - 10, shot.flaming ? shellX : boulderX,
        shot.flaming ? towerY : abilityY, 20, 20, groundY, shot.faction)
    } else if (shot.projectile === 'spine') {
      actor(Math.round(x) - spineSize / 2, Math.round(groundY - height) - spineSize / 2,
        spineX + dir * spineSize, abilityY, spineSize, spineSize, groundY, shot.faction)
    } else if (shot.flaming) {
      const frame = reduced ? 0 : now.tick % fireArrow.frames
      const { u, v } = fireTile(dir, frame)
      const size = fireArrow.size
      actor(Math.round(x) - size / 2, Math.round(groundY - height) - size / 2, u, abilityY + v, size, size, groundY)
    } else {
      actor(Math.round(x) - 8, Math.round(groundY - height) - 8, dir * arrowSize, arrowY, arrowSize, arrowSize, groundY, shot.faction)
    }
  }
  for (const shot of now.bolts) {
    const t = 1 - (shot.impact - now.tick - alpha) / bolt.flightTicks
    const dx = shot.toX - shot.x, dy = (shot.toY - shot.y) * projection
    const pulled = now.pulled?.get(shot)
    const x = view.cx + (pulled?.x ?? shot.x + dx * t)
    const groundY = view.cy + (pulled ? pulled.y * projection : shot.y * projection + dy * t)
    const arc = Math.min(40, Math.hypot(dx, shot.toY - shot.y) / 2)
    const arrival = 6 + (shot.elevation ?? 0)
    const height = shot.height * (1 - t) + arrival * t + arc * t * (1 - t)
    const fall = shot.height - arrival - arc * (1 - 2 * t)
    cast(Math.round(x) + castX(height), Math.round(groundY) + castY(height), shade.arrows[shotDirection(dx, dy)], Math.round(groundY))
    const { u, v, size } = boltTiles
    actor(Math.round(x) - size / 2, Math.round(groundY - height) - size / 2, u + shotDirection(dx, dy + fall) * size, v,
      size, size, groundY, faction.enemy)
  }
  for (const shot of now.shells) {
    const origin = towers[shot.tower]
    const x = view.cx + shot.x, y = view.cy + shot.y * projection
    const age = now.tick - shot.impact
    if (age >= 0) continue
    const t = 1 + (age + alpha) / bombard.flightTicks
    const pulled = now.pulled?.get(shot)
    const px = pulled ? view.cx + pulled.x : origin.x + (x - origin.x) * t
    const groundY = pulled ? view.cy + pulled.y * projection : origin.y + (y - origin.y) * t
    const height = (60 + 144 * t) * (1 - t)
    cast(Math.round(px) + castX(height), Math.round(groundY) + castY(height), shade.shell, Math.round(groundY))
    actor(Math.round(px) - 10, Math.round(groundY - height) - 10, shellX, towerY, 20, 20, groundY, faction.enemy)
  }
}

export function drawPulses(view: View, now: GameSnapshot, alpha: number, extraTicks: number, reduced: boolean,
  effects: boolean, snap: (value: number) => number, actor: Actor) {
  for (const effect of now.effects) {
    if (effect.kind === 'phoenix' || effect.kind === 'bloodSacrifice' || effect.kind === 'soulHarvest') continue
    const age = now.tick - effect.tick + extraTicks
    if (age >= effectTicks) continue
    const frame = reduced ? 1 : Math.floor(age * pulse.frames / effectTicks)
    const { u, v } = pulseTile(effect.kind, frame)
    const x = snap(view.cx + effect.x), y = view.cy + effect.y * projection
    const mark = effect.kind === 'expose'
    actor(x - pulse.size / 2, snap(y) - pulse.feet - (mark ? 12 : 0), u, abilityY + v, pulse.size, pulse.size, y, mark ? exposed : untinted,
      mark || effect.kind === 'rush' || effect.kind === 'cover' || effect.kind === 'disrupt' ? view.h + depthMargin : undefined)
  }
  const blocked = pulseTile('shields', 1)
  for (const hit of now.deflections ?? []) {
    const elapsed = now.tick + extraTicks - hit.tick
    if (elapsed >= deflectionTicks) continue
    const x = view.cx + hit.x, y = view.cy + hit.y * projection
    const elevation = hit.elevation ?? 0
    actor(Math.round(x) - pulse.size / 2, Math.round(y) - elevation - pulse.feet, blocked.u, abilityY + blocked.v, pulse.size, pulse.size, y, neutral)
    const age = elapsed + alpha
    if (!effects || reduced || hit.ricochet === undefined || age >= deflectionTicks) continue
    const dx = Math.cos(hit.ricochet), dy = Math.sin(hit.ricochet) * projection
    const feet = y + 2 * age * dy
    const lift = 9 + 3 * age * (1 - age / deflectionTicks)
    const u = shotDirection(2 * dx, 2 * dy - 3 * (1 - 2 * age / deflectionTicks)) * arrowSize
    actor(Math.round(x + 2 * age * dx) - 8, Math.round(feet - elevation - lift) - 8, u, arrowY, arrowSize, arrowSize, feet)
  }
}
