import { isVictory, stepMs, stride } from '../world-core.ts'
import type { Point, Site } from '../world.ts'
import { distanceToSegmentSquared } from '../terrain.ts'
import type { BattleInput } from './battle-input.ts'
import type { District } from './civilians.ts'
import type { createGrid } from './grid.ts'
import type { createGuards, GuardActions } from './guards.ts'
import { idleRadius } from './idle.ts'
import { noTarget } from './powers.ts'
import { foreignPost } from './skirmish.ts'
import { repairInterval } from './support-rules.ts'
import type { Barriers } from './enclosures.ts'

export { resolveDamage, resolveGarrisonDamage } from '../content/matchups.ts'
export { demolitionSlot, swapArmySlot } from '../content/army-slots.ts'
export { deathCooldowns, loseDemolition, recovering } from './demolition-cooldown.ts'
export { indexPresence } from '../town-presence.ts'
export { createSpecialists } from './specialists.ts'
export { createCivilians } from './civilians.ts'
export { createColossi, lordAdvance, turnLord } from './colossi.ts'
export { createBarriers } from './enclosures.ts'
export { createDefenseRoutes } from './siege.ts'
export { createFormations } from './formations.ts'
export { createPerimeter } from './perimeter.ts'
export { advanceGuards, createGuards } from './guards.ts'
export { createBattery } from './bombard.ts'
export { borderDefense } from './border-defense.ts'
export { repairBuildings, healGuards } from './defense-support.ts'
export { castSpell, advanceWorldMagic, visibleFields } from './world-magic.ts'
export { createMagic } from './spell-effects.ts'
export { harvestDeaths, phoenixRadius, phoenixWard, reviveWizard, recoverWizard } from './wizard-passives.ts'
export { createSiteTactics } from './site-tactics.ts'
export { battleRegion, settleArmy } from './battle-region.ts'
export { battleSaves, strikeGuards, swallowShots } from './worker-save.ts'
export { createArchery } from './archery.ts'
export { saveBattle, resumeBattle, dismissSaved, savedCount } from './resume-battle.ts'

const unguardedRange = 96
const quietTicks = Math.round(120_000 / stepMs)

export function createAlarm(level: BattleInput, buildings: readonly Site[], hp: number[], barriers: Barriers,
  state: ReturnType<typeof createGuards>, grid: ReturnType<typeof createGrid>, retire: (index: number) => void) {
  const ranges = level.sites.map(({ radius, garrison }, i) =>
    Math.max(garrison?.range ?? radius + unguardedRange, level.towerRules[i - level.buildings.length]?.bombard?.range ?? 0))
  const { hp: wallHp, sections } = barriers
  const wallRanges = sections.map(w => (w.ring === 'city' ? level.cityWall : level.rampart)?.garrison?.range ?? unguardedRange)
  const reach = Math.max(0, ...wallRanges)
  let wartime = false
  let changedAt: number | undefined
  let lastHostility = -1
  let onAttempt: ((outcome: 'started' | 'retreat') => void) | undefined

  function alert(tick: number) {
    lastHostility = tick
    if (wartime) return
    wartime = true
    changedAt = tick
    barriers.updateGates(true)
    state.mobilize(tick)
    onAttempt?.('started')
  }

  function peace(tick: number) {
    if (!wartime) return
    wartime = false
    changedAt = tick
    state.dismiss(retire)
    barriers.updateGates(false)
  }

  // The pursuit radius extends well beyond the settlement's actual defenses.
  function threatened(near: (point: Point, range: number, edge?: 'body') => boolean) {
    for (let i = 0; i < hp.length; i++) {
      if (hp[i] && near(buildings[i], ranges[i])) return true
    }
    for (const i of state.active) {
      const guard = state.guards[i]
      const range = level.unitSpecs.settlement[i].behavior.aggro
      const home = level.guards[i]
      if (guard.hp && (near(home, range, 'body') || near(guard, range, 'body'))) return true
    }
    return false
  }

  function arrive(tick: number, x: number, y: number, radius: number) {
    if (lastHostility === tick) return false
    const danger = threatened((p, range, edge) => (x - p.x) ** 2 + (y - p.y) ** 2 <= (edge ? range + radius : range) ** 2)
      || barriers.threatened(x, y, reach, wallRanges)
    if (danger) alert(tick)
    return danger
  }

  function nearWalls(units: Float32Array, count: number) {
    if (count < sections.length) {
      for (let i = 0; i < count * stride; i += stride) {
        if (barriers.threatened(units[i], units[i + 1], reach, wallRanges)) return true
      }
      return false
    }
    return sections.some((wall, i) => wallHp[i] && grid.within(units, wall.x, wall.y, wallRanges[i]).length)
  }

  function advance(tick: number, units: Float32Array, count: number, actions: GuardActions, neighbors: readonly District[]): 'victory' | undefined {
    if (count && lastHostility !== tick && (threatened((p, range, edge) => grid.within(units, p.x, p.y, range, edge).length > 0)
      || nearWalls(units, count))) alert(tick)
    if (wartime && tick - lastHostility >= quietTicks) {
      peace(tick)
      // Dismissing the last recruits can itself win the settlement.
      if (isVictory({ hp, guards: state.guards })) return 'victory'
      returnGuards(level, state, grid, units, actions, neighbors)
      onAttempt?.('retreat')
      return
    }
    if (wartime) {
      barriers.updateGates(true)
    } else if (changedAt !== undefined && (tick - changedAt) % repairInterval === 0) {
      for (let i = 0; i < hp.length; i++) hp[i] = recover(hp[i], buildings[i].maxHp)
      for (let i = 0; i < wallHp.length; i++) wallHp[i] = recover(wallHp[i], sections[i].maxHp)
    }
  }

  function save() {
    return { wartime, changedAt, lastHostility }
  }
  function restore(saved: ReturnType<typeof save>) {
    wartime = saved.wartime
    changedAt = saved.changedAt
    lastHostility = saved.lastHostility
  }
  function observeAttempts(observer: NonNullable<typeof onAttempt>) {
    onAttempt = observer
  }
  return { alert, arrive, advance, peace, save, restore, observeAttempts,
    get wartime() { return wartime }, get changedAt() { return changedAt } }
}

