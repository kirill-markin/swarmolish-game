import type { BattleInput } from './battle-input.ts'
import { radius } from '../world-core.ts'
import type { Shell } from '../world.ts'
import type { createGrid } from './grid.ts'

export function createBattery(level: BattleInput, grid: ReturnType<typeof createGrid>, blast: (x: number, y: number) => void) {
  const batteries = level.towerRules.map(rule => rule.bombard)
  const ready = level.towers.map(() => 0)
  const shells: Shell[] = []

  function advance(tick: number, hp: readonly number[], units: Float32Array, hurt: (i: number, damage: number) => void) {
    for (const shot of shells) {
      if (shot.impact !== tick) continue
      blast(shot.x, shot.y)
      const bombard = batteries[shot.tower]!
      const victims = grid.within(units, shot.x, shot.y, bombard.blastRadius - radius, 'body')
      victims.sort((a, b) => b - a)
      for (const i of victims) if (!grid.inAir(i)) hurt(i, bombard.damage)
    }
    // Keep landed shells for the impact animation, including after the tower falls.
    while (shells.length && tick - shells[0].impact >= 6) shells.shift()

    for (let tower = 0; tower < ready.length; tower++) {
      const bombard = batteries[tower]
      if (!bombard || tick < ready[tower] || !hp[level.buildings.length + tower]) continue
      const { x, y } = level.towers[tower]
      let target = -1
      let nearest = Infinity
      for (const i of grid.within(units, x, y, bombard.range)) {
        if (grid.inAir(i)) continue
        const d = (units[i] - x) ** 2 + (units[i + 1] - y) ** 2
        if (d >= bombard.minRange ** 2 && d < nearest) {
          target = i
          nearest = d
        }
      }
      if (target < 0) {
        ready[tower] = tick + 4
        continue
      }
      shells.push({ tower, x: units[target], y: units[target + 1], impact: tick + bombard.flightTicks })
      ready[tower] = tick + bombard.reloadTicks
    }
  }
  function save() {
    return { ready: ready.slice(), shells: shells.slice() }
  }
  function restore(saved: ReturnType<typeof save>) {
    if (saved.ready.length !== ready.length || saved.shells.some(shot => !batteries[shot.tower])) {
      throw new RangeError('Saved bombard towers do not match this settlement.')
    }
    for (const [i, tick] of saved.ready.entries()) ready[i] = tick
    for (const shot of saved.shells) shells.push(shot)
  }
  return { advance, shells, save, restore }
}
