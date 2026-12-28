import type { Race, Tier } from './races.ts'

// The snapshot IDs stay fixed when the unlock order changes.
export const unit = {
  infantry: 0, archer: 1, worker: 2,
  infantryVeteran: 3, archerVeteran: 4, infantryElite: 5, archerElite: 6,
  medic: 7, engineer: 8, fast: 9, flier: 10,
  greatsword: 11, greatswordVeteran: 12, greatswordElite: 13, legendary: 14,
} as const
export type UnitId = typeof unit[keyof typeof unit]
export const greatswords = [unit.greatsword, unit.greatswordVeteran, unit.greatswordElite] as const

export const baseDamage = 4
export type Body = Readonly<{ radius: number, speed: number, maxHp: number }>
export type Movement = Readonly<{ kind: 'ground' | 'mounted' } | { kind: 'flight', altitude: number }>

// Trigger measures the gap between body edges. The first windup frame is tick zero.
type ActionTiming = Readonly<{ trigger: number, ticks: number, impactTick: number }>
export type Attack = Readonly<ActionTiming & { damage: number } & (
  | { shape: 'single', wallDamage: number }
  | { shape: 'arrow', flightTicks: number, minRange: number, resumeRange: number, retreatSpeed: number }
  | { shape: 'forwardCircle', areaRadius: number }
)>
export type HealPower = Readonly<ActionTiming & { shape: 'heal', amount: number }>
export type Power = Attack | HealPower

type Line = 'worker' | 'infantry' | 'ranged' | 'medic' | 'engineer' | 'fast' | 'flier' | 'greatsword' | 'legendary'
export type UnitAppearance = Readonly<{ height: number, silhouette: string } & (
  | { kind: Exclude<Line, 'ranged' | 'greatsword'> | 'archer' }
  | { kind: 'armoredGuard', tier: Tier }
)>
type UnitProgression = Readonly<{
  line: Line
  rank: 1 | 2 | 3
  unlockRank: number
  previousRank: UnitId | null
  spawnCooldownTicks: number
}>
type UnitVariant = Readonly<{
  name: string
  job: string
  appearance: UnitAppearance
  body: Body
  movement: Movement
  powers: readonly [Power, ...Power[]]
}>
export type UnitDefinition = UnitProgression & UnitVariant

export function wallAttack(spec: Pick<UnitDefinition, 'movement' | 'powers'>) {
  const power = spec.powers[0]
  return power.shape === 'single' && spec.movement.kind !== 'flight' ? power : undefined
}

function defineUnit<const Human extends UnitVariant, const Demon extends UnitVariant>(
  progression: UnitProgression, variants: { humans: Human, demons: Demon },
) {
  return {
    humans: { ...progression, ...variants.humans },
    demons: { ...progression, ...variants.demons },
  } as const
}

const ground = { kind: 'ground' } as const
const soldierRadius = 4.5
const guardRadius = 3 * soldierRadius
const guardHeight = 63