// Try the post first, then nearby spots in order of distance. A fully occupied
// post leaves the guard on its normal return route until space opens up.
const postOffsets = Array.from({ length: 81 }, (_, i) => ({ x: i % 9 - 4, y: Math.floor(i / 9) - 4 }))
  .sort((a, b) => a.x ** 2 + a.y ** 2 - b.x ** 2 - b.y ** 2)

function returnGuards(level: BattleInput, state: ReturnType<typeof createGuards>, grid: ReturnType<typeof createGrid>,
  units: Float32Array, actions: GuardActions, neighbors: readonly District[]): void {
  for (const k of state.active) {
    const guard = state.guards[k], home = level.guards[k]
    if (!guard.hp || home.reserveFor !== undefined || guard.guardianHunt) continue
    const { patrol } = home
    const end = state.patrolEnds[k]
    const goal = patrol ? patrol[end] : home
    const from = patrol ? patrol[(end + patrol.length - 1) % patrol.length] : home
    if (distanceToSegmentSquared(guard, from, goal) <= idleRadius ** 2 && actions.visible(guard, goal.x, goal.y)) continue
    const { body, art } = level.unitSpecs.settlement[k]
    const size = body.radius
    for (const offset of postOffsets) {
      const x = goal.x + offset.x * size, y = goal.y + offset.y * size
      if (art !== 'legendary' && (!actions.land(x, y, size, guard) || state.blockedExit(x, y, size)
        || grid.blocker(units, x, y, -1, size) >= 0 || state.occupiedByNeighbor(neighbors, { x, y }, size)
        || ((offset.x || offset.y) && !actions.clearMarch(goal.x, goal.y, { x, y }, size)))) continue
      state.moveGuard(k, x, y)
      if (art !== 'legendary') delete guard.airborne
      guard.facing = state.postFacing[k] ?? guard.facing
      guard.idleTicks = 0
      guard.runPhase = guard.attackTick = -1
      delete guard.rest
      state.backing[k] = state.turnTicks[k] = state.restUntil[k] = 0
      state.marchFacing[k] = NaN
      state.locked[k] = noTarget
      const cycle = state.mixedPowers.get(k)
      if (cycle) cycle.searched = false
      state.opponents.delete(foreignPost + k)
      state.formations?.remove(k)
      state.landings[k] = state.activities[k] = undefined
      break
    }
  }
}

function recover(hp: number, maxHp: number) {
  return hp && Math.min(maxHp, hp + Math.ceil(maxHp / 100))
}
