import type { BodyClass, DamageProfile } from './matchups.ts'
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
export type Body = Readonly<{ radius: number, speed: number, maxHp: number, armor?: BodyClass }>
export type Movement = Readonly<{ kind: 'ground' | 'mounted' } | { kind: 'flight', altitude: number, airStrike?: true }>

// Trigger measures the gap between body edges. The first windup frame is tick zero.
type ActionTiming = Readonly<{ trigger: number, ticks: number, impactTick: number }>
export type Attack = Readonly<ActionTiming & { damage: number, profile: DamageProfile } & (
  | { shape: 'single', wallDamage: number }
  | { shape: 'arrow', flightTicks: number, minRange: number, resumeRange: number, retreatSpeed: number }
  | { shape: 'forwardCircle', areaRadius: number, offset?: number, counter?: number }
)>
export type HealPower = Readonly<ActionTiming & { shape: 'heal', amount: number }>
export type Power = Attack | HealPower

type Line = 'worker' | 'infantry' | 'ranged' | 'medic' | 'engineer' | 'fast' | 'flier' | 'greatsword' | 'legendary'
export type UnitAppearance = Readonly<{ height: number } & (
  | { kind: Exclude<Line, 'ranged' | 'greatsword'> | 'archer' }
  | { kind: 'armoredGuard' | 'knight' | 'archangel' | 'hellguard' | 'sovereign', tier: Tier }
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
  appearance: UnitAppearance
  body: Body
  movement: Movement
  powers: readonly [Power, ...Power[]]
}>
export type UnitDefinition = UnitProgression & UnitVariant

