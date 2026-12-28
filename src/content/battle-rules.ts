import type { Power, PowerList } from './units.ts'

export const baseDamage = 4
export const soldierRadius = 4.5
export const faction = { player: 0, enemy: 1 } as const
export const bolt = { damage: 48, flightTicks: 12, hitRadius: 8 } as const
export const fireArrows = { damage: 8, interval: 10, pulses: 6 } as const
export const lastBlast = { damage: 12, radius: 26 } as const
export const duration = 4
export const cooldown = 20
export const reserveTicks = 150

export function canAttack(powers: PowerList): boolean {
  return powers[0].shape !== 'heal' || (powers.length > 1 && powers.some(power => power.shape !== 'heal'))
}

export function actionFrame(power: Power): number {
  return power.impactTick - (power.shape === 'arrow' ? power.flightTicks : 0)
}

export const siteTactics = {
  gustTicks: 90, cinderTicks: 120, cinderPace: .4, volleyTicks: 24, chargeTicks: 120,
} as const
