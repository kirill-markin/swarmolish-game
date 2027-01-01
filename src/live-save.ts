import type { CampaignTransaction } from './campaign-storage.ts'
import { spellIds } from './content/spells.ts'
import { InvalidCampaignSave, UnsupportedCampaignSave, object, whole, type CampaignRecord } from './campaign-codec.ts'
import type { SimulationSave } from './simulation/worker-save.ts'
import type { SavedHorde } from './simulation/battle-horde.ts'
import type { BuildingCondition } from './world.ts'

export type LiveBattle = {
  simulation: SimulationSave
  country: Float64Array
  erased: number
}

export type Header = Omit<LiveBattle, 'simulation'> & {
  version: number
  runId: string
  revision: number
  simulation: Omit<SimulationSave, 'encounters' | 'conditions'>
}
export type District = { battle: SavedHorde, condition?: BuildingCondition }

export function validateBattleHeader({ simulation, country, erased }: Pick<Header, 'simulation' | 'country' | 'erased'>) {
  if (!simulation || !Array.isArray(simulation.sites)
    || !(country instanceof Float64Array) || !whole(erased, 0, Number.MAX_SAFE_INTEGER)
    || !whole(simulation.tick, 0, Number.MAX_SAFE_INTEGER) || !whole(simulation.army, 0, Number.MAX_SAFE_INTEGER)) {
    throw new InvalidCampaignSave('Invalid saved battle state.')
  }
  // A stored charge or Soul Harvest can move a spell's starting tick below zero.
  if (!object(simulation.castAt) || Object.entries(simulation.castAt).some(([id, tick]) =>
    !Object.hasOwn(spellIds, id) || !whole(tick, Number.MIN_SAFE_INTEGER, simulation.tick))) {
    throw new InvalidCampaignSave('Invalid saved spell cooldown.')
  }
  for (const id of simulation.sites) {
    if (!whole(id, 0, Number.MAX_SAFE_INTEGER)) throw new InvalidCampaignSave('Invalid saved settlement.')
  }
}

export function readBattles(store: CampaignTransaction, header: Header, campaign: CampaignRecord): LiveBattle {
  const { simulation, country, erased } = header
  if (header.version > 1) throw new UnsupportedCampaignSave()
  if (header.version !== 1 || header.runId !== campaign.runId || !whole(header.revision, 0, campaign.revision)) {
    throw new InvalidCampaignSave('Invalid saved battle state.')
  }
  validateBattleHeader(header)
  if (campaign.revision !== header.revision) {
    simulation.wizard = campaign.wizard
    if (simulation.wizardLife && campaign.wizardHp !== undefined) simulation.wizardLife.hp = campaign.wizardHp
  }
  if (simulation.wizardLife && campaign.phoenixUsed) simulation.wizardLife.phoenixUsed = true
  const encounters: SimulationSave['encounters'] = new Map()
  const conditions: SimulationSave['conditions'] = new Map()
  for (const id of simulation.sites) {
    store.readDistrict(id, ({ battle, condition }) => {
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
    store.saveDistrict(id, { battle, condition: conditions.get(id) })
  }
  store.saveHeader({ version: 1, runId, revision, simulation, country: live.country, erased: live.erased })
}
