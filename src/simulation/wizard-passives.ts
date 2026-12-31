import { spellStatus, type Spell } from '../content/spells.ts'
import { wizardHealth } from '../wizard.ts'
import { stepMs } from '../world-core.ts'
import type { Level } from '../world.ts'

export type WizardLife = {
  hp: number
  vulnerable: boolean
  recoverAt: number
  phoenixUsed?: boolean
  revivedAt?: number
  harvest?: { until: number, kills: number, losses: number }
}

export const phoenixRadius = 120
const second = Math.round(1000 / stepMs)

export function recoverWizard(life: WizardLife, abilities: Level['abilities'], tick: number) {
  if (!life.vulnerable || !life.hp || tick < life.recoverAt || life.hp >= wizardHealth(abilities)) return
  life.hp++
  life.recoverAt = tick + (abilities?.has('regeneration') ? second / 2 : second)
}

export function reviveWizard(life: WizardLife, abilities: Level['abilities'], tick: number): boolean {
  if (life.hp || life.phoenixUsed || !abilities?.has('phoenix')) return false
  life.hp = wizardHealth(abilities)
  life.phoenixUsed = true
  life.revivedAt = tick
  return true
}

export function phoenixWard(life: WizardLife, tick: number): boolean {
  return life.revivedAt !== undefined && tick - life.revivedAt < second
}

type Cooldowns = Partial<Record<Spell, number>>

// All districts contribute to the same budget. Aggregate once per battle tick,
// independently of how many troops are caught by a single attack.
export function harvestDeaths(life: WizardLife, tick: number, level: Pick<Level, 'abilities' | 'upgrades'>,
  castAt: Cooldowns, kills: number, losses: number, flash: (kind: 'bloodSacrifice' | 'soulHarvest') => void) {
  if (!life.hp) return
  if (!life.harvest || tick >= life.harvest.until) life.harvest = { until: tick + 5 * second, kills: 0, losses: 0 }
  const budget = life.harvest
  if (losses && budget.losses < 40) {
    const before = Math.floor(budget.losses / 10)
    budget.losses = Math.min(40, budget.losses + losses)
    const heal = Math.floor(budget.losses / 10) - before
    const cap = wizardHealth(level.abilities)
    if (heal && life.hp < cap) {
      life.hp = Math.min(cap, life.hp + heal)
      flash('bloodSacrifice')
    }
  }
  if (!kills || budget.kills >= 20) return
  const spent = Math.min(kills, 20 - budget.kills)
  const reserve = !!level.abilities?.has('magicReserve')
  let reduced = false
  for (const id of Object.keys(castAt) as Spell[]) {
    const start = castAt[id]!
    if (!spellStatus(id, level.upgrades, reserve, start, tick).cooldown) continue
    castAt[id] = start - spent * second / 10
    reduced = true
  }
  if (reduced) {
    budget.kills += spent
    flash('soulHarvest')
  }
}
