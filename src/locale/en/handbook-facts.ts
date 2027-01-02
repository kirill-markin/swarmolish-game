export const ground = 'Ground'
export const air = 'Air'
export const hit = 'Hits'
export const miss = 'No hit'
export const blocked = 'No damage'
export const splash = 'Splash only'
export const burn = 'Burn only'
export const direct = 'Targets & damage per hit before armor'
export const damageExamples = 'Damage examples & why'
export const breach = 'Can breach walls and gates'
export const structures = (material: string) => `${material} structures`
export const materialBlocked = (material: string) => `${material} stops this attack even with penetration.`
export const noArmor = 'The target has no armor.'
export const breachMaterials = (names: string[]) => names.join(' · ')
export const gateAndWall = (name: string, gate: number, wall: number) => `${name} gate & wall · ${gate} & ${wall} armor`
export const burnTargets = 'Wood buildings & keeps'
export function materialHit(amount: number, strike: number): string {
  if (amount === strike) return noArmor
  return amount > strike ? 'This attack deals extra damage to this material.' : 'This material resists part of the hit.'
}
export const pierced = 'Penetration ignores all armor.'
export function reduced(penetration: number, left: number, amount: number): string {
  if (amount === 1 && left > 1) return 'Enough armor remains to reduce the hit to the 1 HP minimum.'
  const cause = penetration ? `${penetration} penetration leaves ${left} armor` : `All ${left} armor applies`
  if (left === 1) return `${cause}, halving damage.`
  return `${cause}. Damage is divided by ${left + 1} and rounded.`
}
export const armorBonus = (reason: string) => `${reason} This attack deals extra damage to armored troops.`
export const breachBonus = (reason: string) => `${reason} This attack deals extra damage to gates and walls.`
export const pitchTip = 'Burning Pitch scorches ground troops near the impact.'
export const maxHealthTip = 'Health at full strength.'
export const speedTip = 'Distance traveled per second.'
export const fireDamage = (damage: string, pulses: number) => `${damage} × ${pulses}`
export const result = (label: string, value: string) => `${label} · ${value}`
export const every = 'Interval'
export const reach = 'Range'
export const armor = 'Armor'
export const penetration = 'Penetration'
export const armorTip = 'After penetration, 1 armor halves a hit, 2 cuts it to a third, and 3 to a quarter. A damaging hit always deals at least 1 HP.'
export const penetrationTip = 'Each point ignores one point of armor. Stone still stops ordinary weapons.'
export const targetArmor = (target: string, value: number) => `${target} · ${value}\u00a0armor`
export const troop = 'Troop'
export const canBurn = 'Flammable'
export const fireproof = 'Fireproof'
export const melee = 'Melee'
export const siege = 'Siege'
export const colossi = 'Colossi'
export const arrows = 'Arrows'
export const effective = 'Effective'
export const resists = 'Resisted'
export const arrowTip = 'Ordinary arrows deal no direct damage. Fire Arrows can ignite wooden buildings.'
export const perHit = 'Base damage before armor, materials and combat effects.'
export const attackGap = 'Time between the starts of two attacks.'
export const healGap = 'Time between heals.'
export const reachTip = 'Distance from the edge of the unit to its target.'
export const hpTip = 'Health remaining out of maximum health.'
export const groundTip = 'Troops on foot and fliers that have landed.'
export const airTip = 'Flying troops while they are in the air.'
export const healingTip = 'Restores health to wounded allies. Cannot attack.'
export const fireTip = 'Fire can damage wood even when the direct hit deals no damage.'
export const attacks = 'Against buildings'
export const incoming = 'Incoming attacks'
export const battering = 'Rams & bombers'
export const breachTip = 'Battering Rams and Demolition Demons break gates and walls. Catapults fire over them.'
export const wallArrowTip = 'Arrows cannot damage walls or gates.'
export const woodTip = 'Imps and Peasants can break wood.'
export const stoneTip = 'Stone stops ordinary melee attacks.'
export const colossiTip = 'Colossi can damage both wood and stone.'
export const details = 'Details'
export const volley = 'Arrows per volley'
export const door = 'Doors'
export const doorTypes = 'Wood · Stone in bastion keeps'
export const comparison = (tip: string, change: string) => `${tip}\n${change}`
