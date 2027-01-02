import { loseDemolition, recovering } from './demolition-cooldown.ts'
import { demolitionSlot, swapArmySlot, type UnitSlot } from '../content/army-slots.ts'
import { resetSwappedTroops, swapSavedSlots, swapSlotKeys } from './saved-slots.ts'
import { stride } from '../world-core.ts'
import { wizardHealth } from '../wizard.ts'
import { addCount } from '../battle-counts.ts'
import type { Bolt, BuildingCondition, GameSnapshot, Level, Point, Shell } from '../world.ts'
import { arrowPosition, boltPosition, shellPosition } from '../projectile-position.ts'
import type { createBattleHorde, SavedHorde, Summons } from './battle-horde.ts'
import type { BattleGround } from '../generation/world-settlements.ts'
import type { GameCommand as BaseCommand, WorkerReply } from './worker-protocol.ts'
import { hitByAny, troopImpact, type Scar } from '../generation/scars.ts'
import { nativeTerrain, type NativeWorld } from './native-terrain.ts'
import { noTarget, type createPowers } from './powers.ts'

// Saves carry changed districts only. Restore receives the complete set from storage.
export type SimulationSave = Omit<Summons, 'changes' | 'brushErasures' | 'brush' | 'output' | 'reserved' | 'deployed' | 'onFireball' | 'onHeal' | 'presence' | 'biomeAt'> & {
  army: number
  sites: number[]
  encounters: Map<number, SavedHorde>
  conditions: Map<number, BuildingCondition>
}

type Summon = Extract<BaseCommand, { type: 'summon' }>
export type GameCommand = Exclude<BaseCommand, Summon> | (Summon & { detail?: boolean })
  | { type: 'brush-result', reply: MessagePort } | { type: 'guardian-occupancy', sites: number[] }
type Load = Extract<GameCommand, { type: 'load' | 'restart' }>
export type SimulationCommand = Exclude<GameCommand, Load> | (Load & { field?: BattleGround })
  | { type: 'restore', state: SimulationSave, captured: number[], scars?: readonly Scar[] }
  | { type: 'save' | 'invalidate-save' }

export type SimulationReply = WorkerReply | { type: 'saved', state: SimulationSave }
export type Attempt = { site: number, outcome: 'started' | 'retreat' }

type Horde = ReturnType<typeof createBattleHorde>

export function strikeGuards(impacts: readonly Scar[], home: Point, guards: readonly (Point & { hp: number })[],
  retire: (index: number) => void): boolean {
  let hit = false
  for (const [index, guard] of guards.entries()) {
    if (!guard.hp || !hitByAny(impacts, home.x + guard.x, home.y + guard.y)) continue
    guard.hp = 0
    hit = true
    retire(index)
  }
  return hit
}

export function swallowShots(impacts: readonly Scar[], tick: number, home: Point, powers: ReturnType<typeof createPowers>,
  bolts: Bolt[] | undefined, shells: Shell[] | undefined, towers: readonly Point[]): boolean {
  if (!powers.flights.size && !bolts?.length && !shells?.length) return false
  const holes = impacts.filter(scar => scar.spell === 'blackHole')
  if (!holes.length) return false
  let removed = false
  function absorb<T>(shots: T[], position: (shot: T) => Point | undefined) {
    let count = 0
    for (const shot of shots) {
      const p = position(shot)
      if (p && hitByAny(holes, home.x + p.x, home.y + p.y)) removed = true
      else shots[count++] = shot
    }
    shots.length = count
  }
  for (const [impact, batch] of powers.flights) {
    absorb(batch, shot => arrowPosition(powers.aim(shot), tick))
    if (!batch.length) powers.flights.delete(impact)
  }
  if (bolts) absorb(bolts, shot => boltPosition(shot, tick))
  if (shells) absorb(shells, shot => shot.impact > tick ? shellPosition(shot, tick, towers[shot.tower]) : undefined)
  return removed
}

