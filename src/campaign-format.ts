import type { CampaignRecord } from './campaign-codec.ts'
import type { GameMode } from './game-mode.ts'
import { races, type Race } from './content/races.ts'
import { armyUnit, type UnitCatalog } from './content/units.ts'
import { abilityIds, spellIds, type Reward } from './progression.ts'

export const arenaVersion = 12
export const campaignVersion = 10
export const catalogVersion = 5
type EncodedTown = [id: number, race: number, level: number, ally?: number, capital?: 1]
export type EncodedCampaign = Omit<CampaignRecord, 'mode' | 'rewards' | 'upgradeGoal' | 'towns' | 'conquestRace'> & {
  mode?: GameMode
  version: typeof campaignVersion
  catalogVersion: number
  towns?: readonly EncodedTown[]
  conquestRace?: number
  rewards: readonly (number | string)[]
  upgradeGoal?: number | string
}

export class InvalidCampaignSave extends Error {}
export class UnsupportedCampaignSave extends Error {
  constructor() {
    super('This campaign needs a newer game version. Update or reload the game to continue.')
  }
}

export function invalidSave(reason: string): never {
  throw new InvalidCampaignSave(reason)
}

export function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function whole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function assertCompatible(value: unknown): void {
  if (!object(value)) return
  if (whole(value.version, campaignVersion + 1, Number.MAX_SAFE_INTEGER)
    || whole(value.catalogVersion, catalogVersion + 1, Number.MAX_SAFE_INTEGER)
    || (object(value.battleArena) && whole(value.battleArena.version, arenaVersion + 1, Number.MAX_SAFE_INTEGER))) {
    throw new UnsupportedCampaignSave()
  }
}

export function encodeRecord(campaign: CampaignRecord, catalogs: Readonly<Record<Race, UnitCatalog>>): EncodedCampaign {
  const { rewards, seed, layout, points, playerColor, openingMilestone, owned, lastVictory, battle, battleArena, lineDrawn, runId, revision } = campaign
  function recruitId(reward: Extract<Reward, { kind: 'unit' }>) {
    const owner = armyUnit(reward.troop)
    return catalogs[owner.race].bySlot.get(owner.slot)?.contentId
  }
  function purchaseId(reward: Reward) {
    const id = reward.kind === 'unit' ? recruitId(reward)
      : reward.kind === 'ability' ? abilityIds[reward.id]
      : reward.kind === 'spell' ? spellIds[reward.id] : reward.id
    if (!id) invalidSave('Cannot save a purchase without a content ID.')
    return id
  }
  return {
    version: campaignVersion, catalogVersion, runId, revision, seed, layout, points, playerColor, openingMilestone,
    ...(campaign.mode !== 'campaign' && { mode: campaign.mode }),
    ...(campaign.towns && { towns: campaign.towns.map(({ id, race, level, ally, capital }): EncodedTown => {
      const town: EncodedTown = [id, races[race].contentId, level]
      if (ally || capital) town[3] = ally ? races[ally].contentId : 0
      if (capital) town[4] = 1
      return town
    }) }),
    ...(campaign.conquestRace && { conquestRace: races[campaign.conquestRace].contentId }),
    ...(campaign.conversionReady !== undefined && { conversionReady: campaign.conversionReady }),
    ...(campaign.wizard && { wizard: campaign.wizard }),
    ...(campaign.phoenixUsed !== undefined && { phoenixUsed: campaign.phoenixUsed }),
    ...(campaign.scars && { scars: campaign.scars }),
    ...(campaign.wizardHp !== undefined && { wizardHp: campaign.wizardHp }),
    ...(campaign.hotbar && { hotbar: campaign.hotbar }),
    ...(campaign.trackedQuest && { trackedQuest: campaign.trackedQuest }),
    ...(campaign.questCounts && { questCounts: campaign.questCounts }),
    ...(campaign.onboardings && { onboardings: campaign.onboardings }),
    owned, lastVictory, battle, lineDrawn, ...(battleArena !== undefined && { battleArena }),
    rewards: rewards.map(purchaseId),
    ...(campaign.upgradeGoal !== undefined && { upgradeGoal: purchaseId(campaign.upgradeGoal) }),
  }
}
