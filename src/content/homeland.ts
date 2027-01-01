export const nativeBonusPercent = 3

// Keep the signed rounding error in hundredths of an HP on the victim.
// This lets a swarm share one bonus without changing HP, healing or kill thresholds on every hit.
export function terrainDamage(remainders: Map<number, number>, target: number, damage: number,
  nativeAttack: boolean, nativeDefense: boolean): number {
  if (nativeAttack === nativeDefense || !damage) return damage
  const change = damage * (nativeAttack ? nativeBonusPercent : -nativeBonusPercent) + (remainders.get(target) ?? 0)
  const whole = Math.round(change / 100)
  const remainder = change - whole * 100
  if (remainder) remainders.set(target, remainder)
  else remainders.delete(target)
  return damage + whole
}