// Keep the army's identities and cooldowns. Nonnegative targets belong to the demolished district.
function moveArmy(saved: SavedHorde, fresh: SavedHorde): SavedHorde {
  const { tick, nextHandle, rosterRevision, maxHp, dismissed, units, troopIds, health, handles, shields,
    targets, movement, marchFacing, turnTicks, airborne, mixedPowers, hurtUntil, summonedAt, magic, colossi, timers } = saved
  targets.fill(noTarget)
  movement.fill(0)
  for (let i = 4; i < units.length; i += stride) units[i] = -1
  for (const cycle of mixedPowers.values()) {
    cycle.searched = false
    cycle.actions.fill(noTarget)
    cycle.pursuits.fill(noTarget)
    cycle.takeoff = undefined
  }
  for (const map of Object.values(timers)) {
    for (const target of map.keys()) if (target >= 0) map.delete(target)
  }
  if (colossi) {
    fresh.colossi ??= { actors: new Map(), fields: [] }
    for (const [target, actor] of colossi.actors) if (target < 0) fresh.colossi.actors.set(target, actor)
  }
  return { ...fresh, tick, nextHandle, rosterRevision, maxHp, dismissed, units, troopIds, health, handles, shields,
    targets, movement, marchFacing, turnTicks, airborne, mixedPowers, hurtUntil, summonedAt, magic, timers }
}