export function wallAttack(spec: Pick<UnitDefinition, 'movement' | 'powers'>) {
  const power = spec.powers[0]
  return power.shape === 'single' && power.wallDamage > 0 && spec.movement.kind !== 'flight' ? power : undefined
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
      name: 'Peasant',
      appearance: { kind: 'worker', height: 17 },
      body: { radius: 3.5, speed: 2.1, maxHp: 14 }, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 3, damage: 2, wallDamage: 1, ticks: 32, impactTick: 10 }],
    },
    demons: {
      name: 'Imp',
      appearance: { kind: 'worker', height: 10 },
      body: { radius: 2.5, speed: 2.5, maxHp: 10 }, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 2, damage: 1, wallDamage: 1, ticks: 27, impactTick: 8 }],
    },
  }),
  [unit.infantry]: /* @__PURE__ */ defineUnit({ line: 'infantry', rank: 1, unlockRank: 2, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Infantry',
      appearance: { kind: 'infantry', height: 21 },
      body: { radius: soldierRadius, speed: 2.4, maxHp: 40 }, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 23, impactTick: 7 }],
    },
    demons: {
      name: 'Cinderblade',
      appearance: { kind: 'infantry', height: 21 },
      body: { radius: soldierRadius, speed: 2.6, maxHp: 36 }, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 22, impactTick: 7 }],
    },
  }),
  [unit.archer]: /* @__PURE__ */ defineUnit({ line: 'ranged', rank: 1, unlockRank: 3, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Archer',
      appearance: { kind: 'archer', height: 21 },
      body: { radius: soldierRadius, speed: 2, maxHp: 24 }, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', minRange: 25, resumeRange: 40, trigger: 72, retreatSpeed: 0.6,
        damage: baseDamage, ticks: 42, impactTick: 21, flightTicks: 9,
      }],
    },
    demons: {
      name: 'Ashbow',
      appearance: { kind: 'archer', height: 21 },
      body: { radius: soldierRadius, speed: 2.2, maxHp: 22 }, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', trigger: 68, damage: baseDamage, ticks: 38, impactTick: 18,
        flightTicks: 9, minRange: 23, resumeRange: 37, retreatSpeed: 0.65,
      }],
    },
  }),
  [unit.infantryVeteran]: /* @__PURE__ */ defineUnit({ line: 'infantry', rank: 2, unlockRank: 4, previousRank: unit.infantry, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Bridge Warden',
      appearance: { kind: 'infantry', height: 27 },
      body: { radius: 5.5, speed: 2.25, armor: 'armored', maxHp: 76 }, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 6, damage: 7, wallDamage: 2, ticks: 26, impactTick: 9 }],
    },
    demons: {
      name: 'Clinker Mauler',
      appearance: { kind: 'infantry', height: 26 },
      body: { radius: 5.5, speed: 2.4, armor: 'armored', maxHp: 65 }, movement: ground,
      powers: [{ shape: 'single', profile: 'breaker', trigger: 4, damage: 9, wallDamage: 3, ticks: 26, impactTick: 9 }],
    },
  }),
  [unit.archerVeteran]: /* @__PURE__ */ defineUnit({ line: 'ranged', rank: 2, unlockRank: 5, previousRank: unit.archer, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Yew Longbow',
      appearance: { kind: 'archer', height: 30 },
      body: { radius: 5, speed: 1.95, maxHp: 38 }, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', trigger: 94, damage: 8, ticks: 45, impactTick: 22,
        flightTicks: 10, minRange: 27, resumeRange: 43, retreatSpeed: 0.6,
      }],
    },
    demons: {
      name: 'Spinecaster',
      appearance: { kind: 'archer', height: 27 },
      body: { radius: 5, speed: 2.2, maxHp: 34 }, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', trigger: 82, damage: 7, ticks: 32, impactTick: 14,
        flightTicks: 8, minRange: 23, resumeRange: 36, retreatSpeed: 0.7,
      }],
    },
  }),
  [unit.medic]: /* @__PURE__ */ defineUnit({ line: 'medic', rank: 1, unlockRank: 6, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Lantern Medic',
      appearance: { kind: 'medic', height: 28 },
      body: { radius: 5, speed: 2, maxHp: 52 }, movement: ground,
      powers: [{ shape: 'heal', trigger: 45, amount: 24, ticks: 44, impactTick: 16 }],
    },
    demons: {
      name: 'Ember Stitcher',
      appearance: { kind: 'medic', height: 25 },
      body: { radius: 4.5, speed: 2.35, maxHp: 45 }, movement: ground,
      powers: [{ shape: 'heal', trigger: 31, amount: 20, ticks: 32, impactTick: 12 }],
    },
  }),
  [unit.infantryElite]: /* @__PURE__ */ defineUnit({ line: 'infantry', rank: 3, unlockRank: 7, previousRank: unit.infantryVeteran, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Pavise Captain',
      appearance: { kind: 'infantry', height: 33 },
      body: { radius: 6.5, speed: 2.15, armor: 'armored', maxHp: 128 }, movement: ground,
      powers: [{ shape: 'single', profile: 'breaker', trigger: 9, damage: 12, wallDamage: 3, ticks: 27, impactTick: 10 }],
    },
    demons: {
      name: 'Kiln Breaker',
      appearance: { kind: 'infantry', height: 34 },
      body: { radius: 6.5, speed: 2.35, armor: 'armored', maxHp: 104 }, movement: ground,
      powers: [{ shape: 'single', profile: 'breaker', trigger: 6, damage: 16, wallDamage: 5, ticks: 25, impactTick: 8 }],
    },
  }),
  [unit.archerElite]: /* @__PURE__ */ defineUnit({ line: 'ranged', rank: 3, unlockRank: 8, previousRank: unit.archerVeteran, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Tower Arbalist',
      appearance: { kind: 'archer', height: 32 },
      body: { radius: 6, speed: 1.8, maxHp: 65 }, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bolt', trigger: 112, damage: 19, ticks: 52, impactTick: 25,
        flightTicks: 9, minRange: 31, resumeRange: 49, retreatSpeed: 0.55,
      }],
    },
    demons: {
      name: 'Crucible Spitter',
      appearance: { kind: 'archer', height: 34 },
      body: { radius: 6, speed: 1.95, maxHp: 58 }, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bolt', trigger: 98, damage: 15, ticks: 35, impactTick: 15,
        flightTicks: 8, minRange: 26, resumeRange: 42, retreatSpeed: 0.65,
      }],
    },
  }),
  [unit.engineer]: /* @__PURE__ */ defineUnit({ line: 'engineer', rank: 1, unlockRank: 9, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Wedgewright',
      appearance: { kind: 'engineer', height: 30 },
      body: { radius: 7, speed: 1.65, maxHp: 44 }, movement: ground,
      powers: [{ shape: 'single', profile: 'siege', trigger: 5, damage: 28, wallDamage: 28, ticks: 40, impactTick: 23 }],
    },
    demons: {
      name: 'Slag Auger',
      appearance: { kind: 'engineer', height: 29 },
      body: { radius: 6.5, speed: 1.85, maxHp: 40 }, movement: ground,
      powers: [{ shape: 'single', profile: 'siege', trigger: 4, damage: 22, wallDamage: 22, ticks: 30, impactTick: 14 }],
    },
  }),
  [unit.fast]: /* @__PURE__ */ defineUnit({ line: 'fast', rank: 1, unlockRank: 10, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Reed Lancer',
      appearance: { kind: 'fast', height: 38 },
      body: { radius: 9, speed: 3.25, maxHp: 148 }, movement: { kind: 'mounted' },
      powers: [{ shape: 'single', profile: 'breaker', trigger: 12, damage: 21, wallDamage: 3, ticks: 34, impactTick: 10 }],
    },
    demons: {
      name: 'Flint Jackal',
      appearance: { kind: 'fast', height: 24 },
      body: { radius: 6.5, speed: 3.75, maxHp: 98 }, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 4, damage: 17, wallDamage: 2, ticks: 21, impactTick: 6 }],
    },
  }),
  [unit.flier]: /* @__PURE__ */ defineUnit({ line: 'flier', rank: 1, unlockRank: 11, previousRank: null, spawnCooldownTicks: 0 }, {
    humans: {
      name: 'Kite Skirmisher',
      appearance: { kind: 'flier', height: 23 },
      body: { radius: 7, speed: 2.8, maxHp: 100 }, movement: { kind: 'flight', altitude: 34 },
      powers: [{
        shape: 'arrow', profile: 'bow', trigger: 84, damage: 14, ticks: 39, impactTick: 18,
        flightTicks: 9, minRange: 23, resumeRange: 37, retreatSpeed: 0.75,
      }],
    },
    demons: {
      name: 'Hookwing',
      appearance: { kind: 'flier', height: 25 },
      body: { radius: 7, speed: 3.15, maxHp: 121 }, movement: { kind: 'flight', altitude: 38 },
      powers: [{ shape: 'single', profile: 'blade', trigger: 7, damage: 23, wallDamage: 3, ticks: 27, impactTick: 9 }],
    },
  }),
  [unit.greatsword]: /* @__PURE__ */ defineUnit({ line: 'greatsword', rank: 1, unlockRank: 12, previousRank: null, spawnCooldownTicks: 300 }, {
    humans: {
      name: 'Squire',
      appearance: { kind: 'armoredGuard', tier: 0, height: guardHeight },
      body: { radius: guardRadius, speed: .9, armor: 'armored', maxHp: 800 }, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 10, areaRadius: 26, damage: 72, ticks: 52, impactTick: 21 }],
    },
    demons: {
      name: 'Horn Squire',
      appearance: { kind: 'armoredGuard', tier: 0, height: guardHeight },
      body: { radius: guardRadius, speed: 1.05, armor: 'armored', maxHp: 760 }, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 10, areaRadius: 29, damage: 80, ticks: 54, impactTick: 21 }],
    },
  }),
  [unit.greatswordVeteran]: /* @__PURE__ */ defineUnit({ line: 'greatsword', rank: 2, unlockRank: 13, previousRank: unit.greatsword, spawnCooldownTicks: 450 }, {
    humans: {
      name: 'Knight',
      appearance: { kind: 'knight', tier: 1, height: 56 },
      body: { radius: guardRadius, speed: 2, armor: 'armored', maxHp: 1120 }, movement: { kind: 'mounted' },
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 23, areaRadius: 26, offset: 40, counter: 1.65, damage: 78, ticks: 43, impactTick: 16 }],
    },
    demons: {
      name: 'Hellguard',
      appearance: { kind: 'hellguard', tier: 1, height: 58 },
      body: { radius: guardRadius, speed: 1.15, armor: 'armored', maxHp: 1080 }, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 17, areaRadius: 26, offset: 38, counter: 2, damage: 62, ticks: 47, impactTick: 16 }],
    },
  }),
  [unit.greatswordElite]: /* @__PURE__ */ defineUnit({ line: 'greatsword', rank: 3, unlockRank: 14, previousRank: unit.greatswordVeteran, spawnCooldownTicks: 600 }, {
    humans: {
      name: 'Archangel',
      appearance: { kind: 'archangel', tier: 2, height: 66 },
      body: { radius: guardRadius, speed: 2.45, maxHp: 760 }, movement: { kind: 'flight', altitude: 46, airStrike: true },
      powers: [{ shape: 'single', profile: 'breaker', trigger: 17, damage: 144, wallDamage: 0, ticks: 42, impactTick: 14 }],
    },
    demons: {
      name: 'Pit Sovereign',
      appearance: { kind: 'sovereign', tier: 2, height: 48 },
      body: { radius: guardRadius, speed: 1.25, armor: 'armored', maxHp: 1380 }, movement: ground,
      powers: [{ shape: 'single', profile: 'duel', trigger: 13, damage: 120, wallDamage: 0, ticks: 64, impactTick: 30 }],
    },
  }),
  [unit.legendary]: /* @__PURE__ */ defineUnit({ line: 'legendary', rank: 1, unlockRank: 15, previousRank: null, spawnCooldownTicks: 1050 }, {
    humans: {
      name: 'Bridge Bell',
      appearance: { kind: 'legendary', height: 78 },
      body: { radius: 19, speed: 1.15, maxHp: 120 }, movement: ground,
      powers: [{ shape: 'single', profile: 'siege', trigger: 15, damage: 152, wallDamage: 100, ticks: 57, impactTick: 27 }],
    },
    demons: {
      name: 'Gorge Maw',
      appearance: { kind: 'legendary', height: 70 },
      body: { radius: 18, speed: 1.4, maxHp: 1650 }, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 15, areaRadius: 36, damage: 195, ticks: 55, impactTick: 25 }],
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
