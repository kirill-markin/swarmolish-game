import type { BattleInput } from './battle-input.ts'
import type { Point, Shell } from '../world.ts'
import type { createGrid } from './grid.ts'
import type { TowerMagic } from './site-tactics.ts'
import type { BorderDefense } from './border-defense.ts'

const noTroops: readonly number[] = []

export function createBattery(level: BattleInput, grid: ReturnType<typeof createGrid>, towerMagic: TowerMagic,
  blast: (point: Point, radius: number, damage: number) => void,
  lava: (site: number, tick: number, point: Point, radius: number) => void, border: BorderDefense) {
  const batteries = level.towers.map((_, i) => level.towerRules[i].bombard)
  const ready = level.towers.map(() => 0)
  const shells: Shell[] = []

  function advance(tick: number, hp: readonly number[], units: Float32Array) {
    const magic = towerMagic()
    let count = 0
    for (const shot of shells) {
      const { tower, impact, x, y } = shot
      const origin = level.towers[tower]
      const bombard = batteries[tower]!
      if (tick <= impact) {
        const t = 1 - (impact - tick) / bombard.flightTicks
        if (magic?.frozen({ x: origin.x + t * (x - origin.x), y: origin.y + t * (y - origin.y) })) {
          shells[count++] = { ...shot, impact: impact + 1 }
          continue
        }
        if (tick === impact) {
          if (magic?.intercept(origin, shot)) continue
          blast(shot, bombard.blastRadius, bombard.damage)
          const site = level.buildings.length + tower
          if (level.sites[site].tactic === 'magma') lava(site, tick, { x, y }, bombard.blastRadius)
        }
      }
      // Retain landed shells for the impact animation, even after the tower falls.
      if (tick - impact < 6) shells[count++] = shot
    }
    shells.length = count

    for (let tower = 0; tower < ready.length; tower++) {
      const bombard = batteries[tower]
      if (!bombard || !hp[level.buildings.length + tower]) continue
      if (magic?.frozen(level.towers[tower])) {
        ready[tower]++
        continue
      }
      if (tick < ready[tower]) continue
      const { x, y } = level.towers[tower]
      let target = -1
      let nearest = Infinity
      for (const i of level.town ? noTroops : grid.within(units, x, y, bombard.range)) {
        if (grid.inAir(i)) continue
        const d = (units[i] - x) ** 2 + (units[i + 1] - y) ** 2
        if (d < nearest) {
          target = i
          nearest = d
        }
      }
      if (target < 0) {
        const guard = border.active && border.nearest(x, y, bombard.range, false)
        if (guard) {
          shells.push({ tower, x: guard.x, y: guard.y, impact: tick + bombard.flightTicks })
          ready[tower] = tick + bombard.reloadTicks
          continue
        }
        ready[tower] = tick + 4
        continue
      }
      shells.push({ tower, x: units[target], y: units[target + 1], impact: tick + bombard.flightTicks })
      ready[tower] = tick + bombard.reloadTicks
    }
  }
  function suppress(target: number, until: number) {
    const tower = target - level.buildings.length
    if (!batteries[tower] || ready[tower] >= until) return false
    ready[tower] = until
    return true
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
  return { advance, shells, suppress, save, restore }
}