export function battleSaves(defenses: typeof import('./defenses.ts'), live: Map<number, Horde>, summons: Summons, world?: NativeWorld) {
  const terrain = world && nativeTerrain(world)
  if (terrain) summons.biomeAt = terrain.biomeAt
  // Sleeping districts resolve the pending fronts at their frozen tick, before any shots land.
  const rings: Scar[] = []
  let dormant = new Map<number, SavedHorde>()
  const waiting = new Set<number>()
  const reserves = new Set<number>()
  let previews = new Map<number, BuildingCondition>()
  const unchanged = new Set<number>()
  const settled = new Set<number>()
  let revisions = new WeakMap<Horde, string>()
  const attempts: Attempt[] = []

  // Idle survivors need a district only if an enemy is close enough to draw them out.
  function watch(id: number, saved: SavedHorde) {
    const army = defenses.savedCount(saved)
    if (army && (saved.cleared || saved.town)) reserves.add(id)
    else reserves.delete(id)
    if (!saved.cleared && saved.alarm?.wartime || saved.magic?.fields.length || saved.magic?.revived.size ||
      !saved.cleared && !saved.town && (army || saved.guards?.slots.some(g => g?.hp && g.guardianHunt) || id === 0 && !saved.awaitingRaid)) waiting.add(id)
    else waiting.delete(id)
  }

  let published: { sessionId: number, regionRevision?: number, fighting: number[], wars: number[], reserves: number[] } | undefined
  function activity(frame: GameSnapshot) {
    const fighting = [...waiting]
    const idle = [...reserves]
    const wars: number[] = []
    for (const id of waiting) {
      const saved = dormant.get(id)!
      if (!saved.cleared && saved.alarm?.wartime) wars.push(id)
    }
    for (const [id, battle] of live) {
      if (battle.wartime) wars.push(id)
      if (battle.count && (battle.cleared || battle.town)) idle.push(id)
      if (battle.wartime || battle.hunt?.active || battle.magic?.active || battle.magic?.hasRevived ||
        !battle.cleared && !battle.town && (battle.count || id === 0 && battle.military.guards.length)) {
        fighting.push(id)
      }
    }
    const { sessionId, regionRevision } = frame
    const previous = published && published.sessionId === sessionId && published.regionRevision === regionRevision ? published : undefined
    if (!previous || changed(fighting, previous.fighting)) frame.fighting = fighting
    if (!previous || changed(wars, previous.wars)) frame.wars = wars
    if (!previous || changed(idle, previous.reserves)) frame.reserves = idle
    published = { sessionId, regionRevision, fighting, wars, reserves: idle }
  }

  function changed(ids: number[], reported: number[]) {
    return ids.length !== reported.length || ids.some((id, i) => reported[i] !== id)
  }

  function countSleeping(state: SavedHorde, delta: number) {
    for (let k = 0; k < state.health.length; k++) {
      if (!state.health[k]) continue
      const slot = state.units[k * stride + 5] as UnitSlot
      summons.deployed[slot] = (summons.deployed[slot] ?? 0) + delta
    }
  }

  function restore(state: SimulationSave, captured: number[], scars?: readonly Scar[]) {
    for (const scar of scars ?? []) if (scar.ring || scar.front) rings.push(troopImpact(scar))
    const { tick, ready, castAt, worldMagic, wizard, wizardLife, army, demolition } = state
    if (live.size || dormant.size) throw new Error('Cannot restore over a running battle.')
    // The legacy five-second window counted deaths that had already paid out.
    if (wizardLife?.harvest && 'until' in wizardLife.harvest) delete wizardLife.harvest
    Object.assign(summons, { tick, ready, castAt, worldMagic, wizard, wizardLife, demolition })
    dormant = state.encounters
    previews = state.conditions
    for (const [id, saved] of dormant) {
      countSleeping(saved, 1)
      watch(id, saved)
      unchanged.add(id)
    }
    // A campaign capture can commit after the last periodic snapshot.
    for (const id of captured) settle(id)
    if (army) addCount(summons.changes, 'army', army)
  }

  function forget(id: number) {
    dormant.delete(id)
    waiting.delete(id)
    reserves.delete(id)
    previews.delete(id)
    unchanged.delete(id)
  }

  function pack(id: number, battle: Horde, encounters: Map<number, SavedHorde>, conditions: Map<number, BuildingCondition>) {
    const state: SavedHorde = battle.save(defenses)
    if (rings.length) state.ringsApplied = rings.length
    encounters.set(id, state)
    if (encounters === dormant) watch(id, state)
    const preview = battle.condition()
    if (preview) conditions.set(id, { ...preview, hp: state.hp })
  }

  function compact(primary: Horde, active: readonly { battle: Horde }[]) {
    if (live.size === active.length) return
    for (const [id, battle] of live) {
      if (battle === primary || active.some(d => d.battle === battle)) continue
      if (battle.cleared) settled.add(id)
      if (battle.count || (!battle.cleared && battle.touched)) {
        pack(id, battle, dormant, previews)
        if (revisions.get(battle) === battle.saveRevision) unchanged.add(id)
      }
      live.delete(id)
    }
  }

  function resume(id: number, battle: Horde, captured = false) {
    if (battle.town) settled.delete(id)
    else battle.observeAttempts?.(outcome => {
      if (!battle.cleared) attempts.push({ site: id, outcome })
    })
    const state = dormant.get(id)
    if (!state) {
      if (!battle.town && (captured || settled.has(id))) battle.settle()
      else if (rings.length) battle.strikeDefenders(rings)
      return
    }
    countSleeping(state, -1)
    battle.restore(state)
    const applied = state.ringsApplied ?? 0
    if (!Number.isSafeInteger(applied) || applied < 0 || applied > rings.length) throw new RangeError('Invalid saved impact count.')
    if (!battle.town && (captured || state.cleared)) battle.settle()
    else if (applied < rings.length) battle.strikeDefenders(rings.slice(applied))
    if (unchanged.has(id) && !state.dismissed && applied === rings.length) {
      revisions.set(battle, battle.saveRevision)
    }
    forget(id)
  }

  function rebuild(id: number, battle: Horde, landing?: Point) {
    const life = summons.wizardLife
    const { abilities } = battle.loadout
    if (landing ? battle.town || life?.hp !== 0 || !abilities?.has('secondLife') : !battle.town) {
      throw new Error('Only Second Life can replace a town with ruins.')
    }
    const previous = live.get(id)
    const saved = previous?.count ? previous.save(defenses) : dormant.get(id)
    if (saved && defenses.savedCount(saved)) {
      const state = moveArmy(saved, battle.save(defenses))
      countSleeping(saved, -1)
      battle.restore(state)
    }
    if (landing && life) {
      battle.settle()
      settled.add(id)
      summons.wizard = landing
      life.hp = wizardHealth(abilities)
    } else settled.delete(id)
    forget(id)
  }

  function restart(id: number) {
    settled.delete(id)
    const state = dormant.get(id)
    if (!state) return
    countSleeping(state, -1)
    const count = defenses.savedCount(state)
    if (count) addCount(summons.changes, 'army', -count)
    forget(id)
  }

  function settle(id: number) {
    settled.add(id)
    const state = dormant.get(id)
    if (!state || state.cleared) return
    if (!defenses.savedCount(state)) return forget(id)
    state.cleared = true
    watch(id, state)
    unchanged.delete(id)
    previews.delete(id)
  }

  function dismiss(wizard?: Point, abilities?: Level['abilities']) {
    let removed = 0
    for (const [id, state] of dormant) {
      const count = defenses.dismissSaved(state, wizard, summons.deployed, abilities, summons.presence)
      if (!count) continue
      removed += count
      watch(id, state)
      unchanged.delete(id)
      // Peaceful towns need no snapshot once the last visiting soldier is gone.
      if (!defenses.savedCount(state) && (state.cleared || (state.town && !state.hits && !state.casualties
        && !state.alarm?.wartime && state.alarm?.changedAt === undefined && !state.magic && !state.colossi?.fields.length))) forget(id)
    }
    if (removed) addCount(summons.changes, 'army', -removed)
    return removed
  }

  function catastrophe(impacts: readonly Scar[], sites: number[]) {
    terrain?.add(impacts)
    const area = impacts.map(troopImpact)
    const fronts = area.filter(scar => scar.ring || scar.front)
    const conquered: number[] = []
    rings.push(...fronts)
    const razed = new Set(sites)
    for (const id of razed) {
      const current = live.get(id)
      const saved = dormant.get(id)
      if (!current?.town && !saved?.town && !settled.has(id) && !current?.cleared && !current?.wartime && !saved?.cleared && !saved?.alarm?.wartime) {
        attempts.push({ site: id, outcome: 'started' })
      }
    }
    const survivors: number[] = []
    const losses = new Map<UnitSlot, number>()
    let removed = 0
    // A stroke can straddle two towns. Resolve each soldier at its actual position,
    // returning survivors without a home district to open country.
    function strike(id: number) {
      const evacuate = razed.has(id)
      return (slot: UnitSlot, x: number, y: number, raised: boolean) => {
        if (hitByAny(area, x, y)) {
          removed++
          if (!raised && slot === demolitionSlot) loseDemolition(summons, summons.tick)
          losses.set(slot, (losses.get(slot) ?? 0) + 1)
          return 'fallen' as const
        }
        if (!evacuate) return
        removed++
        // A temporary resurrection ends with the district rather than becoming a permanent recruit.
        if (!raised) survivors.push(x, y, slot, x, y, 0)
        return 'evacuate' as const
      }
    }
    for (const [id, battle] of live) {
      if (fronts.length && !razed.has(id) && !battle.cleared) {
        battle.strikeDefenders(fronts)
        if (battle.cleared && !battle.town) conquered.push(id)
      }
      if (battle.count) battle.strikeAllies(strike(id))
      if (razed.has(id)) {
        battle.settle()
        live.delete(id)
      }
    }
    for (const [id, state] of dormant) {
      if (fronts.length && !state.town && !razed.has(id) && !state.cleared && !state.awaitingRaid && !state.hp.some(Boolean) && state.guards) {
        const pending = rings.slice(state.ringsApplied ?? 0)
        if (state.guards.slots.every(g => !g?.hp || hitByAny(pending, state.home.x + g.x, state.home.y + g.y))) {
          conquered.push(id)
          if (!state.alarm?.wartime) attempts.push({ site: id, outcome: 'started' })
        }
      }
      if (!defenses.savedCount(state)) continue
      const hit = strike(id)
      for (let k = 0; k < state.health.length; k++) {
        if (!state.health[k]) continue
        const i = k * stride
        const slot = state.units[i + 5] as UnitSlot
        const result = hit(slot, state.home.x + state.units[i], state.home.y + state.units[i + 1],
          !!state.magic?.revived.has(state.troopIds[k]))
        if (!result) continue
        if (result === 'fallen') state.casualties++
        summons.deployed[slot]!--
        state.health[k] = 0
        state.dismissed++
        unchanged.delete(id)
      }
      watch(id, state)
    }
    for (const id of sites) {
      settled.add(id)
      forget(id)
    }
    if (removed) addCount(summons.changes, 'army', -removed)
    for (const id of conquered) settle(id)
    summons.castAt[impacts[0].spell] = summons.tick
    return { conquered, survivors: new Float64Array(survivors), losses }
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
      pack(id, battle, encounters, conditions)
      revisions.set(battle, revision)
    }
    const { tick, ready, castAt, worldMagic, wizard, wizardLife } = summons
    // The page skips lethal frames. Second Life must save their changes with the rescue.
    if (wizardLife?.hp === 0) invalidate()
    const demolition = recovering(summons, tick)
    return { tick, ready, castAt, worldMagic, wizard, wizardLife, encounters, conditions, sites, army, ...(demolition && { demolition }) }
  }

  // Debug swaps the whole army, including out-of-view troops and shared summon limits.
  function swapRosters({ site, level, sessionId }: Load, country: Map<number, UnitSlot>) {
    for (const counts of [summons.deployed, summons.ready]) {
      const swapped = swapSlotKeys(counts)
      for (const key of Object.keys(counts)) delete counts[Number(key) as UnitSlot]
      Object.assign(counts, swapped)
    }
    for (const [id, slot] of country) country.set(id, swapArmySlot(slot))
    for (const [id, battle] of live) {
      if (id !== site) battle.equip(level, sessionId, defenses)
    }
    for (const [id, saved] of dormant) {
      dormant.set(id, resetSwappedTroops(swapSavedSlots(saved)))
      unchanged.delete(id)
    }
  }

  function invalidate() {
    revisions = new WeakMap()
    unchanged.clear()
  }

  return { save, restore, activity, invalidate, swapRosters, compact, resume, rebuild, restart, settle, dismiss, catastrophe, attempts, has: (id: number) => dormant.has(id) }
}
