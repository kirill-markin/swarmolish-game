import { readCountry, readHorde, storeCountry, storeHorde, type StoredCountry, type StoredHorde } from './troop-storage.ts'
import type { CampaignTransaction } from './campaign-storage.ts'
import { armyUnit, swapArmySlot, type UnitSlot } from './content/army-slots.ts'
import { demolitionCooldownTicks } from './content/battle-rules.ts'
import type { Race } from './content/races.ts'
import { starterSlot } from './progression.ts'
import { resetSwappedTroops, swapSavedSlots, swapSlotKeys } from './simulation/saved-slots.ts'
import { spellCatalog, spellIds } from './content/spells.ts'
import { stepMs } from './world-core.ts'
import { bloodSacrificeLosses, soulHarvestKills } from './wizard.ts'
import { InvalidCampaignSave, UnsupportedCampaignSave, object, whole, type CampaignProgress, type CampaignRecord } from './campaign-codec.ts'
import type { SimulationSave } from './simulation/worker-save.ts'
import type { SavedHorde } from './simulation/battle-horde.ts'
import type { BuildingCondition } from './world.ts'

export type LiveBattle = {
  simulation: SimulationSave
  country: Float64Array
  erased: number
}

export type Header = {
  country: StoredCountry
  erased: number
  version: number
  runId: string
  revision: number
  simulation: Omit<SimulationSave, 'encounters' | 'conditions'>
}
export type District = { battle: StoredHorde, condition?: BuildingCondition }

type BattleHeader = Pick<Header, 'simulation' | 'erased'> & { country: Float64Array }
const liveVersion = 3

export function validateBattleHeader({ simulation, country, erased }: BattleHeader) {
  if (!simulation || !Array.isArray(simulation.sites) || !object(simulation.ready)
    || !(country instanceof Float64Array) || !whole(erased, 0, Number.MAX_SAFE_INTEGER)
    || !whole(simulation.tick, 0, Number.MAX_SAFE_INTEGER) || !whole(simulation.army, 0, Number.MAX_SAFE_INTEGER)) {
    throw new InvalidCampaignSave('Invalid saved battle state.')
  }
  // A stored charge or Soul Harvest can move a spell's starting tick below zero.
  if (!object(simulation.castAt) || Object.entries(simulation.castAt).some(([id, tick]) =>
    !Object.hasOwn(spellIds, id) || !whole(tick, Number.MIN_SAFE_INTEGER, simulation.tick))) {
    throw new InvalidCampaignSave('Invalid saved spell cooldown.')
  }
  const queue = simulation.demolition
  if (queue !== undefined) {
    if (!object(queue) || !(queue.batches instanceof Map) || !whole(queue.count, 1, Number.MAX_SAFE_INTEGER)
      || queue.batches.keys().next().value !== queue.next) throw new InvalidCampaignSave('Invalid saved demolition cooldown.')
    let previous = simulation.tick, remaining = queue.count
    for (const [end, count] of queue.batches) {
      if (!whole(end, previous + 1, simulation.tick + demolitionCooldownTicks) || !whole(count, 1, remaining)) {
        throw new InvalidCampaignSave('Invalid saved demolition batch.')
      }
      previous = end
      remaining -= count
    }
    if (remaining) throw new InvalidCampaignSave('Invalid saved demolition count.')
  }
  const harvest = simulation.wizardLife?.harvest
  if (harvest !== undefined && (!object(harvest) || !('until' in harvest) &&
    (!whole(harvest.kills, 0, soulHarvestKills - 1) || !whole(harvest.losses, 0, bloodSacrificeLosses - 1)
      || !whole(harvest.soulReadyAt, 0, Number.MAX_SAFE_INTEGER) || !whole(harvest.bloodReadyAt, 0, Number.MAX_SAFE_INTEGER)))) {
    throw new InvalidCampaignSave('Invalid saved wizard rewards.')
  }
  for (const id of simulation.sites) {
    if (!whole(id, 0, Number.MAX_SAFE_INTEGER)) throw new InvalidCampaignSave('Invalid saved settlement.')
  }
}

function legacyRoster(campaign: CampaignProgress) {
  return armyUnit(starterSlot(campaign.rewards)).race
}

function migrateHeader(header: BattleHeader, roster: Race): BattleHeader {
  if (roster === 'demons') return header
  const { simulation, erased } = header
  const country = header.country.slice()
  for (let i = 2; i < country.length; i += 6) country[i] = swapArmySlot(country[i] as UnitSlot)
  return { simulation: { ...simulation, ready: swapSlotKeys(simulation.ready) }, country, erased }
}