const units = {
  [unit.worker]: /* @__PURE__ */ defineUnit({ line: 'worker', rank: 1, unlockRank: 1, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Peasant', job: 'Swarm exposed targets with cheap pitchfork jabs.',
      appearance: { kind: 'worker', height: 17, silhouette: 'A rolled hat brim, patched smock and two-tine fork.' },
      body: { radius: 3.5, speed: 2.1, maxHp: 14 }, movement: ground,
      powers: [{ shape: 'single', trigger: 3, damage: 2, wallDamage: 1, ticks: 32, impactTick: 10 }],
    },
    demons: {
      name: 'Imp', job: 'Slip into narrow gaps and chip away with quick claws.',
      appearance: { kind: 'worker', height: 10, silhouette: 'A tiny crouched body with tall ears and a hook tail.' },
      body: { radius: 2.5, speed: 2.5, maxHp: 10 }, movement: ground,
      powers: [{ shape: 'single', trigger: 2, damage: 1, wallDamage: 1, ticks: 27, impactTick: 8 }],
    },
  }),
  [unit.infantry]: /* @__PURE__ */ defineUnit({ line: 'infantry', rank: 1, unlockRank: 2, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Infantry', job: 'Close quickly and hold the line with short sword strikes.',
      appearance: { kind: 'infantry', height: 21, silhouette: 'A crested helmet with a short sword and trailing pennant.' },
      body: { radius: soldierRadius, speed: 2.4, maxHp: 40 }, movement: ground,
      powers: [{ shape: 'single', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 23, impactTick: 7 }],
    },
    demons: {
      name: 'Cinderblade', job: 'Rush unprotected flanks with a hooked blade.',
      appearance: { kind: 'infantry', height: 21, silhouette: 'Sloping shoulders, a chipped brow horn and a short hook blade.' },
      body: { radius: soldierRadius, speed: 2.6, maxHp: 36 }, movement: ground,
      powers: [{ shape: 'single', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 22, impactTick: 7 }],
    },
  }),
  [unit.archer]: /* @__PURE__ */ defineUnit({ line: 'ranged', rank: 1, unlockRank: 3, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Archer', job: 'Volley from behind the first line and back away from melee.',
      appearance: { kind: 'archer', height: 21, silhouette: 'A shortbow, pointed cap and hip quiver.' },
      body: { radius: soldierRadius, speed: 2, maxHp: 24 }, movement: ground,
      powers: [{
        shape: 'arrow', minRange: 25, resumeRange: 40, trigger: 72, retreatSpeed: 0.6,
        damage: baseDamage, ticks: 42, impactTick: 21, flightTicks: 9,
      }],
    },
    demons: {
      name: 'Ashbow', job: 'Fire quick volleys through gate openings.',
      appearance: { kind: 'archer', height: 21, silhouette: 'A low hood and bow made from a split horn.' },
      body: { radius: soldierRadius, speed: 2.2, maxHp: 22 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 68, damage: baseDamage, ticks: 38, impactTick: 18,
        flightTicks: 9, minRange: 23, resumeRange: 37, retreatSpeed: 0.65,
      }],
    },
  }),
  [unit.infantryVeteran]: /* @__PURE__ */ defineUnit({ line: 'infantry', rank: 2, unlockRank: 4, previousRank: unit.infantry, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Bridge Warden', job: 'Hold a breach under return fire with heavier armor and a thrusting spear.',
      appearance: { kind: 'infantry', height: 27, silhouette: 'A tall rectangular shield, kettle helmet and short spear.' },
      body: { radius: 5.5, speed: 2.25, maxHp: 76 }, movement: ground,
      powers: [{ shape: 'single', trigger: 6, damage: 7, wallDamage: 2, ticks: 26, impactTick: 9 }],
    },
    demons: {
      name: 'Clinker Mauler', job: 'Force a way into packed formations with heavy hammer blows.',
      appearance: { kind: 'infantry', height: 26, silhouette: 'A hunched back under stacked slag plates and a one-sided hammer.' },
      body: { radius: 5.5, speed: 2.4, maxHp: 65 }, movement: ground,
      powers: [{ shape: 'single', trigger: 4, damage: 9, wallDamage: 3, ticks: 26, impactTick: 9 }],
    },
  }),
  [unit.archerVeteran]: /* @__PURE__ */ defineUnit({ line: 'ranged', rank: 2, unlockRank: 5, previousRank: unit.archer, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Yew Longbow', job: 'Outrange ordinary archers and shoot into open courtyards.',
      appearance: { kind: 'archer', height: 30, silhouette: 'A straight-backed archer under a long, narrow bow and split cape.' },
      body: { radius: 5, speed: 1.95, maxHp: 38 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 94, damage: 8, ticks: 45, impactTick: 22,
        flightTicks: 10, minRange: 27, resumeRange: 43, retreatSpeed: 0.6,
      }],
    },
    demons: {
      name: 'Spinecaster', job: 'Keep up sustained fire as melee troops advance.',
      appearance: { kind: 'archer', height: 27, silhouette: 'A downturned beak, ribbed bracer and backward-pointing spine rack.' },
      body: { radius: 5, speed: 2.2, maxHp: 34 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 82, damage: 7, ticks: 32, impactTick: 14,
        flightTicks: 8, minRange: 23, resumeRange: 36, retreatSpeed: 0.7,
      }],
    },
  }),
  [unit.medic]: /* @__PURE__ */ defineUnit({ line: 'medic', rank: 1, unlockRank: 6, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Lantern Medic', job: 'Keep wounded front-line allies fighting from a short distance.',
      appearance: { kind: 'medic', height: 28, silhouette: 'A broad coat with a square satchel and a lantern on a bent pole.' },
      body: { radius: 5, speed: 2, maxHp: 52 }, movement: ground,
      powers: [{ shape: 'heal', trigger: 45, amount: 24, ticks: 44, impactTick: 16 }],
    },
    demons: {
      name: 'Ember Stitcher', job: 'Follow fast allies and patch their wounds at close range.',
      appearance: { kind: 'medic', height: 25, silhouette: 'Four narrow hands, a glowing spool and loops of trailing thread.' },
      body: { radius: 4.5, speed: 2.35, maxHp: 45 }, movement: ground,
      powers: [{ shape: 'heal', trigger: 31, amount: 20, ticks: 32, impactTick: 12 }],
    },
  }),
  [unit.infantryElite]: /* @__PURE__ */ defineUnit({ line: 'infantry', rank: 3, unlockRank: 7, previousRank: unit.infantryVeteran, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Pavise Captain', job: 'Anchor an exposed front with armor and long-reaching polearm strikes.',
      appearance: { kind: 'infantry', height: 33, silhouette: 'A scalloped pavise and a tall polearm with an offset axe head.' },
      body: { radius: 6.5, speed: 2.15, maxHp: 128 }, movement: ground,
      powers: [{ shape: 'single', trigger: 9, damage: 12, wallDamage: 3, ticks: 27, impactTick: 10 }],
    },
    demons: {
      name: 'Kiln Breaker', job: 'Trade rapid, heavy cleaver hits with heavily armored troops.',
      appearance: { kind: 'infantry', height: 34, silhouette: 'A flared furnace apron, one chimney shoulder and two slab cleavers.' },
      body: { radius: 6.5, speed: 2.35, maxHp: 104 }, movement: ground,
      powers: [{ shape: 'single', trigger: 6, damage: 16, wallDamage: 5, ticks: 25, impactTick: 8 }],
    },
  }),
  [unit.archerElite]: /* @__PURE__ */ defineUnit({ line: 'ranged', rank: 3, unlockRank: 8, previousRank: unit.archerVeteran, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Tower Arbalist', job: 'Deliver heavy bolts from the safest available firing lane.',
      appearance: { kind: 'archer', height: 32, silhouette: 'A low, wide crossbow with a foot stirrup and a tall bolt case.' },
      body: { radius: 6, speed: 1.8, maxHp: 65 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 112, damage: 19, ticks: 52, impactTick: 25,
        flightTicks: 9, minRange: 31, resumeRange: 49, retreatSpeed: 0.55,
      }],
    },
    demons: {
      name: 'Crucible Spitter', job: 'Sustain heavy ranged pressure without a long reload.',
      appearance: { kind: 'archer', height: 34, silhouette: 'A suspended crucible chest and a narrow, raised firing spout.' },
      body: { radius: 6, speed: 1.95, maxHp: 58 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 98, damage: 15, ticks: 35, impactTick: 15,
        flightTicks: 8, minRange: 26, resumeRange: 42, retreatSpeed: 0.65,
      }],
    },
  }),
  [unit.engineer]: /* @__PURE__ */ defineUnit({ line: 'engineer', rank: 1, unlockRank: 9, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Wedgewright', job: 'Open breaches with a portable screw ram braced against the wall.',
      appearance: { kind: 'engineer', height: 30, silhouette: 'A squat brace frame topped by a long horizontal screw and iron wedge.' },
      body: { radius: 7, speed: 1.65, maxHp: 112 }, movement: ground,
      powers: [{ shape: 'single', trigger: 5, damage: 6, wallDamage: 28, ticks: 40, impactTick: 23 }],
    },
    demons: {
      name: 'Slag Auger', job: 'Chew through masonry with repeated short drills.',
      appearance: { kind: 'engineer', height: 29, silhouette: 'A low harness with a tapered drill and a hooked counterweight tail.' },
      body: { radius: 6.5, speed: 1.85, maxHp: 96 }, movement: ground,
      powers: [{ shape: 'single', trigger: 4, damage: 7, wallDamage: 22, ticks: 30, impactTick: 14 }],
    },
  }),
  [unit.fast]: /* @__PURE__ */ defineUnit({ line: 'fast', rank: 1, unlockRank: 10, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Reed Lancer', job: 'Ride around a flank and reach exposed back-line units with a long lance.',
      appearance: { kind: 'fast', height: 38, silhouette: 'A low rider, streaming reed pennant and lance carried over a long horse.' },
      body: { radius: 9, speed: 3.25, maxHp: 148 }, movement: { kind: 'mounted' },
      powers: [{ shape: 'single', trigger: 12, damage: 21, wallDamage: 3, ticks: 34, impactTick: 10 }],
    },
    demons: {
      name: 'Flint Jackal', job: 'Run through smaller gaps to harry isolated ranged troops.',
      appearance: { kind: 'fast', height: 24, silhouette: 'A low four-legged runner with split foreclaws and flint along its spine.' },
      body: { radius: 6.5, speed: 3.75, maxHp: 98 }, movement: ground,
      powers: [{ shape: 'single', trigger: 4, damage: 17, wallDamage: 2, ticks: 21, impactTick: 6 }],
    },
  }),
  [unit.flier]: /* @__PURE__ */ defineUnit({ line: 'flier', rank: 1, unlockRank: 11, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Kite Skirmisher', job: 'Cross terrain barriers to find an open firing lane.',
      appearance: { kind: 'flier', height: 23, silhouette: 'A cloth diamond wing with a split tail and a slung bow platform.' },
      body: { radius: 7, speed: 2.8, maxHp: 100 }, movement: { kind: 'flight', altitude: 34 },
      powers: [{
        shape: 'arrow', trigger: 84, damage: 14, ticks: 39, impactTick: 18,
        flightTicks: 9, minRange: 23, resumeRange: 37, retreatSpeed: 0.75,
      }],
    },
    demons: {
      name: 'Hookwing', job: 'Cross obstacles and dive on isolated troops where there is room to land.',
      appearance: { kind: 'flier', height: 25, silhouette: 'A crescent wing with hooked tips and long folded talons.' },
      body: { radius: 7, speed: 3.15, maxHp: 121 }, movement: { kind: 'flight', altitude: 38 },
      powers: [{ shape: 'single', trigger: 7, damage: 23, wallDamage: 3, ticks: 27, impactTick: 9 }],
    },
  }),
  [unit.greatsword]: /* @__PURE__ */ defineUnit({ line: 'greatsword', rank: 1, unlockRank: 12, previousRank: null, spawnCooldownTicks: 300 }, {
    humans: {
      name: 'Squire', job: 'Break the first packed line with a broad, deliberate greatsword sweep.',
      appearance: { kind: 'armoredGuard', tier: 0, height: guardHeight, silhouette: 'Heavy plate, a broad hat brim and an oversized silver blade.' },
      body: { radius: guardRadius, speed: .9, maxHp: 800 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 26, damage: 72, ticks: 52, impactTick: 21 }],
    },
    demons: {
      name: 'Horn Squire', job: 'Close on dense melee troops and clear space with a single wide slash.',
      appearance: { kind: 'armoredGuard', tier: 0, height: guardHeight, silhouette: 'Short horns, a wide red cloak and an oversized ember blade.' },
      body: { radius: guardRadius, speed: 1.05, maxHp: 760 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 26, damage: 80, ticks: 54, impactTick: 21 }],
    },
  }),
  [unit.greatswordVeteran]: /* @__PURE__ */ defineUnit({ line: 'greatsword', rank: 2, unlockRank: 13, previousRank: unit.greatsword, spawnCooldownTicks: 450 }, {
    humans: {
      name: 'Knight', job: 'Stay in the largest melee cluster and recover sooner between sweeps.',
      appearance: { kind: 'armoredGuard', tier: 1, height: guardHeight, silhouette: 'Heavy plate, a closed visor and a long mantle behind the blade.' },
      body: { radius: guardRadius, speed: 1, maxHp: 1120 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 29, damage: 100, ticks: 45, impactTick: 21 }],
    },
    demons: {
      name: 'Hellguard', job: 'Pursue shifting formations and cut down their middle ranks.',
      appearance: { kind: 'armoredGuard', tier: 1, height: guardHeight, silhouette: 'A violet face with medium hooked horns above a scalloped cloak.' },
      body: { radius: guardRadius, speed: 1.15, maxHp: 1080 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 29, damage: 111, ticks: 47, impactTick: 21 }],
    },
  }),
  [unit.greatswordElite]: /* @__PURE__ */ defineUnit({ line: 'greatsword', rank: 3, unlockRank: 14, previousRank: unit.greatswordVeteran, spawnCooldownTicks: 600 }, {
    humans: {
      name: 'Crown champion', job: 'Hold a breach against whole waves with the fastest and widest human greatsword strike.',
      appearance: { kind: 'armoredGuard', tier: 2, height: guardHeight, silhouette: 'A stepped crown on a closed helm above broad plate and a silver greatsword.' },
      body: { radius: guardRadius, speed: 1.1, maxHp: 1440 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 32, damage: 132, ticks: 40, impactTick: 21 }],
    },
    demons: {
      name: 'Pit sovereign', job: 'Chase down the densest part of a horde and cleave across several ranks.',
      appearance: { kind: 'armoredGuard', tier: 2, height: guardHeight, silhouette: 'Tall horns framing a crown above a ragged cloak and ember greatsword.' },
      body: { radius: guardRadius, speed: 1.25, maxHp: 1380 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 32, damage: 147, ticks: 42, impactTick: 21 }],
    },
  }),
  [unit.legendary]: /* @__PURE__ */ defineUnit({ line: 'legendary', rank: 1, unlockRank: 15, previousRank: null, spawnCooldownTicks: 1050 }, {
    humans: {
      name: 'Bridge Bell', job: 'Lead a siege through heavy fire and crack masonry with a swinging bell ram.',
      appearance: { kind: 'legendary', height: 78, silhouette: 'A walking trestle with two wide stone feet and a bronze bell hung on chains.' },
      body: { radius: 19, speed: 1.15, maxHp: 1720 }, movement: ground,
      powers: [{ shape: 'single', trigger: 15, damage: 152, wallDamage: 100, ticks: 57, impactTick: 27 }],
    },
    demons: {
      name: 'Gorge Maw', job: 'Sweep an entire approach with a crushing bite across a wide arc.',
      appearance: { kind: 'legendary', height: 70, silhouette: 'A broad, legged jaw of basalt with a narrow ridge of glowing teeth.' },
      body: { radius: 18, speed: 1.4, maxHp: 1650 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 15, areaRadius: 36, damage: 195, ticks: 55, impactTick: 25 }],
    },
  }),
} as const satisfies Record<UnitId, Record<Race, UnitDefinition>>

export const unitOrder: readonly UnitId[] = /* @__PURE__ */ orderedUnits()

function orderedUnits(): UnitId[] {
  return Object.values(unit).sort((a, b) => units[a].humans.unlockRank - units[b].humans.unlockRank)
}

export function unitFor<R extends Race, Id extends UnitId>(race: R, id: Id): (typeof units)[Id][R] {
  return units[id][race]
}
