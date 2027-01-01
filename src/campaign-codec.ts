import { recallAllId, shortcuts, type Bindings } from './input/hotbar-layout.ts'
import { lessons, type Lesson } from './onboarding.ts'
import { wizardHealthLimit } from './wizard.ts'
import { validScars, type Scar } from './generation/scars.ts'
import { isTrainingId } from './content/training-ids.ts'
import type { PlayerColor } from './content/player-color.ts'
import { races, type Race } from './content/races.ts'
import { armySlot, armyUnit, unitCatalogs, type UnitCatalog } from './content/units.ts'
import { gameModes, isGameMode, type GameMode } from './game-mode.ts'
import { isCampaignLayout, type WorldLayout, type Location } from './generation/campaign-base.ts'
import {
  abilityIds, openingMilestones, siegeRecruit, spellIds,
  type Ability, type OpeningMilestone, type Reward, type Rewards, type Spell,
} from './progression.ts'

type SavedOnboardings = Partial<Record<Exclude<Lesson, 'draw'>, boolean>>
type Settlement = Pick<Location, 'col' | 'row'>
export const arenaVersion = 11
export const compactArenaLimits = { side: 1536, keeps: 32, towers: 64, guards: 128, plots: 64 } as const
export type BattleArena = Readonly<Settlement & {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | typeof arenaVersion
  campaignSeed: number
  layout: WorldLayout
  level: readonly unknown[]
}>
export type CampaignProgress = Readonly<{
  mode: GameMode
  seed: number
  layout: WorldLayout
  points: number
  rewards: Rewards
  race: Race | null
  playerColor: PlayerColor
  openingMilestone: OpeningMilestone
  owned: readonly Settlement[]
  lastVictory: Settlement | null
  battle: Settlement | null
  battleArena?: BattleArena
  lineDrawn: boolean
  onboardings?: SavedOnboardings
  trackedQuest?: 'village'
  hotbar?: Bindings
  wizard?: { x: number, y: number }
  wizardHp?: number
  phoenixUsed?: boolean
  scars?: readonly Scar[]
}>