function migrateDistrict(saved: SavedHorde & { race?: Race, starter?: UnitSlot }, roster: Race): SavedHorde {
  const { race, starter, ...battle } = saved
  if ((race !== 'demons' && race !== 'humans') || !object(battle.maxHp) || !(battle.units instanceof Float32Array)
    || !(battle.shields instanceof Uint8Array)) throw new InvalidCampaignSave('Invalid legacy district.')
  const fixed = roster === 'humans' ? swapSavedSlots(battle) : battle
  // A dormant district may predate a Debug swap. Its old relative slots already follow the new roster.
  return race === roster ? fixed : resetSwappedTroops(fixed)
}

export function migrateLive(live: LiveBattle, campaign: CampaignProgress): LiveBattle {
  validateBattleHeader(live)
  if (!(live.simulation.encounters instanceof Map)) throw new InvalidCampaignSave('Invalid saved districts.')
  const roster = legacyRoster(campaign)
  const { simulation, country, erased } = migrateHeader(live, roster)
  const encounters: SimulationSave['encounters'] = new Map()
  for (const [id, battle] of live.simulation.encounters) encounters.set(id, migrateDistrict(battle, roster))
  return { simulation: { ...simulation, encounters, conditions: live.simulation.conditions }, country, erased }
}

export function migrateFireball({ simulation }: BattleHeader, rank: number) {
  const { tick, castAt } = simulation
  const start = castAt.fireball
  if (start === undefined) return
  // Keep the next charge due on its original tick, including one charge already held in reserve.
  const second = Math.round(1000 / stepMs)
  const period = spellCatalog.fireball.cooldown * second
  const extra = rank * second
  if (tick - start < 2 * period) castAt.fireball = start - (tick - start < period - extra ? extra : 2 * extra)
}

export function readBattles(store: CampaignTransaction, header: Header, campaign: CampaignRecord, oldFireballRank?: number): LiveBattle {
  if (header.version > liveVersion) throw new UnsupportedCampaignSave()
  if (!whole(header.version, 1, liveVersion) || header.runId !== campaign.runId || !whole(header.revision, 0, campaign.revision)) {
    throw new InvalidCampaignSave('Invalid saved battle state.')
  }
  const decoded = { ...header, country: readCountry(header.country) }
  validateBattleHeader(decoded)
  if (oldFireballRank) migrateFireball(decoded, oldFireballRank)
  const legacy = header.version === 1 ? legacyRoster(campaign) : undefined
  const { simulation, country, erased } = legacy ? migrateHeader(decoded, legacy) : decoded
  if (campaign.revision !== header.revision) {
    simulation.wizard = campaign.wizard
    if (simulation.wizardLife && campaign.wizardHp !== undefined) simulation.wizardLife.hp = campaign.wizardHp
  }
  if (simulation.wizardLife && campaign.phoenixUsed) simulation.wizardLife.phoenixUsed = true
  const encounters: SimulationSave['encounters'] = new Map()
  const conditions: SimulationSave['conditions'] = new Map()
  // Rewrite every district in this transaction. Incremental autosaves can omit sleeping battles indefinitely.
  if (legacy || oldFireballRank) store.saveHeader({ ...header, version: liveVersion, simulation, country: storeCountry(country) })
  for (const id of simulation.sites) {
    store.readDistrict(id, ({ battle: stored, condition }) => {
      let battle = readHorde(stored)
      if (legacy) {
        battle = migrateDistrict(battle, legacy)
        store.saveDistrict(id, { battle: storeHorde(battle), condition })
      }
      encounters.set(id, battle)
      if (condition) conditions.set(id, condition)
    })
  }
  return { simulation: { ...simulation, encounters, conditions }, country, erased }
}

export function writeBattles(store: CampaignTransaction, previous: readonly number[], live: LiveBattle, runId: string, revision: number) {
  const { encounters, conditions, ...simulation } = live.simulation
  const retained = new Set(simulation.sites)
  for (const id of previous) if (!retained.has(id)) store.deleteDistrict(id)
  for (const [id, battle] of encounters) {
    store.saveDistrict(id, { battle: storeHorde(battle), condition: conditions.get(id) })
  }
  store.saveHeader({ version: liveVersion, runId, revision, simulation, country: storeCountry(live.country), erased: live.erased })
}
