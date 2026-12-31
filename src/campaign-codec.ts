import { recallAllId, shortcuts, type Bindings } from './input/hotbar-layout.ts'
import { lessons, type Lesson } from './onboarding.ts'
import { wizardMaxHp } from './wizard.ts'
import type { PlayerColor } from './content/player-color.ts'
import { races, type Race } from './content/races.ts'
import { armySlot, armyUnit, unitCatalogs, type UnitCatalog } from './content/units.ts'
import { gameModes, isGameMode, type GameMode } from './game-mode.ts'
import { isCampaignLayout, type CampaignLayout, type Location } from './generation/campaign-base.ts'
import {
  abilityIds, maxRank, openingMilestones, siegeRecruit, spellIds, upgradeCost, upgradeIds,
  type Ability, type OpeningMilestone, type Reward, type Rewards, type Spell, type Upgrade,
} from './progression.ts'

type SavedOnboardings = Partial<Record<Exclude<Lesson, 'draw'>, boolean>>
type Settlement = Pick<Location, 'col' | 'row'>
export const arenaVersion = 11
export const legacyArenaLimits = { side: 1536, keeps: 32, towers: 64, guards: 128, plots: 64 } as const
export type BattleArena = Readonly<Settlement & {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | typeof arenaVersion
  campaignSeed: number
  layout: CampaignLayout
  level: readonly unknown[]
}>
export type CampaignProgress = Readonly<{
  mode: GameMode
  seed: number
  layout: CampaignLayout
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
  hotbar?: Bindings
  wizard?: { x: number, y: number }
  wizardHp?: number
}>

