import type { Stat } from '../../battle-counts.ts'
import { formatNumber as format } from './format.ts'

export const kingdomTitle = 'My Kingdom'
export const settlementsOwned = 'Settlements'
export const troopsAlive = 'Troops alive'
export const allTime = 'All time'
export const temporaryStats = 'Statistics are temporary. Browser storage is unavailable.'
export const showOnMap = 'Show on map'
export const ruins = 'Ruins'
export const capitalName = (name: string) => `Capital · ${name}`
export const allianceName = (primary: string, ally: string) => `${primary} + ${ally}`
export const settlementOption = (name: string, faction: string, level: number) => `${name} · ${faction} · ★ ${format(level)}`
export const levelLabel = (level: number, cap: number) => `Level ${format(level)} / ${format(cap)}`
const points = (count: number) => `${format(count)} ${count === 1 ? 'point' : 'points'}`
export const balance = (amount: number) => `${points(amount)} available`
export const growth = (level: number, next: number, cost: number) => `★ ${format(level)} → ★ ${format(next)} · ${points(cost)}`
export const aim = (name: string) => `Aim ${name} on map`
export const chooseFaction = 'Choose a faction'
export const sameFaction = 'This settlement already belongs to that faction.'
export const unlockFaction = 'Unlock a troop from this faction first.'
export const futureFaction = 'This faction is still in development.'
export const needsTown = 'Found a settlement here first.'
export const blockedConstruction = (name: string) => `The new layout for ${name} would extend into a crater or lake.`
export const alreadyCapital = 'This is already your capital.'
export const alreadyAllied = 'This settlement already supports both factions.'
export const conquestPrompt = 'After each capture, found a free settlement of the chosen faction or leave the site in ruins.'
export const teleport = 'Bring the wizard here instantly.'
export const capitalBenefit = 'Triple this settlement’s army bonuses and contribution to kingdom development.'
export const replaceCapital = (name: string) => `Move the 3× army and development bonuses here from ${name}.`
export const sacrifice = 'Second Life will sacrifice your capital to revive the wizard.'
export const allyBenefit = 'Both factions receive the full army bonuses.'
export const conquest = 'Divine Conquest'
export const conquestMode = (mode: string) => `Divine Conquest · ${mode}`
export const currentMode = (mode: string) => `Current mode · ${mode}`
export const conquestOff = 'Off · Leave ruins'
export const conquestAs = (faction: string) => `Settle as ${faction} · Free`
export const keepLevel = (seconds: number) => `Keep the level. Recharge in ${format(seconds)} s.`
export const instant = 'Keep the level. No recharge.'
export const growthBonus = (limit: number, health: number, damage: number) =>
  `+${format(limit)}% base troop limits · +${format(health)}% base HP and healing · +${format(damage)}% base attack damage`
export const learn = (spell: string) => `Learn ${spell} in Upgrades.`
export const cooldown = (seconds: number) => `Ready in ${format(seconds)} s of play.`
export const unlock = 'Unlock a troop from another faction first.'
export const blocked = {
  origin: 'Move the wizard near another of your settlements.',
  distance: 'Move the wizard closer.',
  points: 'Capture more settlements to earn points.',
  cap: 'This settlement is at its maximum level.',
  site: 'This site cannot support a settlement.',
}
export const armyBonuses = 'Kingdom bonuses'
export const factionBonus = (faction: string, limit: number, health: number, damage: number) =>
  `${faction} · ${growthBonus(limit, health, damage)}`
export const conquestBonus = (bonus: number) => `Up to +${points(bonus)} per capture, capped at half the base reward`
export const presence = 'Summon any unlocked troop near your settlements.'
export const borderlands = 'Summon troops anywhere on your land.'
export const towers = 'Cast ordinary spells near settlements.'
export const empire = 'Summon troops and cast any spell anywhere on your land.'
export const groups: Record<Stat, string> = {
  summoned: 'Troops summoned',
  fallen: 'Troops fallen',
  hits: 'Hits landed',
  killed: 'Enemies defeated',
  destroyed: 'Buildings destroyed',
}
export const hits = new Map([
  ['melee', 'melee'], ['blast', 'blast'], ['arrow', 'arrow'], ['fire', 'fire'],
])
export const chooseSettlement = 'Choose a captured region.'
export const captureFirst = 'Capture this region first.'
export const autoFound = (name: string, level: number) => `Divine Conquest · ${name} rebuilt at ★ ${level}`
export const secondLife = (name: string) => `Second Life · You sacrificed ${name} to return. Choose a new capital.`
