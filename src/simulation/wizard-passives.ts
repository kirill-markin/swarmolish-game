import { spellCatalog, spellStatus, type Spell } from '../content/spells.ts'
import { bloodSacrificeLosses, soulHarvestKills, wizardHealth, wizardRecoveryHp } from '../wizard.ts'
import { stepMs } from '../world-core.ts'
import type { Level } from '../world.ts'

export type WizardLife = {
  hp: number
  vulnerable: boolean
  recoverAt: number
  phoenixUsed?: boolean
  revivedAt?: number
  harvest?: { kills: number, losses: number, soulReadyAt: number, bloodReadyAt: number }
}

export const phoenixRadius = 120
const second = Math.round(1000 / stepMs)

export function recoverWizard(life: WizardLife, abilities: Level['abilities'], tick: number) {
  const cap = wizardHealth(abilities)
  if (!life.vulnerable || !life.hp || tick < life.recoverAt || life.hp >= cap) return
  life.hp = Math.min(cap, life.hp + wizardRecoveryHp)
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

const harvestDelay = 15 * second

function refundCharge(castAt: Cooldowns, reserve: boolean, tick: number): boolean {
  for (const id of (Object.keys(castAt) as Spell[]).reverse()) {
    if (spellCatalog[id].tier !== 'common') continue
    const status = spellStatus(id, reserve, castAt[id], tick)
    if (status.charges === status.capacity) continue
    castAt[id] = status.refundedAt
    return true
  }
  return false
}

// All districts share the wizard's counters. A mass casualty event pays at most once per passive.
export function harvestDeaths(life: WizardLife, tick: number, level: Pick<Level, 'abilities'>,
  castAt: Cooldowns, kills: number, losses: number, flash: (kind: 'bloodSacrifice' | 'soulHarvest') => void) {
  if (!life.hp) return
  const harvest = life.harvest ??= { kills: 0, losses: 0, soulReadyAt: 0, bloodReadyAt: 0 }
  if (losses && tick >= harvest.bloodReadyAt) {
    harvest.losses += losses
    if (harvest.losses >= bloodSacrificeLosses) {
      harvest.losses = 0
      const cap = wizardHealth(level.abilities)
      if (life.hp < cap) {
        life.hp = Math.min(cap, life.hp + cap / 2)
        harvest.bloodReadyAt = tick + harvestDelay
        flash('bloodSacrifice')
      }
    }
  }
  if (!kills || tick < harvest.soulReadyAt) return
  harvest.kills += kills
  if (harvest.kills < soulHarvestKills) return
  harvest.kills = 0
  if (refundCharge(castAt, !!level.abilities?.has('magicReserve'), tick)) {
    harvest.soulReadyAt = tick + harvestDelay
    flash('soulHarvest')
  }
}
