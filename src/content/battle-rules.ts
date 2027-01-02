import type { Power, PowerList } from './units.ts'

export const baseDamage = 4
export const soldierRadius = 4.5
export const faction = { player: 0, enemy: 1 } as const
export const bolt = { damage: 40, flightTicks: 12, hitRadius: 8 } as const
export const fireArrows = { damage: 12, interval: 10, pulses: 6 } as const
export const reserveTicks = 150
export const demolitionCooldownTicks = 300

export function canAttack(powers: PowerList): boolean {
  return powers[0].shape !== 'heal' || (powers.length > 1 && powers.some(power => power.shape !== 'heal'))
}

export function canBreach(power: Power): power is Extract<Power, { breach: boolean }> & { breach: true } {
  return 'breach' in power && power.breach
}

export function actionFrame(power: Power): number {
  return power.impactTick - (power.shape === 'arrow' ? power.flightTicks : 0)
}
