export const armor = { unarmored: 0, armored: 3, gate: 5, wall: 7 } as const

// Every point left after penetration adds another base HP bar against this hit.
export function armorDamage(damage: number, defense: number, penetration: number): number {
  return damage > 0 ? Math.max(1, Math.round(damage / (1 + Math.max(0, defense - penetration)))) : 0
}