export type CampaignRecord = CampaignProgress & Readonly<{ runId: string, revision: number }>
export type DecodedCampaign = Readonly<{ campaign: CampaignRecord, rewrite: boolean }>
export const campaignVersion = 4
export const firstCatalogVersion = 1
// Bump when an older client cannot safely load or edit purchases, including additions, retirements and refund-only migrations.
export const catalogVersion = 4
const catalog2ExtraWorker = { humans: 18792, demons: 44593 } as const
type EncodedCampaign = Omit<CampaignRecord, 'mode' | 'race' | 'rewards'> & {
  mode?: GameMode
  version: typeof campaignVersion
  catalogVersion: number
  race: number | null
  rewards: readonly number[]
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

type Purchase = Readonly<{ reward: Reward, limit: number }>
type Retirement = Readonly<{
  race: Race | null
  limit: number
  replacement: number | null
  refund: number
}>

// Refund the original price when the replacement is absent or already owned at its limit.
const retiredPurchases: ReadonlyMap<number, Retirement> = new Map()

const raceById = new Map<number, Race>()
for (const race of Object.keys(races) as Race[]) {
  const { contentId } = races[race]
  if (!whole(contentId, 1, Number.MAX_SAFE_INTEGER) || raceById.has(contentId)) {
    throw new Error(`Invalid or duplicated faction content ID ${contentId}.`)
  }
  raceById.set(contentId, race)
}

export function createCampaignCodec(
  catalogs: Readonly<Record<Race, UnitCatalog>>, retirements: ReadonlyMap<number, Retirement>, supportedCatalog: number,
) {
  function assertCompatible(value: unknown): void {
    if (!object(value)) return
    if (whole(value.version, campaignVersion + 1, Number.MAX_SAFE_INTEGER)
      || whole(value.catalogVersion, supportedCatalog + 1, Number.MAX_SAFE_INTEGER)
      || (object(value.battleArena) && whole(value.battleArena.version, arenaVersion + 1, Number.MAX_SAFE_INTEGER))) {
      throw new UnsupportedCampaignSave()
    }
  }

  const owners = new Map<number, UnitCatalog>()
  for (const catalog of Object.values(catalogs)) {
    for (const [id, entry] of catalog.content) {
      if (entry.status === 'retired' && retirements.get(id)?.race !== catalog.race) {
        throw new Error(`Missing purchase retirement policy for ${catalog.race} unit ${id}.`)
      }
      owners.set(id, catalog)
    }
  }
  const upgradesById = new Map<number, Purchase>()
  function add(id: number, reward: Reward, limit: number) {
    if (!whole(id, 1, Number.MAX_SAFE_INTEGER) || upgradesById.has(id) || owners.has(id)) {
      throw new Error(`Invalid or duplicated purchase content ID ${id}.`)
    }
    upgradesById.set(id, { reward, limit })
  }
  for (const id of Object.keys(abilityIds) as Ability[]) add(abilityIds[id], { kind: 'ability', id }, 1)
  for (const id of Object.keys(spellIds) as Spell[]) add(spellIds[id], { kind: 'spell', id }, 1)
  for (const id of Object.keys(upgradeIds) as Upgrade[]) add(upgradeIds[id], { kind: 'training', id }, maxRank)

  function activePurchase(race: Race, id: number): Purchase | undefined {
    const catalog = owners.get(id)
    if (!catalog) return upgradesById.get(id)
    const entry = catalog.content.get(id)
    if (entry?.status === 'active') {
      const { slot } = entry.unit
      const free = race === catalog.race && slot === catalog.opening.starter
      return { reward: { kind: 'unit', troop: armySlot(race, catalog.race, slot) }, limit: free ? 0 : entry.unit.summonLimits?.length ?? 1 }
    }
  }

  for (const [id, { race, limit, replacement, refund }] of retirements) {
    const unit = owners.get(id)
    const eligible = race === null ? Object.keys(races) as Race[] : [race]
    if (!whole(id, 1, Number.MAX_SAFE_INTEGER) || !whole(refund, 1, Number.MAX_SAFE_INTEGER)
      || !whole(limit, 1, unit ? 1 : Number.MAX_SAFE_INTEGER)
      || (unit && (race !== unit.race || unit.content.get(id)?.status !== 'retired'))
      || eligible.some(faction => activePurchase(faction, id) !== undefined)
      || (replacement !== null && eligible.some(faction => !activePurchase(faction, replacement)?.limit))) {
      throw new Error(`Invalid purchase retirement policy for content ID ${id}.`)
    }
  }

  function decode(value: unknown): DecodedCampaign {
    assertCompatible(value)
    if (!object(value) || value.version !== campaignVersion || !whole(value.catalogVersion, firstCatalogVersion, supportedCatalog)) {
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
    const location = value.wizard
    const wizardHp = value.wizardHp
    if (wizardHp !== undefined && !whole(wizardHp, 0, wizardMaxHp)) invalidSave('The saved wizard health is invalid.')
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
      for (const key of lessons) {
        if (key === 'draw' || !Object.hasOwn(flags, key)) continue
        const enabled = flags[key]
        if (typeof enabled !== 'boolean') invalidSave('The saved campaign has an invalid onboarding flag.')
        onboardings[key] = enabled
      }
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
    const counts = new Map<number, number>()
    const retired: Retirement[] = []
    // Catalog 2 included both workers, even before the first purchase.
    const extraWorker = race && catalog2ExtraWorker[race]
    const purchases = value.catalogVersion === 2 && extraWorker ? [...value.rewards, extraWorker] : value.rewards
    for (const id of purchases) {
      if (!race || !whole(id, 1, Number.MAX_SAFE_INTEGER)) invalidSave('The saved campaign has an invalid purchase ID.')
      const active = activePurchase(race, id)
      const count = (counts.get(id) ?? 0) + 1
      if (active) {
        const duplicateRecruit = value.catalogVersion < 4 && active.reward.kind === 'unit' && count > 1
        if (count > active.limit || duplicateRecruit) invalidSave('The saved campaign exceeds a purchase limit.')
        rewards.push(active.reward)
      } else {
        const rule = retirements.get(id)
        if (!rule) invalidSave('The saved campaign contains an unknown purchase ID.')
        if (count > rule.limit) invalidSave('The saved campaign exceeds a retired purchase limit.')
        retired.push(rule)
      }
      counts.set(id, count)
    }

    if (openingMilestone === openingMilestones.factionChoice && race) {
      const gift = siegeRecruit(catalogs[race], owned.length, [])
      const engineer = gift && catalogs[race].bySlot.get(gift.troop)?.contentId
      if ((engineer && (counts.get(engineer) ?? 0) > 1) || purchases.some(id => id !== extraWorker && id !== engineer)) {
        invalidSave('The saved purchases are missing their opening milestone.')
      }
    }
    let balance = points
    // Reserve already owned ranks before applying replacements, regardless of record order.
    for (const { replacement, refund } of retired) {
      const target = replacement !== null && race ? activePurchase(race, replacement) : undefined
      const ownedRanks = replacement === null ? 0 : counts.get(replacement) ?? 0
      // Replacing a retired recruit grants the unlock only. Refund a duplicate.
      if (replacement !== null && target && ownedRanks < (target.reward.kind === 'unit' ? 1 : target.limit)) {
        rewards.push(target.reward)
        counts.set(replacement, ownedRanks + 1)
      } else {
        balance += refund
        if (!Number.isSafeInteger(balance)) throw new RangeError('The campaign refund would exceed the saved point limit.')
      }
    }
    const rewrite = value.catalogVersion !== supportedCatalog || retired.length > 0
    if (retired.length && race && owned.length > 0 && openingMilestone === openingMilestones.factionLocked) {
      // A redesigned opening can cost more to finish even after applying replacements and refunds.
      const { frontline, ranged } = catalogs[race].opening
      const missing = [frontline, ranged].filter(slot => !rewards.some(reward => reward.kind === 'unit' && reward.troop === slot))
      balance = Math.max(balance, missing.length * upgradeCost)
    }
    const earned = race && siegeRecruit(catalogs[race], owned.length, rewards)
    if (earned) rewards.push(earned)
    const unlocked = openingMilestone === openingMilestones.factionLocked && race && owned.length >= 5 && rewards.some(reward => reward.kind === 'unit'
      && catalogs[race].bySlot.get(reward.troop)?.line === 'engineer')
      ? openingMilestones.expeditionAvailable : openingMilestone
    return {
      campaign: {
        runId, revision, mode, seed, layout, points: balance, race, playerColor: playerColor as PlayerColor,
        openingMilestone: unlocked as OpeningMilestone, owned, lastVictory, battle, lineDrawn, rewards,
        ...(onboardings && { onboardings }),
        ...(wizard && { wizard }),
        ...(wizardHp !== undefined && { wizardHp }),
        ...(hotbar && { hotbar: hotbar as Bindings }),
        ...(battleArena && { battleArena }),
      },
      rewrite: rewrite || !!earned || unlocked !== openingMilestone,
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
      version: campaignVersion, catalogVersion: supportedCatalog, runId, revision, seed, layout, points, playerColor, openingMilestone,
      ...(campaign.mode !== 'campaign' && { mode: campaign.mode }),
      ...(campaign.wizard && { wizard: campaign.wizard }),
      ...(campaign.wizardHp !== undefined && { wizardHp: campaign.wizardHp }),
      ...(campaign.hotbar && { hotbar: campaign.hotbar }),
      ...(campaign.onboardings && { onboardings: campaign.onboardings }),
      owned, lastVictory, battle, lineDrawn, ...(battleArena !== undefined && { battleArena }),
      race: race ? races[race].contentId : null,
      rewards: rewards.map(reward => {
        const id = reward.kind === 'unit' ? recruitId(reward)
          : reward.kind === 'ability' ? abilityIds[reward.id]
          : reward.kind === 'spell' ? spellIds[reward.id] : upgradeIds[reward.id]
        if (!id) invalidSave('Cannot save a purchase without a content ID.')
        return id
      }),
    }
    if (decode(encoded).rewrite) invalidSave('Cannot save a retired purchase.')
    return encoded
  }
  return { assertCompatible, decode, encode }
}

export const campaignCodec = createCampaignCodec(unitCatalogs, retiredPurchases, catalogVersion)
