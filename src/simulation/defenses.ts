import { stepMs } from '../world-core.ts'
import type { Point, Site } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { createGrid } from './grid.ts'
import type { createGuards } from './guards.ts'
import { repairInterval } from './support-rules.ts'

export { createSiege } from './siege.ts'
export { advanceGuards, createGuards, withRecruitSlots } from './guards.ts'
export { createBattery } from './bombard.ts'
export { battleSupportingTower, repairBuildings, healGuards } from './defense-support.ts'
export { createSiteTactics } from './site-tactics.ts'
export { battleRegion } from './battle-region.ts'
export { createArchery } from './archery.ts'

const unguardedRange = 96
const quietTicks = Math.round(120_000 / stepMs)

export function createAlarm(level: BattleInput, buildings: readonly Site[], hp: number[], wallHp: number[],
  state: ReturnType<typeof createGuards>, grid: ReturnType<typeof createGrid>, retire: (index: number) => void) {
  const ranges = level.sites.map(({ radius, garrison }, i) =>
    Math.max(garrison?.range ?? radius + unguardedRange, level.towerRules[i - level.buildings.length]?.bombard?.range ?? 0))
  const { fort } = level
  let wartime = false
  let changedAt: number | undefined
  let lastHostility = -1

  function alert(tick: number) {
    lastHostility = tick
    if (wartime) return
    wartime = true
    changedAt = tick
    state.mobilize(tick)
  }

  function peace(tick: number) {
    if (!wartime) return
    wartime = false
    changedAt = tick
    state.dismiss(retire)
  }

  // The pursuit radius extends well beyond the settlement's actual defenses.
  function threatened(near: (point: Point, range: number, edge?: 'body') => boolean) {
    for (let i = 0; i < hp.length; i++) {
      if (hp[i] && near(buildings[i], ranges[i])) return true
    }
    for (let i = 0; i < wallHp.length; i++) {
      if (wallHp[i] && near(fort!.walls[i], level.rampart?.garrison?.range ?? unguardedRange)) return true
    }
    for (const i of state.active) {
      const guard = state.guards[i]
      const range = level.unitSpecs.settlement[i].behavior.aggro
      const home = level.guards[i]
      const edge = 'id' in home.creature ? 'body' : undefined
      if (guard.hp && (near(home, range, edge) || near(guard, range, edge))) return true
    }
    return false
  }

  function arrive(tick: number, x: number, y: number, radius: number) {
    if (lastHostility !== tick && threatened((p, range, edge) =>
      (x - p.x) ** 2 + (y - p.y) ** 2 <= (edge ? range + radius : range) ** 2)) alert(tick)
  }

  function advance(tick: number, units: Float32Array, count: number): 'peace' | undefined {
    if (count && lastHostility !== tick && threatened((p, range, edge) => grid.within(units, p.x, p.y, range, edge).length > 0)) alert(tick)
    if (wartime && tick - lastHostility >= quietTicks) {
      peace(tick)
      return 'peace'
    }
    if (wartime) state.deploy(tick, units)
    else if (changedAt !== undefined && (tick - changedAt) % repairInterval === 0) {
      for (let i = 0; i < hp.length; i++) hp[i] = recover(hp[i], buildings[i].maxHp)
      for (let i = 0; i < wallHp.length; i++) wallHp[i] = recover(wallHp[i], fort!.maxHp)
    }
  }

  return { alert, arrive, advance, peace, get wartime() { return wartime }, get changedAt() { return changedAt } }
}

function recover(hp: number, maxHp: number) {
  return hp && Math.min(maxHp, hp + Math.ceil(maxHp / 100))
}
