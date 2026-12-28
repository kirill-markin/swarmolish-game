import { campaignVersion, firstCatalogVersion, invalidSave, object, whole } from './campaign-codec.ts'
import { legacyUnitContentId } from './content/legacy-units.ts'
import { defaultPlayerColor } from './content/player-color.ts'
import { legacyLayout } from './generation/campaign-base.ts'
import { openingMilestones } from './progression.ts'

// Published v1–v3 identities stay fixed even when current keys, slots or prices change.
const legacyFactions = { humans: 52749, demons: 14373 } as const
const legacyPurchases = {
  ability: { shieldWall: 25986, fireArrows: 48135, multishot: 15739, lastBlast: 32671, sappers: 6360, deadeye: 46105, siegecraft: 55521, reserves: 36287 },
  training: { swords: 52603, shields: 40183, volley: 24718, longbows: 57092, march: 7816 },
  spell: { haste: 39246, aegis: 13289, fury: 31964 },
} as const
const frontline = 0
const archer = 1
const starter = 2
const capitalCredit = 1

type LegacyRace = keyof typeof legacyFactions

function purchaseId(value: unknown, race: LegacyRace): number {
  if (!object(value)) invalidSave('The saved campaign has an invalid legacy purchase.')
  const { kind, id, troop } = value
  if (kind === 'unit' && typeof troop === 'number' && troop !== starter) {
    const savedId = legacyUnitContentId(race, troop)
    if (savedId !== undefined) return savedId
  }
  if ((kind === 'ability' || kind === 'training' || kind === 'spell') && typeof id === 'string') {
    const ids: Readonly<Record<string, number>> = legacyPurchases[kind]
    const foreignSpell = kind === 'spell' && (race === 'humans' ? id === 'fury' : id === 'aegis')
    if (!foreignSpell && Object.hasOwn(ids, id)) return ids[id]
  }
  invalidSave('The saved campaign contains an unknown legacy purchase.')
}

export function normalizeLegacyCampaign(value: unknown): unknown {
  if (!object(value) || (value.version !== 1 && value.version !== 2 && value.version !== 3) || !Array.isArray(value.rewards)) {
    invalidSave('The saved campaign has invalid legacy progress fields.')
  }
  const v1 = value.version === 1
  const { race, owned, battle, lineDrawn, revision } = value
  if (race !== 'humans' && race !== 'demons' && (race !== null || v1)) {
    invalidSave('The saved campaign has an unknown legacy faction.')
  }
  const rewards: number[] = []
  for (const purchase of value.rewards) {
    if (!race) invalidSave('The saved campaign has purchases without a faction.')
    if (v1 && !rewards.length) {
      if (!object(purchase) || purchase.kind !== 'unit' || purchase.troop !== archer) {
        invalidSave('The saved v1 campaign is missing its opening purchase.')
      }
      const recruit = legacyUnitContentId(race, frontline)
      if (recruit === undefined) throw new Error('The published front-line recruit has no content ID.')
      rewards.push(recruit)
    } else if (v1 && object(purchase) && purchase.kind === 'unit') {
      invalidSave('The saved v1 campaign contains an extra recruit purchase.')
    }
    rewards.push(purchaseId(purchase, race))
  }

  let { points } = value
  const capturedCapital = Array.isArray(owned) && owned.length > 0
  if (v1 && capturedCapital && !rewards.length && whole(points, 0, Number.MAX_SAFE_INTEGER)) {
    points = Math.min(Number.MAX_SAFE_INTEGER, points + capitalCredit)
  }
  // V1 initialized Humans at the capital before the player took any action.
  const untouched = v1 && race === 'humans' && revision === 0 && lineDrawn === false && points === 0 && !rewards.length
    && Array.isArray(owned) && !owned.length && object(battle) && battle.col === 0 && battle.row === 0
  const openingMilestone = race && rewards.includes(legacyUnitContentId(race, frontline)!)
      && rewards.includes(legacyUnitContentId(race, archer)!)
    ? openingMilestones.expeditionAvailable
    : rewards.length ? openingMilestones.factionLocked : openingMilestones.factionChoice
  return {
    ...value, version: campaignVersion, catalogVersion: firstCatalogVersion, openingMilestone,
    layout: value.version === 3 ? value.layout : legacyLayout,
    race: race === null || untouched ? null : legacyFactions[race],
    playerColor: value.playerColor === undefined ? defaultPlayerColor : value.playerColor,
    points, rewards,
  }
}
