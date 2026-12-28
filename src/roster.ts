import type { Race } from './content/races.ts'
import { unitFor, type UnitId } from './content/units.ts'
import { archerY } from './rendering/archer.ts'
import { armor, headFrame } from './rendering/guard.ts'
import { directions } from './rendering/troop.ts'
import { stepMs } from './world.ts'

export function secondsLeft(ticks: number): number {
  return Math.max(0, Math.ceil(ticks * stepMs / 1000))
}

export function recruitDescription(race: Race, id: UnitId) {
  const { name, job, spawnCooldownTicks } = unitFor(race, id)
  const cooldown = secondsLeft(spawnCooldownTicks)
  return { name, effect: cooldown ? `${job} ${cooldown}s summon cooldown.` : job }
}

export function portrait(sheet: HTMLCanvasElement, race: Race, id: UnitId) {
  const { appearance, powers: [power] } = unitFor(race, id)
  const icon = document.createElement('canvas')
  icon.width = icon.height = 24
  icon.setAttribute('aria-hidden', 'true')
  const ctx = icon.getContext('2d')!
  if (appearance.kind === 'armoredGuard') {
    const direction = 3
    const width = 30
    const scale = width / armor.width
    const top = 22 - armor.feet * scale
    const { x, y, u, v, size } = headFrame(direction * 2 * Math.PI / directions, 0, appearance.tier, directions)
    ctx.drawImage(sheet, armor.u + direction * armor.width, 0, armor.width, armor.height, -3, top, width, armor.height * scale)
    ctx.drawImage(sheet, u, v, size, size, 12 + x * scale, 22 + y * scale, size * scale, size * scale)
  } else {
    const frame = power.shape === 'arrow' ? archerY + 5 * 32 : 0
    ctx.drawImage(sheet, 37, frame + 1, 24, 24, 0, 0, 24, 24)
  }
  return icon
}
