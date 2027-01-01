import type { Race } from './content/races.ts'
import type { Ability } from './progression.ts'
import { stepMs } from './world-core.ts'

export type Town = { id: number, race: Race, level: number }
export type KingdomAction = { kind: 'raise' | 'convert', id: number, race: Race } | { kind: 'teleport', id: number }
export type KingdomState = {
  towns: readonly Town[]
  points: number
  tick: number
  conversionReady: number
  abilities: ReadonlySet<Ability>
  races: readonly Race[]
  nearby: ReadonlySet<number>
  capacity: number
}

export const conversionTicks = Math.round(60000 / stepMs)

function strength(level: number) {
  return 1 + Math.ceil(Math.log2(level))
}

export function townGrowth(level: number, capacity: number) {
  if (level >= capacity) return
  let cost = 1, next = 1
  for (let n = 1; n <= level; n *= 2) [cost, next] = [next, cost + next]
  return { level: Math.min(capacity, level ? level * 2 : 1), cost }
}

export function kingdomBonuses(towns: readonly Town[]): Record<Race, number> {
  const bonuses = { humans: 0, demons: 0 }
  for (const town of towns) bonuses[town.race] += strength(town.level)
  return bonuses
}

export function kingdomLimit(base: number, bonus: number) {
  return base * (1 + bonus)
}

export function kingdomHealth(base: number, bonus: number) {
  return Math.round(base * (1 + bonus / 2))
}

export function conquestBonus(towns: readonly Town[]) {
  const development = towns.reduce((sum, town) => sum + town.level, 0)
  return Math.floor(Math.sqrt(development))
}

export function conquestPoints(difficulty: number, towns: readonly Town[]) {
  if (difficulty === 1) return 2
  return Math.ceil(Math.sqrt(difficulty / 2)) + conquestBonus(towns)
}

type KingdomBlock = 'spell' | 'site' | 'origin' | 'distance' | 'faction' | 'cooldown' | 'cap' | 'points'
type Cast = { kind: 'raise' | 'convert', town: Town, cost: number } | { kind: 'teleport', id: number }

function resolveCast(action: KingdomAction, state: KingdomState): Cast | KingdomBlock {
  const { towns, nearby, abilities, races } = state
  const { id, kind } = action
  const town = towns.find(site => site.id === id)
  if (kind === 'teleport') {
    if (!abilities.has('teleport')) return 'spell'
    if (!town) return 'site'
    if (!towns.some(site => site.id !== id && nearby.has(site.id))) return 'origin'
    return { kind, id }
  }
  if (!abilities.has(kind === 'convert' ? 'transfiguration' : 'raiseSettlement')) return 'spell'
  if (!nearby.has(id)) return 'distance'
  const { race } = action
  if (kind === 'convert') {
    if (!town) return 'site'
    if (town.race === race || !races.includes(race)) return 'faction'
    if (state.tick < state.conversionReady) return 'cooldown'
    return { kind, town: { ...town, race }, cost: 0 }
  }
  if (town ? town.race !== race : !races.includes(race)) return 'faction'
  const growth = townGrowth(town?.level ?? 0, state.capacity)
  if (!growth) return 'cap'
  if (growth.cost > state.points) return 'points'
  return { kind, town: { id, race, level: growth.level }, cost: growth.cost }
}

export function kingdomBlock(action: KingdomAction, state: KingdomState) {
  const result = resolveCast(action, state)
  return typeof result === 'string' ? result : undefined
}

export function kingdomAction(action: KingdomAction, state: KingdomState) {
  const result = resolveCast(action, state)
  return typeof result === 'string' ? undefined : result
}
