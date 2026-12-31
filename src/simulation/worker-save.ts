import type { UnitSlot } from '../content/units.ts'
import { stride } from '../world-core.ts'
import { addCount } from '../kingdom-stats.ts'
import type { BuildingCondition, Point } from '../world.ts'
import type { createBattleHorde, SavedHorde, Summons } from './battle-horde.ts'
import type { BattleGround } from '../generation/world-settlements.ts'
import type { GameCommand, WorkerReply } from './worker-protocol.ts'

// Saves carry changed districts only. Restore receives the complete set from storage.
export type SimulationSave = Omit<Summons, 'changes' | 'reserved' | 'deployed'> & {
  army: number
  sites: number[]
  encounters: Map<number, SavedHorde>
  conditions: Map<number, BuildingCondition>
}

type Load = Extract<GameCommand, { type: 'load' | 'restart' }>
export type SimulationCommand = Exclude<GameCommand, Load> | (Load & { field?: BattleGround })
  | { type: 'restore', state: SimulationSave, captured: number[] }
  | { type: 'save' | 'invalidate-save' }

export type SimulationReply = WorkerReply | { type: 'saved', state: SimulationSave }

type Horde = ReturnType<typeof createBattleHorde>

export function battleSaves(defenses: typeof import('./defenses.ts'), live: Map<number, Horde>, summons: Summons) {
  let dormant = new Map<number, SavedHorde>()
  let previews = new Map<number, BuildingCondition>()
  const unchanged = new Set<number>()
  let revisions = new WeakMap<Horde, string>()

  function countSleeping(state: SavedHorde, delta: number) {
    for (let k = 0; k < state.health.length; k++) {
      if (!state.health[k]) continue
      const slot = state.units[k * stride + 5] as UnitSlot
      summons.deployed[slot] = (summons.deployed[slot] ?? 0) + delta
    }
  }

  function restore(state: SimulationSave, captured: number[]) {
    const { tick, ready, castAt, wizard, wizardLife, army } = state
    if (live.size || dormant.size) throw new Error('Cannot restore over a running battle.')
    Object.assign(summons, { tick, ready, castAt, wizard, wizardLife })
    dormant = state.encounters
    previews = state.conditions
    for (const [id, saved] of dormant) {
      countSleeping(saved, 1)
      unchanged.add(id)
    }
    // A campaign capture can commit after the last periodic snapshot.
    for (const id of captured) settle(id)
    if (army) addCount(summons.changes, 'army', army)
  }

  function forget(id: number) {
    dormant.delete(id)
    previews.delete(id)
    unchanged.delete(id)
  }

  function resume(id: number, battle: Horde) {
    const state = dormant.get(id)
    if (!state) return
    countSleeping(state, -1)
    battle.restore(state)
    if (state.cleared) battle.settle()
    if (unchanged.has(id) && !state.dismissed && state.race === battle.military.bounds.playerRace) {
      revisions.set(battle, battle.saveRevision)
    }
    forget(id)
  }

  function restart(id: number) {
    const state = dormant.get(id)
    if (!state) return
    countSleeping(state, -1)
    const count = defenses.savedCount(state)
    if (count) addCount(summons.changes, 'army', -count)
    forget(id)
  }

  function settle(id: number) {
    const state = dormant.get(id)
    if (!state || state.cleared) return
    if (!defenses.savedCount(state)) return forget(id)
    state.cleared = true
    unchanged.delete(id)
    previews.delete(id)
  }

  function dismiss(wizard?: Point) {
    let removed = 0
    for (const [id, state] of dormant) {
      const count = defenses.dismissSaved(state, wizard, summons.deployed)
      if (!count) continue
      removed += count
      unchanged.delete(id)
      if (state.cleared && !defenses.savedCount(state)) forget(id)
    }
    if (removed) addCount(summons.changes, 'army', -removed)
    return removed
  }

  function save(): SimulationSave {
    const encounters = new Map<number, SavedHorde>()
    const conditions = new Map<number, BuildingCondition>()
    const sites: number[] = []
    let army = 0
    for (const [id, state] of dormant) {
      army += defenses.savedCount(state)
      sites.push(id)
      if (unchanged.has(id)) continue
      encounters.set(id, state)
      unchanged.add(id)
      const preview = previews.get(id)
      if (preview) conditions.set(id, preview)
    }
    for (const [id, battle] of live) {
      if (!battle.touched || (battle.cleared && !battle.count)) {
        revisions.delete(battle)
        continue
      }
      army += battle.count
      sites.push(id)
      const revision = battle.saveRevision
      if (revisions.get(battle) === revision) continue
      const state = battle.save(defenses)
      encounters.set(id, state)
      revisions.set(battle, revision)
      const preview = battle.condition()
      if (preview) conditions.set(id, { ...preview, hp: state.hp })
    }
    const { tick, ready, castAt, wizard, wizardLife } = summons
    return { tick, ready, castAt, wizard, wizardLife, encounters, conditions, sites, army }
  }

  function invalidate() {
    revisions = new WeakMap()
    unchanged.clear()
  }

  return { save, restore, invalidate, resume, restart, settle, dismiss, has: (id: number) => dormant.has(id) }
}
