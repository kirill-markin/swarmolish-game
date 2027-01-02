import { arenaVersion, assertCompatible, campaignVersion, catalogVersion, encodeRecord, invalidSave, object, whole, type EncodedCampaign } from './campaign-format.ts'
import { moveWizardId, shortcuts, type Bindings } from './input/hotbar-layout.ts'
import { lessons, type Lesson } from './onboarding.ts'
import { destructionGoal, isQuestId, killGoal, type QuestId } from './quest-ids.ts'
import { wizardHealthLimit } from './wizard.ts'
import { validScars, type Scar } from './generation/scars.ts'
import { isTrainingId } from './content/training-ids.ts'
import { migrateTraining } from './legacy-training.ts'
import type { PlayerColor } from './content/player-color.ts'
import { races, type Race } from './content/races.ts'
import { armySlot, armyUnit, unitCatalogs, type UnitCatalog } from './content/units.ts'
import { gameModes, isGameMode, type GameMode } from './game-mode.ts'
import { identity, isCampaignLayout, type WorldLayout, type Location } from './generation/campaign-base.ts'
import { maxTownLevel } from './generation/town.ts'
import type { Town } from './kingdom.ts'
import {
  abilityIds, openingMilestones, rewardKey, spellIds,
  type Ability, type OpeningMilestone, type Reward, type Rewards, type Spell,
} from './progression.ts'

export { arenaVersion, campaignVersion, catalogVersion, invalidSave, InvalidCampaignSave, object, UnsupportedCampaignSave, whole } from './campaign-format.ts'

type SavedOnboardings = Partial<Record<Exclude<Lesson, 'draw'>, boolean>>
type Settlement = Pick<Location, 'col' | 'row'>
export const compactArenaLimits = { side: 1536, keeps: 32, towers: 64, guards: 128, plots: 64 } as const
export type BattleArena = Readonly<Settlement & {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | typeof arenaVersion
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
  upgradeGoal?: Reward
  playerColor: PlayerColor
  openingMilestone: OpeningMilestone
  owned: readonly Settlement[]
  towns?: readonly Town[]
  conquestRace?: Race
  conversionReady?: number
  lastVictory: Settlement | null
  battle: Settlement | null
  battleArena?: BattleArena
  lineDrawn: boolean
  onboardings?: SavedOnboardings
  trackedQuest?: QuestId
  questCounts?: readonly [killed: number, destroyed: number]
  hotbar?: Bindings
  wizard?: { x: number, y: number }
  wizardHp?: number
  phoenixUsed?: boolean
  scars?: readonly Scar[]
}>

export type CampaignRecord = CampaignProgress & Readonly<{ runId: string, revision: number }>
export type DecodedCampaign = Readonly<{ campaign: CampaignRecord, rewrite: boolean, oldFireballRank?: number }>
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

function readTowns(value: unknown, captured: ReadonlySet<number>, battle: Settlement | null,
  purchases: ReadonlySet<number | string>, unlocked: ReadonlySet<Race>): Town[] {
  if (!Array.isArray(value) || value.length > captured.size) invalidSave('Invalid saved settlements.')
  const seen = new Set<number>()
  let hasCapital = false
  return Array.from(value, entry => {
    if (!Array.isArray(entry) || entry.length < 3 || entry.length > 5) invalidSave('Invalid saved settlement.')
    const [id, faction, level, allyId, capital] = entry
    const race = raceById.get(faction)
    if (!race || !whole(id, 0, Number.MAX_SAFE_INTEGER) || !whole(level, 1, maxTownLevel)
      || !captured.has(id) || seen.has(id) || (battle && identity(battle.col, battle.row) === id)) {
      invalidSave('Invalid saved settlement or territory.')
    }
    seen.add(id)
    const town: Town = { id, race, level }
    if (entry.length === 5) {
      if (capital !== 1 || hasCapital || !purchases.has(abilityIds.capital)) invalidSave('Invalid saved capital.')
      town.capital = true
      hasCapital = true
    }
    if (entry.length === 4 || (town.capital && allyId !== 0)) {
      const ally = raceById.get(allyId)
      if (!ally || ally === race || !unlocked.has(race) || !unlocked.has(ally) || !purchases.has(abilityIds.alliance)) {
        invalidSave('Invalid saved alliance.')
      }
      town.ally = ally
    }
    return town
  })
}

