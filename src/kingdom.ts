import type { Race } from './content/races.ts'
import type { Ability } from './progression.ts'
import { stepMs } from './world-core.ts'
import type { Town } from './kingdom-army.ts'

export * from './kingdom-army.ts'

export type KingdomAction = { kind: 'raise' | 'convert' | 'ally', id: number, race: Race }
  | { kind: 'teleport', id: number } | { kind: 'capital', id: number }
export type KingdomState = {
  towns: readonly Town[]
  points: number
  tick: number
  conversionReady: number
  abilities: ReadonlySet<Ability>
  races: readonly Race[]
  nearby: ReadonlySet<number>
  capacity: number
  originalLevel?: number
}

export const conversionTicks = Math.round(60000 / stepMs)

export function updateTown(towns: readonly Town[], town: Town): Town[] {
  const others = towns.filter(t => t.id !== town.id)
  if (town.capital) {
    const index = others.findIndex(t => t.capital)
    if (index >= 0) {
      const { capital, ...former } = others[index]
      others[index] = former
    }
  }
  return [...others, town]
}

export function foundingLevel(originalLevel: number, capacity: number, abilities: ReadonlySet<Ability>) {
  const restored = abilities.has('reconstruction') ? Math.floor(originalLevel / 2) : 1
  return Math.min(capacity, Math.max(1, restored))
}

export function townGrowth(level: number, { capacity, abilities, originalLevel }: Pick<KingdomState, 'capacity' | 'abilities' | 'originalLevel'>) {
  if (level >= capacity) return
  if (!level) return { level: foundingLevel(originalLevel ?? 1, capacity, abilities), cost: 1 }
  let cost = 1, next = 1
  for (let n = 1; n <= level; n *= 2) [cost, next] = [next, cost + next]
  const factor = abilities.has('greatArchitect') ? 4 : 2
  return { level: Math.min(capacity, level * factor), cost: abilities.has('prosperity') ? Math.ceil(cost / 2) : cost }
}

type KingdomBlock = 'spell' | 'site' | 'origin' | 'distance' | 'faction' | 'cooldown' | 'cap' | 'points'
type Cast = { kind: 'raise' | 'convert' | 'capital' | 'ally', town: Town, cost: number } | { kind: 'teleport', id: number }

export const kingdomSpells = { raise: 'raiseSettlement', convert: 'transfiguration', teleport: 'teleport', capital: 'capital', ally: 'alliance' } as const

function resolveCast(action: KingdomAction, state: KingdomState): Cast | KingdomBlock {
  const { towns, nearby, abilities, races } = state
  const { id, kind } = action
  if (!abilities.has(kingdomSpells[kind])) return 'spell'
  if (!state.capacity) return 'site'
  const town = towns.find(site => site.id === id)
  if (kind === 'teleport') {
    if (!town) return 'site'
    if (!abilities.has('returnHome') && !towns.some(site => site.id !== id && nearby.has(site.id))) return 'origin'
    return { kind, id }
  }
  if (!nearby.has(id) && !abilities.has('omnipresence')) return 'distance'
  if (kind === 'capital') {
    if (!town || town.capital) return 'site'
    return { kind, town: { ...town, capital: true }, cost: 0 }
  }
  const { race } = action
  if (kind === 'ally' || kind === 'convert') {
    if (!town) return 'site'
    if (town.race === race || !races.includes(race)) return 'faction'
    if (kind === 'ally') {
      if (town.ally === race || !races.includes(town.race)) return 'faction'
      return { kind, town: { ...town, ally: race }, cost: 0 }
    }
    if (!abilities.has('instantTransfiguration') && state.tick < state.conversionReady) return 'cooldown'
    const converted = { ...town, race }
    if (town.ally === race) converted.ally = town.race
    return { kind, town: converted, cost: 0 }
  }
  if (town ? town.race !== race : !races.includes(race)) return 'faction'
  const growth = townGrowth(town?.level ?? 0, state)
  if (!growth) return 'cap'
  if (growth.cost > state.points) return 'points'
  return { kind, town: { ...town, id, race, level: growth.level }, cost: growth.cost }
}

export function kingdomBlock(action: KingdomAction, state: KingdomState) {
  const result = resolveCast(action, state)
  return typeof result === 'string' ? result : undefined
}

export function kingdomAction(action: KingdomAction, state: KingdomState) {
  const result = resolveCast(action, state)
  return typeof result === 'string' ? undefined : result
}