export type CampaignRecord = CampaignProgress & Readonly<{ runId: string, revision: number }>
export type DecodedCampaign = Readonly<{ campaign: CampaignRecord, rewrite: boolean }>
export const campaignVersion = 5
export const catalogVersion = 5
type EncodedCampaign = Omit<CampaignRecord, 'mode' | 'race' | 'rewards'> & {
  mode?: GameMode
  version: typeof campaignVersion
  catalogVersion: number
  race: number | null
  rewards: readonly (number | string)[]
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

function isArenaVersion(value: unknown): value is BattleArena['version'] {
  return whole(value, 1, arenaVersion)
}

function settlement(value: unknown): Settlement {
  // Keep the generator's paired settlement IDs within safe integer precision.
  const limit = 2 ** 24 - 1
  if (!object(value) || !whole(value.col, -limit, limit) || !whole(value.row, -limit, limit)) {
    invalidSave('The saved campaign has invalid settlement coordinates.')
  }
  return { col: value.col, row: value.row }
}

const raceById = new Map<number, Race>()
for (const race of Object.keys(races) as Race[]) {
  const { contentId } = races[race]
  if (!whole(contentId, 1, Number.MAX_SAFE_INTEGER) || raceById.has(contentId)) {
    throw new Error(`Invalid or duplicated faction content ID ${contentId}.`)
  }
  raceById.set(contentId, race)
}

function createCampaignCodec(catalogs: Readonly<Record<Race, UnitCatalog>>) {
  function assertCompatible(value: unknown): void {
    if (!object(value)) return
    if (whole(value.version, campaignVersion + 1, Number.MAX_SAFE_INTEGER)
      || whole(value.catalogVersion, catalogVersion + 1, Number.MAX_SAFE_INTEGER)
      || (object(value.battleArena) && whole(value.battleArena.version, arenaVersion + 1, Number.MAX_SAFE_INTEGER))) {
      throw new UnsupportedCampaignSave()
    }
  }

  const owners = new Map<number, UnitCatalog>()
  for (const catalog of Object.values(catalogs)) {
    for (const id of catalog.content.keys()) {
      if (owners.has(id)) throw new Error(`Duplicated unit content ID ${id}.`)
      owners.set(id, catalog)
    }
  }
  const upgradesById = new Map<number, Reward>()
  function add(id: number, reward: Reward) {
    if (!whole(id, 1, Number.MAX_SAFE_INTEGER) || upgradesById.has(id) || owners.has(id)) {
      throw new Error(`Invalid or duplicated purchase content ID ${id}.`)
    }
    upgradesById.set(id, reward)
  }
  for (const id of Object.keys(abilityIds) as Ability[]) add(abilityIds[id], { kind: 'ability', id })
  for (const id of Object.keys(spellIds) as Spell[]) add(spellIds[id], { kind: 'spell', id })

  function purchase(race: Race, id: number | string): Reward {
    if (typeof id === 'string') {
      if (!isTrainingId(id)) invalidSave('The saved campaign has an invalid training node.')
      return { kind: 'training', id }
    }
    const catalog = owners.get(id)
    const entry = catalog?.content.get(id)
    if (catalog && entry?.status === 'active') {
      const { slot } = entry.unit
      if (race === catalog.race && slot === catalog.opening.starter) invalidSave('Cannot purchase the free starter.')
      return { kind: 'unit', troop: armySlot(race, catalog.race, slot) }
    }
    return upgradesById.get(id) ?? invalidSave('The saved campaign contains an unknown purchase ID.')
  }

  function decode(value: unknown): DecodedCampaign {
    assertCompatible(value)
    if (!object(value) || value.version !== campaignVersion || value.catalogVersion !== catalogVersion) {
      invalidSave('The saved campaign has invalid version fields.')
    }
    const { seed, layout, points, lineDrawn, runId, revision, playerColor, openingMilestone } = value
    const mode = value.mode === undefined ? 'campaign' : value.mode
    if (!isGameMode(mode)) invalidSave('The saved campaign has an invalid game mode.')
    if (!isCampaignLayout(layout)) invalidSave('The saved campaign has an invalid layout.')
    if (typeof playerColor !== 'string' || playerColor.length !== 7 || !/^#[0-9a-f]{6}$/i.test(playerColor)) {
      invalidSave('The saved campaign has an invalid player color.')
    }
    if (!whole(openingMilestone, openingMilestones.factionChoice, openingMilestones.expeditionAvailable)) {
      invalidSave('The saved campaign has an invalid opening milestone.')
    }
    const race = value.race === null ? null : typeof value.race === 'number' ? raceById.get(value.race) : undefined
    if (typeof runId !== 'string' || !runId || !whole(revision, 0, Number.MAX_SAFE_INTEGER)
      || !whole(seed, 0, 0xffffffff) || !whole(points, 0, Number.MAX_SAFE_INTEGER) || typeof lineDrawn !== 'boolean'
      || race === undefined || !Array.isArray(value.owned) || !Array.isArray(value.rewards)) {
      invalidSave('The saved campaign has invalid progress fields.')
    }
    const { scars, phoenixUsed } = value
    if (scars !== undefined && !validScars(scars)) invalidSave('The saved landscape changes are invalid.')
    if (phoenixUsed !== undefined && typeof phoenixUsed !== 'boolean') invalidSave('The saved Phoenix state is invalid.')
    const location = value.wizard
    const wizardHp = value.wizardHp
    if (wizardHp !== undefined && !whole(wizardHp, 0, wizardHealthLimit)) invalidSave('The saved wizard health is invalid.')
    const wizard = object(location) && typeof location.x === 'number' && typeof location.y === 'number'
      && Math.abs(location.x) < 150000 && Math.abs(location.y) < 150000 ? { x: location.x, y: location.y } : undefined
    const hotbar = value.hotbar
    if (hotbar !== undefined) {
      if (!object(hotbar)) invalidSave('The saved hotbar is invalid.')
      const occupied = new Set<number>()
      for (const [id, index] of Object.entries(hotbar)) {
        if (!whole(Number(id), recallAllId, Number.MAX_SAFE_INTEGER) || !whole(index, -1, shortcuts.length - 1) || occupied.has(index)) {
          invalidSave('The saved hotbar has an invalid shortcut.')
        }
        if (index >= 0) occupied.add(index)
      }
    }
    const flags = value.onboardings
    let onboardings: SavedOnboardings | undefined
    if (flags !== undefined) {
      if (!object(flags)) invalidSave('The saved campaign has invalid onboarding settings.')
      onboardings = {}
      if (typeof flags.village === 'boolean') onboardings.openJournal = flags.village
      for (const key of lessons) {
        if (key === 'draw' || !Object.hasOwn(flags, key)) continue
        const enabled = flags[key]
        if (typeof enabled !== 'boolean') invalidSave('The saved campaign has an invalid onboarding flag.')
        onboardings[key] = enabled
      }
    }
    const trackedQuest = value.trackedQuest
    if (trackedQuest !== undefined && (trackedQuest !== 'village' || !gameModes[mode].starterVillage)) {
      invalidSave('The saved campaign has an invalid tracked quest.')
    }
    const owned = Array.from(value.owned, settlement)
    const key = ({ col, row }: Settlement) => `${col},${row}`
    const captured = new Set(owned.map(key))
    const lastVictory = value.lastVictory === null ? null : settlement(value.lastVictory)
    const battle = value.battle === null ? null : settlement(value.battle)
    const capitalBattle = battle !== null && key(battle) === '0,0'
    if (!gameModes[mode].raid && !captured.has('0,0')) invalidSave('A peaceful start requires an owned capital.')
    if (captured.size !== owned.length || (lastVictory
      ? !captured.has(key(lastVictory))
      : owned.length > 0)
      || (race === null && (owned.length || points || openingMilestone !== openingMilestones.factionChoice || !capitalBattle))) {
      invalidSave('The saved campaign has inconsistent faction or territory progress.')
    }
    let battleArena: BattleArena | undefined
    if (Object.hasOwn(value, 'battleArena')) {
      const arena = value.battleArena
      if (!object(arena) || !isArenaVersion(arena.version) || !Array.isArray(arena.level)
        || !battle || !race || arena.col !== battle.col || arena.row !== battle.row
        || arena.campaignSeed !== seed || arena.layout !== layout) {
        invalidSave('The saved battlefield does not match the campaign checkpoint.')
      }
      battleArena = { ...battle, version: arena.version, campaignSeed: seed, layout, level: arena.level }
    }

    const rewards: Reward[] = []
    const purchases = new Set<number | string>()
    for (const id of value.rewards) {
      if (!race || (typeof id !== 'string' && !whole(id, 1, Number.MAX_SAFE_INTEGER))) {
        invalidSave('The saved campaign has an invalid purchase ID.')
      }
      if (purchases.has(id)) invalidSave('The saved campaign contains a duplicate purchase.')
      purchases.add(id)
      rewards.push(purchase(race, id))
    }
    if (openingMilestone === openingMilestones.factionChoice && race && rewards.length) {
      const gift = siegeRecruit(catalogs[race], owned.length, [])
      if (rewards.some(reward => reward.kind !== 'unit' || reward.troop !== gift?.troop)) {
        invalidSave('The saved purchases are missing their opening milestone.')
      }
    }
    const earned = race && siegeRecruit(catalogs[race], owned.length, rewards)
    if (earned) rewards.push(earned)
    const unlocked = openingMilestone === openingMilestones.factionLocked && race && owned.length >= 5 && rewards.some(reward => reward.kind === 'unit'
      && catalogs[race].bySlot.get(reward.troop)?.line === 'engineer')
      ? openingMilestones.expeditionAvailable : openingMilestone
    return {
      campaign: {
        runId, revision, mode, seed, layout, points, race, playerColor: playerColor as PlayerColor,
        openingMilestone: unlocked as OpeningMilestone, owned, lastVictory, battle, lineDrawn, rewards,
        ...(onboardings && { onboardings }),
        ...(trackedQuest && { trackedQuest }),
        ...(wizard && { wizard }),
        ...(phoenixUsed !== undefined && { phoenixUsed }),
        ...(scars && { scars }),
        ...(wizardHp !== undefined && { wizardHp }),
        ...(hotbar && { hotbar: hotbar as Bindings }),
        ...(battleArena && { battleArena }),
      },
      rewrite: !!earned || unlocked !== openingMilestone,
    }
  }

  function encode(campaign: CampaignRecord): EncodedCampaign {
    const { race, rewards, seed, layout, points, playerColor, openingMilestone, owned, lastVictory, battle, battleArena, lineDrawn, runId, revision } = campaign
    function recruitId(reward: Extract<Reward, { kind: 'unit' }>) {
      if (!race) invalidSave('Cannot save a recruit without a primary faction.')
      const owner = armyUnit(race, reward.troop)
      return catalogs[owner.race].bySlot.get(owner.slot)?.contentId
    }
    const encoded: EncodedCampaign = {
      version: campaignVersion, catalogVersion, runId, revision, seed, layout, points, playerColor, openingMilestone,
      ...(campaign.mode !== 'campaign' && { mode: campaign.mode }),
      ...(campaign.wizard && { wizard: campaign.wizard }),
      ...(campaign.phoenixUsed !== undefined && { phoenixUsed: campaign.phoenixUsed }),
      ...(campaign.scars && { scars: campaign.scars }),
      ...(campaign.wizardHp !== undefined && { wizardHp: campaign.wizardHp }),
      ...(campaign.hotbar && { hotbar: campaign.hotbar }),
      ...(campaign.trackedQuest && { trackedQuest: campaign.trackedQuest }),
      ...(campaign.onboardings && { onboardings: campaign.onboardings }),
      owned, lastVictory, battle, lineDrawn, ...(battleArena !== undefined && { battleArena }),
      race: race ? races[race].contentId : null,
      rewards: rewards.map(reward => {
        const id = reward.kind === 'unit' ? recruitId(reward)
          : reward.kind === 'ability' ? abilityIds[reward.id]
          : reward.kind === 'spell' ? spellIds[reward.id] : reward.id
        if (!id) invalidSave('Cannot save a purchase without a content ID.')
        return id
      }),
    }
    if (decode(encoded).rewrite) invalidSave('Missing campaign milestone or free recruit.')
    return encoded
  }
  return { assertCompatible, decode, encode }
}

export const campaignCodec = createCampaignCodec(unitCatalogs)