function createCampaignCodec(catalogs: Readonly<Record<Race, UnitCatalog>>) {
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

  function purchase(id: unknown): Reward {
    if (typeof id === 'string') {
      if (!isTrainingId(id)) invalidSave('The saved campaign has an invalid training node.')
      return { kind: 'training', id }
    }
    if (!whole(id, 1, Number.MAX_SAFE_INTEGER)) invalidSave('The saved campaign has an invalid purchase ID.')
    const catalog = owners.get(id)
    const entry = catalog?.content.get(id)
    if (catalog && entry?.status === 'active') {
      return { kind: 'unit', troop: armySlot(catalog.race, entry.unit.slot) }
    }
    return upgradesById.get(id) ?? invalidSave('The saved campaign contains an unknown purchase ID.')
  }

  function decode(value: unknown): DecodedCampaign {
    assertCompatible(value)
    if (!object(value) || !whole(value.version, 5, campaignVersion) || value.catalogVersion !== catalogVersion) {
      invalidSave('The saved campaign has invalid version fields.')
    }
    const { seed, layout, points, lineDrawn, runId, revision, playerColor, openingMilestone } = value
    const mode = value.mode === undefined ? 'campaign' : value.mode
    if (!isGameMode(mode)) invalidSave('The saved campaign has an invalid game mode.')
    if (!isCampaignLayout(layout)) invalidSave('The saved campaign has an invalid layout.')
    if (typeof playerColor !== 'string' || playerColor.length !== 7 || !/^#[0-9a-f]{6}$/i.test(playerColor)) {
      invalidSave('The saved campaign has an invalid player color.')
    }
    if (!whole(openingMilestone, openingMilestones.unspent, openingMilestones.expeditionAvailable)) {
      invalidSave('The saved campaign has an invalid opening milestone.')
    }
    if (typeof runId !== 'string' || !runId || !whole(revision, 0, Number.MAX_SAFE_INTEGER)
      || !whole(seed, 0, 0xffffffff) || !whole(points, 0, Number.MAX_SAFE_INTEGER) || typeof lineDrawn !== 'boolean'
      || !Array.isArray(value.owned) || !Array.isArray(value.rewards)) {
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
    let hotbar: Record<number, number> | undefined
    if (value.hotbar !== undefined) {
      if (!object(value.hotbar)) invalidSave('The saved hotbar is invalid.')
      hotbar = {}
      const occupied = new Set<number>()
      for (const [id, index] of Object.entries(value.hotbar)) {
        if (!whole(Number(id), moveWizardId, Number.MAX_SAFE_INTEGER) || !whole(index, -1, shortcuts.length - 1) || occupied.has(index)) {
          invalidSave('The saved hotbar has an invalid shortcut.')
        }
        if (index >= 0) occupied.add(index)
        hotbar[Number(id)] = index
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
    const { trackedQuest, questCounts } = value
    if (trackedQuest !== undefined && (!isQuestId(trackedQuest) || !gameModes[mode].starterVillage)) {
      invalidSave('The saved campaign has an invalid tracked quest.')
    }
    if (questCounts !== undefined && (!gameModes[mode].starterVillage || !Array.isArray(questCounts)
      || questCounts.length !== 2 || !whole(questCounts[0], 0, killGoal) || !whole(questCounts[1], 0, destructionGoal))) {
      invalidSave('The saved campaign has invalid quest counters.')
    }
    const owned = Array.from(value.owned, settlement)
    const key = ({ col, row }: Settlement) => identity(col, row)
    const captured = new Set(owned.map(key))
    const destroyed = new Set<number>()
    for (const scar of scars ?? []) {
      for (const id of scar.destroyed ?? []) {
        if (!captured.has(id) || destroyed.has(id)) invalidSave('The saved impact has inconsistent settlements.')
        destroyed.add(id)
      }
    }
    const lastVictory = value.lastVictory === null ? null : settlement(value.lastVictory)
    const battle = value.battle === null ? null : settlement(value.battle)
    if (!gameModes[mode].raid && !captured.has(0)) invalidSave('A peaceful start requires an owned capital.')
    if (captured.size !== owned.length || (lastVictory
      ? !captured.has(key(lastVictory))
      : owned.length > 0)) {
      invalidSave('The saved campaign has inconsistent territory progress.')
    }
    const { conversionReady } = value
    if (conversionReady !== undefined && !whole(conversionReady, 0, Number.MAX_SAFE_INTEGER)) {
      invalidSave('Invalid settlement conversion cooldown.')
    }
    let battleArena: BattleArena | undefined
    if (Object.hasOwn(value, 'battleArena')) {
      const arena = value.battleArena
      if (!object(arena) || !isArenaVersion(arena.version) || !Array.isArray(arena.level)
        || !battle || arena.col !== battle.col || arena.row !== battle.row
        || arena.campaignSeed !== seed || arena.layout !== layout) {
        invalidSave('The saved battlefield does not match the campaign checkpoint.')
      }
      battleArena = { ...battle, version: arena.version, campaignSeed: seed, layout, level: arena.level }
    }

    const legacyTraining = value.version < 7
    let ids = value.rewards
    let milestone = openingMilestone as OpeningMilestone
    if (value.version === 5) {
      // V5 omitted the free troop and keyed its shortcut by -1, even when removed.
      const race = value.race === null ? 'demons' : typeof value.race === 'number' && raceById.get(value.race)
      if (!race || (value.race === null && (owned.length || points || openingMilestone !== openingMilestones.unspent
        || !battle || key(battle) !== 0 || battleArena || ids.length))) invalidSave('Invalid saved starting faction.')
      const catalog = catalogs[race]
      const starter = catalog.bySlot.get(catalog.opening.starter)!.contentId
      ids = [starter, ...ids]
      if (hotbar && Object.hasOwn(hotbar, -1)) {
        hotbar[starter] = hotbar[-1]
        delete hotbar[-1]
      }
      if (owned.length >= 5) {
        const gift = catalog.posts.engineer!.contentId
        if (!ids.includes(gift)) ids.push(gift)
        if (milestone === openingMilestones.started) milestone = openingMilestones.expeditionAvailable
      }
    }
    const rewards: Reward[] = []
    const unlocked = new Set<Race>()
    let refund = 0
    const purchases = new Set<number | string>(ids)
    if (purchases.size !== ids.length) invalidSave('The saved campaign contains a duplicate purchase.')
    for (const id of ids) {
      if (legacyTraining && typeof id === 'string') {
        const training = migrateTraining(id, purchases)
        if (training === undefined) invalidSave('The saved campaign has an invalid legacy training node.')
        if (typeof training === 'number') refund += training
        else rewards.push({ kind: 'training', id: training })
      } else {
        const reward = purchase(id)
        if (reward.kind === 'unit') unlocked.add(armyUnit(reward.troop).race)
        rewards.push(reward)
      }
    }
    const upgradeGoal = value.upgradeGoal === undefined ? undefined : purchase(value.upgradeGoal)
    if (upgradeGoal && rewards.some(reward => rewardKey(reward) === rewardKey(upgradeGoal))) {
      invalidSave('The saved upgrade goal is already purchased.')
    }
    const towns = value.towns === undefined ? undefined : readTowns(value.towns, captured, battle, purchases, unlocked)
    if (towns?.some(town => destroyed.has(town.id)) || battle && destroyed.has(key(battle))) {
      invalidSave('A destroyed settlement cannot have a town or an active checkpoint.')
    }
    const conquestRace = typeof value.conquestRace === 'number' ? raceById.get(value.conquestRace) : undefined
    if (value.conquestRace !== undefined && (!conquestRace || !purchases.has(abilityIds.divineConquest) || !unlocked.has(conquestRace))) {
      invalidSave('Invalid saved auto-founding faction.')
    }
    if (!Number.isSafeInteger(points + refund)) invalidSave('The saved campaign exceeds the point limit.')
    const starter = owners.get(ids[0])
    if (!starter || starter.bySlot.get(starter.opening.starter)!.contentId !== ids[0]) {
      invalidSave('The saved army needs a free starting troop.')
    }
    if (milestone === openingMilestones.unspent && ids.length > 1
      && (owned.length < 5 || ids.length !== 2 || ids[1] !== starter.posts.engineer?.contentId)) {
      invalidSave('The saved purchases are missing their opening milestone.')
    }
    return {
      campaign: {
        runId, revision, mode, seed, layout, points: points + refund, playerColor: playerColor as PlayerColor,
        openingMilestone: milestone, owned, lastVictory, battle, lineDrawn, rewards,
        ...(upgradeGoal && { upgradeGoal }),
        ...(towns && { towns }),
        ...(conquestRace && { conquestRace }),
        ...(conversionReady !== undefined && { conversionReady }),
        ...(onboardings && { onboardings }),
        ...(trackedQuest && { trackedQuest }),
        ...(questCounts && { questCounts: [questCounts[0], questCounts[1]] as const }),
        ...(wizard && { wizard }),
        ...(phoenixUsed !== undefined && { phoenixUsed }),
        ...(scars && { scars }),
        ...(wizardHp !== undefined && { wizardHp }),
        ...(hotbar && { hotbar }),
        ...(battleArena && { battleArena }),
      },
      rewrite: value.version < campaignVersion,
      ...(legacyTraining && { oldFireballRank: [3, 2, 1].find(n => purchases.has('fireball.cooldown.' + n)) }),
    }
  }

  function encode(campaign: CampaignRecord): EncodedCampaign {
    const encoded = encodeRecord(campaign, catalogs)
    decode(encoded)
    return encoded
  }
  return { assertCompatible, decode, encode }
}

export const campaignCodec = createCampaignCodec(unitCatalogs)
