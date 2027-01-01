import type { Race } from './content/races.ts'
import type { Ability } from './progression.ts'

export type Town = { id: number, race: Race, level: number, capital?: true, ally?: Race }

export function kingdomBonuses(towns: readonly Town[], abilities?: ReadonlySet<Ability>) {
  const strength = { humans: 0, demons: 0 }
  for (const town of towns) {
    const bonus = town.level * (town.capital ? 3 : 1)
    strength[town.race] += bonus
    if (town.ally) strength[town.ally] += bonus
  }
  const stats = (bonus: number) => ({
    limit: abilities?.has('militaryEmpire') ? bonus * 2 : bonus,
    health: abilities?.has('blessedLands') ? bonus * 2 : bonus,
    damage: bonus,
  })
  return { humans: stats(strength.humans), demons: stats(strength.demons) }
}

export function kingdomLimit(base: number, bonus: number) {
  return base * (1 + bonus)
}

export function kingdomHealth(base: number, bonus: number) {
  // A Float32 battle checkpoint must still be able to lose a single HP.
  return Math.min(2 ** 24, Math.round(base * (1 + bonus / 2)))
}

export function kingdomDamage(base: number, bonus: number) {
  return Math.round(base * (1 + bonus / 10))
}

export function conquestBonus(towns: readonly Town[]) {
  const development = towns.reduce((sum, town) => sum + town.level * (town.capital ? 3 : 1), 0)
  return Math.floor(Math.sqrt(development))
}

export function conquestPoints(difficulty: number, towns: readonly Town[]) {
  if (difficulty === 1) return 2
  return Math.ceil(Math.sqrt(difficulty / 2)) + conquestBonus(towns)
}
