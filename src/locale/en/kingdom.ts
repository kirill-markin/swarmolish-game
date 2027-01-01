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
export const raise = (level: number, cost: number) => `Grow to ★ ${format(level)} · ${points(cost)}`
export const found = (faction: string, level: number, cost: number) => `Settle as ${faction} · ★ ${format(level)} · ${points(cost)}`
export const convert = (faction: string) => `Change to ${faction} · Free`
export const teleport = 'Bring the wizard here instantly.'
export const moveCapital = 'Make capital'
export const capitalBenefit = 'Triple this settlement’s army bonuses and contribution to kingdom development.'
export const replaceCapital = (name: string) => `Move the 3× army and development bonuses here from ${name}.`
export const sacrifice = 'Second Life will sacrifice your capital to revive the wizard.'
export const ally = (faction: string) => `Ally with ${faction}`
export const allyBenefit = 'Both factions receive the full army bonuses.'
export const conquest = 'Divine Conquest · Rebuild after capture'
export const conquestOff = 'Off · Leave ruins'
export const conquestAs = (faction: string) => `Settle as ${faction} · Free`
export const keepLevel = (seconds: number) => `Keep the level. Recharge in ${format(seconds)} s.`
export const instant = 'Keep the level. No recharge.'
export const growthBonus = (limit: number, health: number) => `+${format(limit)}% base troop limits · +${format(health)}% base health`
export const learn = (spell: string) => `Learn ${spell} in Upgrades.`
export const cooldown = (seconds: number) => `Ready in ${format(seconds)} s of play.`
export const unlock = 'Unlock a troop from this faction first.'
export const blocked = {
  origin: 'Move the wizard near another of your settlements.',
  distance: 'Move the wizard closer.',
  points: 'Capture more settlements to earn points.',
  cap: 'This settlement is at its maximum level.',
  site: 'This site cannot support a settlement.',
}
export const armyBonuses = 'Kingdom bonuses'
export const factionBonus = (faction: string, limit: number, health: number) =>
  `${faction} · +${format(limit)}% troop limits · +${format(health)}% health`
export const conquestBonus = (bonus: number) => `+${points(bonus)} per new capture`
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
