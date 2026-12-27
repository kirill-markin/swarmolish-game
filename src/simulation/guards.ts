import { keepOverhang, projection, radius, type GuardSnapshot, type Level } from '../world.ts'
import type { createGrid } from './grid.ts'

export const turns = [0, 0.45, -0.45, 0.9, -0.9, 1.3, -1.3, 1.47, -1.47].map(angle => [Math.cos(angle), Math.sin(angle)])

export function createGuards(level: Level) {
  return level.guards.map(({ x, y, creature }) => ({
    x, y, hp: creature.body.maxHp, facing: Math.PI / 2, runPhase: -1, attackTick: -1, idleTicks: 0,
  }))
}

export function advanceGuards(
  level: Level, guards: ReturnType<typeof createGuards>, units: Float32Array,
  grid: ReturnType<typeof createGrid>,
  clearOfEnemies: (x: number, y: number, size: number, self: GuardSnapshot) => boolean,
  visible: (from: GuardSnapshot, x: number, y: number) => boolean,
  hurt: (i: number, damage: number) => void,
): void {
  for (let k = 0; k < guards.length; k++) {
    const g = guards[k]
    if (!g.hp) continue
    const home = level.guards[k]
    const { body, behavior, appearance, attacks: [attack] } = home.creature
    if (g.attackTick >= 0) {
      g.attackTick++
      if (g.attackTick === attack.impactTick) {
        // Removing from the tail first keeps every remaining offset valid after swaps.
        const victims = grid.within(units, g.x, g.y, attack.areaRadius)
        victims.sort((a, b) => b - a)
        for (const i of victims) {
          if (visible(g, units[i], units[i + 1])) hurt(i, attack.damage)
        }
      }
      if (g.attackTick < attack.ticks) continue
      g.attackTick = -1
    }

    let target = -1
    let best = Infinity
    for (const i of grid.within(units, home.x, home.y, behavior.aggro)) {
      const dx = units[i] - g.x
      const dy = units[i + 1] - g.y
      const squared = dx * dx + dy * dy
      if (squared < best && visible(g, units[i], units[i + 1])) {
        target = i
        best = squared
      }
    }
    const tx = (target < 0 ? home.x : units[target]) - g.x
    const ty = (target < 0 ? home.y : units[target + 1]) - g.y
    const distance = Math.hypot(tx, ty)
    const phase = g.runPhase
    g.runPhase = -1
    g.idleTicks++
    if (!distance) continue
    if (target >= 0 && distance <= body.radius + radius + attack.trigger) {
      g.facing = Math.atan2(ty, tx)
      g.idleTicks = 0
      g.attackTick = 0
      continue
    }

    const step = Math.min(body.speed, distance)
    const dx = tx * (step / distance)
    const dy = ty * (step / distance)
    // Keep room for a surrounding rank and the sprite above its feet at any viewport size.
    const edge = body.radius + 2 * radius
    const top = Math.max(edge, (appearance.height + 16 - keepOverhang) / projection)
    for (const [cos, sin] of turns) {
      const x = g.x + dx * cos - dy * sin
      const y = g.y + dy * cos + dx * sin
      if (Math.abs(x) > level.width / 2 - edge || y < top - level.height / 2 || y > level.height / 2 - edge) continue
      if (Math.hypot(x - home.x, y - home.y) > behavior.leash) continue
      if (!clearOfEnemies(x, y, body.radius, g)) continue
      const contact = body.radius + radius
      if (grid.within(units, x, y, contact).length) continue
      g.facing = Math.atan2(y - g.y, x - g.x)
      g.idleTicks = 0
      g.runPhase = (Math.max(phase, 0) + step) % 12
      g.x = x
      g.y = y
      break
    }
  }
}
