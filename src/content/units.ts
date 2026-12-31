import { stepMs } from '../world-core.ts'
import { role, type CombatRole } from './combat-roles.ts'
import type { BodyClass, DamageProfile } from './matchups.ts'
import { baseDamage, actionFrame, canAttack, soldierRadius } from './battle-rules.ts'
import type { Race, Tier } from './races.ts'

export { baseDamage, actionFrame, canAttack } from './battle-rules.ts'

declare const slotBrand: unique symbol
declare const contentIdBrand: unique symbol
export type UnitSlot = number & { readonly [slotBrand]: true }
export type UnitContentId = number & { readonly [contentIdBrand]: true }

// These shipped slots are also used by recorded battle fixtures.
export const unit = {
  infantry: 0 as UnitSlot, archer: 1 as UnitSlot, worker: 2 as UnitSlot,
  infantryVeteran: 3 as UnitSlot, archerVeteran: 4 as UnitSlot, infantryElite: 5 as UnitSlot, archerElite: 6 as UnitSlot,
  medic: 7 as UnitSlot, engineer: 8 as UnitSlot, fast: 9 as UnitSlot, flier: 10 as UnitSlot,
  greatsword: 11 as UnitSlot, greatswordVeteran: 12 as UnitSlot, greatswordElite: 13 as UnitSlot, legendary: 14 as UnitSlot,
} as const

export type Body = Readonly<{ radius: number, speed: number, maxHp: number, armor?: BodyClass }>
export type Movement = Readonly<{ kind: 'ground' | 'mounted' } | { kind: 'flight', altitude: number, airStrike?: true }>

// Trigger measures the gap between body edges. Ticks measures the interval between starts.
// The first windup frame is tick zero.
type ActionTiming = Readonly<{ trigger: number, ticks: number, impactTick: number }>
export type Attack = Readonly<ActionTiming & { damage: number, profile?: DamageProfile } & (
  | { shape: 'single', wallDamage: number }
  | { shape: 'arrow', flightTicks: number, minRange: number, resumeRange: number, retreatSpeed: number }
  | { shape: 'forwardCircle', areaRadius: number, offset?: number, counter?: number, fixedRadius?: true, radiusAdjustment?: number }
)>
export type HealPower = Readonly<ActionTiming & { shape: 'heal', amount: number }>
export type Power = Attack | HealPower
export type PowerList = readonly [Power, ...Power[]]

export function tuneStrike(powers: PowerList, strike: Attack, damage: number, areaRadius: number | null): PowerList {
  const tuned = strike.shape === 'forwardCircle' && areaRadius !== null ? { ...strike, damage, areaRadius } : { ...strike, damage }
  const [first, ...others] = powers
  return [first === strike ? tuned : first, ...others.map(power => power === strike ? tuned : power)]
}

type Line = 'worker' | 'infantry' | 'ranged' | 'medic' | 'engineer' | 'fast' | 'flier' | 'greatsword' | 'legendary'
export type UnitAppearance = Readonly<{ height: number } & (
  | { kind: Exclude<Line, 'ranged' | 'greatsword'> | 'archer' }
  | { kind: 'armoredGuard' | 'knight' | 'archangel' | 'hellguard' | 'sovereign', tier: Tier }
)>

export const unitArt = [
  'worker', 'infantry', 'archer', 'infantryVeteran', 'archerVeteran', 'medic',
  'infantryElite', 'archerElite', 'engineer', 'fast', 'flier', 'guard0', 'legendary', 'veteranGuard', 'eliteGuard',
] as const
export type UnitArt = typeof unitArt[number]
export type PostRole = keyof typeof unit

export type UnitEntry = Readonly<{
  slot: number
  contentId: number // Keep this ID when renaming or moving an active definition. Reserve it on retirement.
  art: UnitArt
  post?: PostRole
  line: Line
  rank: 1 | 2 | 3
  unlockRank: number
  requires: number | null
  summonLimits?: readonly [number, ...number[]]
  spawnCooldownTicks: number
  name: string
  appearance: UnitAppearance
  combatRole?: CombatRole
  body: Body
  runFps: number
  movement: Movement
  powers: PowerList // Highest priority first among ready powers with a valid target in range.
}>
export type UnitDefinition = UnitEntry & Readonly<{
  runPhasePerUnit: number
  slot: UnitSlot
  contentId: UnitContentId
  requires: UnitSlot | null
}>

type Opening<Slot extends number> = Readonly<{ starter: Slot, frontline: Slot, ranged: Slot }>
type Guards<Slot extends number> = readonly [Slot, Slot, Slot]
type RosterDefinition = Readonly<{
  opening: Opening<number>
  guards: Guards<number>
  entries: readonly UnitEntry[]
  retired: readonly (number | Readonly<{ id: number, arenaReplacement: number }>)[]
}>

type ContentLookup =
  | { status: 'active', unit: UnitDefinition }
  | { status: 'retired', id: UnitContentId, arenaReplacement?: UnitContentId }

export type UnitCatalog = Readonly<{
  race: Race
  opening: Opening<UnitSlot>
  guards: Guards<UnitSlot>
  order: readonly UnitDefinition[]
  bySlot: ReadonlyMap<UnitSlot, UnitDefinition>
  posts: Readonly<Partial<Record<PostRole, UnitDefinition>>>
  content: ReadonlyMap<number, ContentLookup>
}>

export function defineUnitCatalogs(definitions: Readonly<Record<Race, RosterDefinition>>): Readonly<Record<Race, UnitCatalog>> {
  const claimed = new Set<number>()
  function claim(id: number) {
    if (!Number.isSafeInteger(id) || id < 1 || claimed.has(id)) throw new RangeError(`Invalid or duplicated unit content ID ${id}`)
    claimed.add(id)
    return id as UnitContentId
  }
  function catalog(race: Race, { entries, retired, ...roles }: RosterDefinition): UnitCatalog {
    const opening = roles.opening as Opening<UnitSlot>
    const guards = roles.guards as Guards<UnitSlot>
    const bySlot = new Map<UnitSlot, UnitDefinition>()
    const content = new Map<number, ContentLookup>()
    const posts: Partial<Record<PostRole, UnitDefinition>> = {}
    for (const entry of entries) {
      const { art, post, requires } = entry
      const slot = entry.slot as UnitSlot
      if (!Number.isInteger(slot) || slot < 0 || slot > 0xffff || bySlot.has(slot)) {
        throw new RangeError(`Invalid or duplicated ${race} unit slot ${slot}`)
      }
      if (!unitArt.includes(art)) throw new RangeError(`Unknown artwork ${art} for ${race} unit slot ${slot}`)
      if (entry.summonLimits?.some((n, i, ranks) => !Number.isSafeInteger(n) || n <= (i ? ranks[i - 1] : 0))) {
        throw new RangeError(`Invalid summon limits for ${entry.name}`)
      }
      const contentId = claim(entry.contentId)
      const runPhasePerUnit = entry.runFps * 3 * stepMs / (1000 * entry.body.speed)
      const spec = { ...entry, runPhasePerUnit, contentId, slot, requires: requires as UnitSlot | null }
      if (post) {
        if (posts[post]) throw new RangeError(`Duplicated ${race} post role ${post}`)
        posts[post] = spec
      }
      bySlot.set(slot, spec)
      content.set(contentId, { status: 'active', unit: spec })
    }
    // A retired ID stays reserved for this faction. Missing IDs have never belonged to it.
    for (const value of retired) {
      const id = claim(typeof value === 'number' ? value : value.id)
      if (typeof value === 'number') content.set(id, { status: 'retired', id })
      else {
        const replacement = content.get(value.arenaReplacement)
        if (replacement?.status !== 'active') throw new RangeError(`Invalid ${race} arena replacement for retired unit ${id}`)
        content.set(id, { status: 'retired', id, arenaReplacement: replacement.unit.contentId })
      }
    }
    if (!bySlot.has(opening.starter) || bySlot.get(opening.starter)?.requires !== null
      || bySlot.get(opening.frontline)?.requires !== opening.starter
      || bySlot.get(opening.ranged)?.requires !== opening.frontline) {
      throw new RangeError(`Invalid ${race} opening recruitment path`)
    }
    for (const slot of guards) {
      const spec = bySlot.get(slot)
      if (!spec || !('tier' in spec.appearance) || !canAttack(spec.powers)) {
        throw new RangeError(`Invalid ${race} armored guard slot ${slot}`)
      }
    }
    for (const spec of bySlot.values()) {
      const visited = new Set<UnitSlot>()
      let parent = spec
      while (parent.slot !== opening.starter) {
        const next = parent.requires === null ? undefined : bySlot.get(parent.requires)
        if (!next || visited.has(parent.slot)) throw new RangeError(`Broken ${race} prerequisite path for ${spec.name}`)
        visited.add(parent.slot)
        parent = next
      }
    }
    const order = [...bySlot.values()].sort((a, b) => a.unlockRank - b.unlockRank || a.slot - b.slot)
    if (order[0].slot !== opening.starter) throw new RangeError(`The ${race} starter must appear first in the roster`)
    return { race, opening, guards, bySlot, order, posts, content }
  }
  return { humans: catalog('humans', definitions.humans), demons: catalog('demons', definitions.demons) }
}

const ground = { kind: 'ground' } as const
const guardRadius = 3 * soldierRadius
const guardHeight = 63

const limits = {
  archer: [100, 175, 250, 375, 500],
  infantryVeteran: [60, 90, 130, 200],
  archerVeteran: [50, 80, 120, 180],
  medic: [20, 35, 60, 100],
  infantryElite: [25, 40, 65, 100],
  archerElite: [20, 30, 50, 80],
  engineer: [80, 120, 175, 250],
  fast: [30, 50, 80, 120],
  flier: [15, 25, 40, 60],
  greatsword: [8, 12, 18, 28],
  greatswordVeteran: [5, 8, 12, 17, 25],
  greatswordElite: [3, 4, 6, 8],
  legendary: [2, 3, 4, 5],
} as const

const humans = {
  opening: { starter: unit.worker, frontline: unit.infantry, ranged: unit.archer },
  guards: [unit.greatsword, unit.greatswordVeteran, unit.greatswordElite],
  retired: [],
  entries: [
    {
      slot: unit.worker, contentId: 44593, art: 'worker', post: 'worker',
      line: 'worker', rank: 1, unlockRank: 1, requires: null, spawnCooldownTicks: 0,
      name: 'Peasant',
      appearance: { kind: 'worker', height: 17 },
      combatRole: role.peasant,
      body: { radius: 3.5, speed: 1.8, maxHp: 14 }, runFps: 8.5, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 3, damage: 2, wallDamage: 1, ticks: 32, impactTick: 10 }],
    },
    {
      slot: unit.infantry, contentId: 10863, art: 'infantry', post: 'infantry',
      line: 'infantry', rank: 1, unlockRank: 2, requires: unit.worker, spawnCooldownTicks: 0,
      name: 'Infantry',
      appearance: { kind: 'infantry', height: 21 },
      combatRole: role.infantry,
      body: { radius: soldierRadius, speed: 2.1, maxHp: 40 }, runFps: 8, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 23, impactTick: 7 }],
    },
    {
      slot: unit.archer, contentId: 15602, art: 'archer', post: 'archer',
      line: 'ranged', rank: 1, unlockRank: 3, requires: unit.infantry, summonLimits: limits.archer, spawnCooldownTicks: 0,
      name: 'Archer',
      appearance: { kind: 'archer', height: 21 },
      combatRole: role.archer,
      body: { radius: soldierRadius, speed: 1.88, maxHp: 24 }, runFps: 8, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', minRange: 25, resumeRange: 40, trigger: 72, retreatSpeed: 0.6,
        damage: baseDamage, ticks: 42, impactTick: 21, flightTicks: 9,
      }],
    },
    {
      slot: unit.infantryVeteran, contentId: 25633, art: 'infantryVeteran', post: 'infantryVeteran',
      line: 'infantry', rank: 2, unlockRank: 4, requires: unit.archer, summonLimits: limits.infantryVeteran, spawnCooldownTicks: 0,
      name: 'Bridge Warden',
      appearance: { kind: 'infantry', height: 27 },
      combatRole: role.warden,
      body: { radius: 5.5, speed: 1.78, armor: 'armored', maxHp: 76 }, runFps: 7.2, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 6, damage: 7, wallDamage: 2, ticks: 26, impactTick: 9 }],
    },
    {
      slot: unit.archerVeteran, contentId: 22558, art: 'archerVeteran', post: 'archerVeteran',
      line: 'ranged', rank: 2, unlockRank: 5, requires: unit.archer, summonLimits: limits.archerVeteran, spawnCooldownTicks: 0,
      name: 'Yew Longbow',
      appearance: { kind: 'archer', height: 30 },
      combatRole: role.longbow,
      body: { radius: 5, speed: 1.68, maxHp: 38 }, runFps: 7.5, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', trigger: 94, damage: 8, ticks: 45, impactTick: 22,
        flightTicks: 10, minRange: 27, resumeRange: 43, retreatSpeed: 0.6,
      }],
    },
    {
      slot: unit.medic, contentId: 61883, art: 'medic', post: 'medic',
      line: 'medic', rank: 1, unlockRank: 6, requires: unit.archer, summonLimits: limits.medic, spawnCooldownTicks: 0,
      name: 'Lantern Medic',
      appearance: { kind: 'medic', height: 28 },
      body: { radius: 5, speed: 1.92, maxHp: 52 }, runFps: 7.8, movement: ground,
      powers: [{ shape: 'heal', trigger: 45, amount: 24, ticks: 44, impactTick: 16 }],
    },
    {
      slot: unit.infantryElite, contentId: 34883, art: 'infantryElite', post: 'infantryElite',
      line: 'infantry', rank: 3, unlockRank: 7, requires: unit.infantryVeteran, summonLimits: limits.infantryElite, spawnCooldownTicks: 0,
      name: 'Pavise Captain',
      appearance: { kind: 'infantry', height: 33 },
      combatRole: role.pavise,
      body: { radius: 6.5, speed: 1.55, armor: 'armored', maxHp: 128 }, runFps: 6.6, movement: ground,
      powers: [{ shape: 'single', profile: 'breaker', trigger: 9, damage: 12, wallDamage: 3, ticks: 27, impactTick: 10 }],
    },
    {
      slot: unit.archerElite, contentId: 51580, art: 'archerElite', post: 'archerElite',
      line: 'ranged', rank: 3, unlockRank: 8, requires: unit.archerVeteran, summonLimits: limits.archerElite, spawnCooldownTicks: 0,
      name: 'Tower Arbalist',
      appearance: { kind: 'archer', height: 32 },
      combatRole: role.arbalist,
      body: { radius: 6, speed: 1.49, maxHp: 65 }, runFps: 6.5, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bolt', trigger: 112, damage: 19, ticks: 52, impactTick: 25,
        flightTicks: 9, minRange: 31, resumeRange: 49, retreatSpeed: 0.55,
      }],
    },
    {
      slot: unit.engineer, contentId: 12834, art: 'engineer', post: 'engineer',
      line: 'engineer', rank: 1, unlockRank: 9, requires: unit.archer, summonLimits: limits.engineer, spawnCooldownTicks: 0,
      name: 'Wedgewright',
      appearance: { kind: 'engineer', height: 30 },
      body: { radius: 7, speed: 1.55, maxHp: 44 }, runFps: 6.2, movement: ground,
      powers: [{ shape: 'single', profile: 'siege', trigger: 5, damage: 28, wallDamage: 28, ticks: 40, impactTick: 23 }],
    },
    {
      slot: unit.fast, contentId: 27681, art: 'fast', post: 'fast',
      line: 'fast', rank: 1, unlockRank: 10, requires: unit.archer, summonLimits: limits.fast, spawnCooldownTicks: 0,
      name: 'Reed Lancer',
      appearance: { kind: 'fast', height: 38 },
      combatRole: role.lancer,
      body: { radius: 9, speed: 3.05, maxHp: 148 }, runFps: 8.5, movement: { kind: 'mounted' },
      powers: [{ shape: 'single', profile: 'breaker', trigger: 12, damage: 21, wallDamage: 3, ticks: 34, impactTick: 10 }],
    },
    {
      slot: unit.flier, contentId: 63995, art: 'flier', post: 'flier',
      line: 'flier', rank: 1, unlockRank: 11, requires: unit.archer, summonLimits: limits.flier, spawnCooldownTicks: 0,
      name: 'Kite Skirmisher',
      appearance: { kind: 'flier', height: 23 },
      body: { radius: 7, speed: 2.56, maxHp: 100 }, runFps: 6.8, movement: { kind: 'flight', altitude: 34 },
      powers: [{
        shape: 'arrow', profile: 'bow', trigger: 84, damage: 14, ticks: 39, impactTick: 18,
        flightTicks: 9, minRange: 23, resumeRange: 37, retreatSpeed: 0.75,
      }],
    },
    {
      slot: unit.greatsword, contentId: 42086, art: 'guard0', post: 'greatsword',
      line: 'greatsword', rank: 1, unlockRank: 12, requires: unit.infantryElite, summonLimits: limits.greatsword, spawnCooldownTicks: 0,
      name: 'Squire',
      appearance: { kind: 'armoredGuard', tier: 0, height: guardHeight },
      body: { radius: guardRadius, speed: 0.9, armor: 'armored', maxHp: 800 }, runFps: 6, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 10, areaRadius: 26, damage: 72, ticks: 52, impactTick: 21 }],
    },
    {
      slot: unit.greatswordVeteran, contentId: 10685, art: 'veteranGuard', post: 'greatswordVeteran',
      line: 'greatsword', rank: 2, unlockRank: 13, requires: unit.greatsword, summonLimits: limits.greatswordVeteran, spawnCooldownTicks: 0,
      name: 'Knight',
      appearance: { kind: 'knight', tier: 1, height: 56 },
      body: { radius: guardRadius, speed: 2.08, armor: 'armored', maxHp: 1120 }, runFps: 7.2, movement: { kind: 'mounted' },
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 23, areaRadius: 26, offset: 40, counter: 1.65, fixedRadius: true, damage: 78, ticks: 43, impactTick: 16 }],
    },
    {
      slot: unit.greatswordElite, contentId: 54907, art: 'eliteGuard', post: 'greatswordElite',
      line: 'greatsword', rank: 3, unlockRank: 14, requires: unit.greatswordVeteran, summonLimits: limits.greatswordElite, spawnCooldownTicks: 600,
      name: 'Archangel',
      appearance: { kind: 'archangel', tier: 2, height: 66 },
      body: { radius: guardRadius, speed: 2.32, maxHp: 760 }, runFps: 6, movement: { kind: 'flight', altitude: 46, airStrike: true },
      powers: [{ shape: 'single', profile: 'breaker', trigger: 17, damage: 144, wallDamage: 0, ticks: 42, impactTick: 14 }],
    },
    {
      slot: unit.legendary, contentId: 23455, art: 'legendary', post: 'legendary',
      line: 'legendary', rank: 1, unlockRank: 15, requires: unit.greatswordElite, summonLimits: limits.legendary, spawnCooldownTicks: 1050,
      name: 'Bridge Bell',
      appearance: { kind: 'legendary', height: 78 },
      combatRole: role.bell,
      body: { radius: 19, speed: 1.06, maxHp: 120 }, runFps: 5.5, movement: ground,
      powers: [{ shape: 'single', profile: 'siege', trigger: 15, damage: 152, wallDamage: 100, ticks: 57, impactTick: 27 }],
    },
  ],
} as const satisfies RosterDefinition

const demons = {
  opening: { starter: unit.worker, frontline: unit.infantry, ranged: unit.archer },
  guards: [unit.greatsword, unit.greatswordVeteran, unit.greatswordElite],
  retired: [],
  entries: [
    {
      slot: unit.worker, contentId: 18792, art: 'worker', post: 'worker',
      line: 'worker', rank: 1, unlockRank: 1, requires: null, spawnCooldownTicks: 0,
      name: 'Imp',
      appearance: { kind: 'worker', height: 10 },
      body: { radius: 2.5, speed: 2.14, maxHp: 10 }, runFps: 9.5, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 2, damage: 1, wallDamage: 1, ticks: 27, impactTick: 8 }],
    },
    {
      slot: unit.infantry, contentId: 2172, art: 'infantry', post: 'infantry',
      line: 'infantry', rank: 1, unlockRank: 2, requires: unit.worker, spawnCooldownTicks: 0,
      name: 'Cinderblade',
      appearance: { kind: 'infantry', height: 21 },
      combatRole: role.cinderblade,
      body: { radius: soldierRadius, speed: 2.26, maxHp: 36 }, runFps: 9, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 22, impactTick: 7 }],
    },
    {
      slot: unit.archer, contentId: 9467, art: 'archer', post: 'archer',
      line: 'ranged', rank: 1, unlockRank: 3, requires: unit.infantry, summonLimits: limits.archer, spawnCooldownTicks: 0,
      name: 'Ashbow',
      appearance: { kind: 'archer', height: 21 },
      combatRole: role.ashbow,
      body: { radius: soldierRadius, speed: 1.99, maxHp: 22 }, runFps: 8.6, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', trigger: 68, damage: baseDamage, ticks: 38, impactTick: 18,
        flightTicks: 9, minRange: 23, resumeRange: 37, retreatSpeed: 0.65,
      }],
    },
    {
      slot: unit.infantryVeteran, contentId: 38723, art: 'infantryVeteran', post: 'infantryVeteran',
      line: 'infantry', rank: 2, unlockRank: 4, requires: unit.archer, summonLimits: limits.infantryVeteran, spawnCooldownTicks: 0,
      name: 'Clinker Mauler',
      appearance: { kind: 'infantry', height: 26 },
      combatRole: role.mauler,
      body: { radius: 5.5, speed: 1.93, armor: 'armored', maxHp: 65 }, runFps: 7.8, movement: ground,
      powers: [{ shape: 'single', profile: 'breaker', trigger: 4, damage: 9, wallDamage: 3, ticks: 26, impactTick: 9 }],
    },
    {
      slot: unit.archerVeteran, contentId: 48734, art: 'archerVeteran', post: 'archerVeteran',
      line: 'ranged', rank: 2, unlockRank: 5, requires: unit.archer, summonLimits: limits.archerVeteran, spawnCooldownTicks: 0,
      name: 'Spinecaster',
      appearance: { kind: 'archer', height: 27 },
      combatRole: role.spinecaster,
      body: { radius: 5, speed: 2.04, maxHp: 34 }, runFps: 8.2, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', trigger: 82, damage: 7, ticks: 32, impactTick: 14,
        flightTicks: 8, minRange: 23, resumeRange: 36, retreatSpeed: 0.7,
      }],
    },
    {
      slot: unit.medic, contentId: 17978, art: 'medic', post: 'medic',
      line: 'medic', rank: 1, unlockRank: 6, requires: unit.archer, summonLimits: limits.medic, spawnCooldownTicks: 0,
      name: 'Ember Stitcher',
      appearance: { kind: 'medic', height: 25 },
      body: { radius: 4.5, speed: 2.12, maxHp: 45 }, runFps: 8.4, movement: ground,
      powers: [{ shape: 'heal', trigger: 31, amount: 20, ticks: 32, impactTick: 12 }],
    },
    {
      slot: unit.infantryElite, contentId: 6804, art: 'infantryElite', post: 'infantryElite',
      line: 'infantry', rank: 3, unlockRank: 7, requires: unit.infantryVeteran, summonLimits: limits.infantryElite, spawnCooldownTicks: 0,
      name: 'Kiln Breaker',
      appearance: { kind: 'infantry', height: 34 },
      combatRole: role.breaker,
      body: { radius: 6.5, speed: 1.76, armor: 'armored', maxHp: 104 }, runFps: 6.9, movement: ground,
      powers: [{ shape: 'single', profile: 'breaker', trigger: 6, damage: 16, wallDamage: 5, ticks: 25, impactTick: 8 }],
    },
    {
      slot: unit.archerElite, contentId: 59492, art: 'archerElite', post: 'archerElite',
      line: 'ranged', rank: 3, unlockRank: 8, requires: unit.archerVeteran, summonLimits: limits.archerElite, spawnCooldownTicks: 0,
      name: 'Crucible Spitter',
      appearance: { kind: 'archer', height: 34 },
      combatRole: role.spitter,
      body: { radius: 6, speed: 1.64, maxHp: 58 }, runFps: 7, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bolt', trigger: 98, damage: 15, ticks: 35, impactTick: 15,
        flightTicks: 8, minRange: 26, resumeRange: 42, retreatSpeed: 0.65,
      }],
    },
    {
      slot: unit.engineer, contentId: 32273, art: 'engineer', post: 'engineer',
      line: 'engineer', rank: 1, unlockRank: 9, requires: unit.archer, summonLimits: limits.engineer, spawnCooldownTicks: 0,
      name: 'Slag Auger',
      appearance: { kind: 'engineer', height: 29 },
      body: { radius: 6.5, speed: 1.61, maxHp: 40 }, runFps: 6.6, movement: ground,
      powers: [{ shape: 'single', profile: 'siege', trigger: 4, damage: 22, wallDamage: 22, ticks: 30, impactTick: 14 }],
    },
    {
      slot: unit.fast, contentId: 40609, art: 'fast', post: 'fast',
      line: 'fast', rank: 1, unlockRank: 10, requires: unit.archer, summonLimits: limits.fast, spawnCooldownTicks: 0,
      name: 'Flint Jackal',
      appearance: { kind: 'fast', height: 24 },
      combatRole: role.jackal,
      body: { radius: 6.5, speed: 3.28, maxHp: 98 }, runFps: 9.6, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', trigger: 4, damage: 17, wallDamage: 2, ticks: 21, impactTick: 6 }],
    },
    {
      slot: unit.flier, contentId: 40796, art: 'flier', post: 'flier',
      line: 'flier', rank: 1, unlockRank: 11, requires: unit.archer, summonLimits: limits.flier, spawnCooldownTicks: 0,
      name: 'Hookwing',
      appearance: { kind: 'flier', height: 25 },
      body: { radius: 7, speed: 2.84, maxHp: 121 }, runFps: 7.5, movement: { kind: 'flight', altitude: 38 },
      powers: [{ shape: 'single', profile: 'blade', trigger: 7, damage: 23, wallDamage: 3, ticks: 27, impactTick: 9 }],
    },
    {
      slot: unit.greatsword, contentId: 49744, art: 'guard0', post: 'greatsword',
      line: 'greatsword', rank: 1, unlockRank: 12, requires: unit.infantryElite, summonLimits: limits.greatsword, spawnCooldownTicks: 0,
      name: 'Horn Squire',
      appearance: { kind: 'armoredGuard', tier: 0, height: guardHeight },
      body: { radius: guardRadius, speed: 1.04, armor: 'armored', maxHp: 760 }, runFps: 6.4, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 10, areaRadius: 29, damage: 80, ticks: 54, impactTick: 21 }],
    },
    {
      slot: unit.greatswordVeteran, contentId: 20775, art: 'veteranGuard', post: 'greatswordVeteran',
      line: 'greatsword', rank: 2, unlockRank: 13, requires: unit.greatsword, summonLimits: limits.greatswordVeteran, spawnCooldownTicks: 0,
      name: 'Hellguard',
      appearance: { kind: 'hellguard', tier: 1, height: 58 },
      body: { radius: guardRadius, speed: 1.14, armor: 'armored', maxHp: 1080 }, runFps: 6.1, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 17, areaRadius: 26, offset: 38, counter: 2, radiusAdjustment: -4, damage: 62, ticks: 47, impactTick: 16 }],
    },
    {
      slot: unit.greatswordElite, contentId: 62685, art: 'eliteGuard', post: 'greatswordElite',
      line: 'greatsword', rank: 3, unlockRank: 14, requires: unit.greatswordVeteran, summonLimits: limits.greatswordElite, spawnCooldownTicks: 600,
      name: 'Pit Sovereign',
      appearance: { kind: 'sovereign', tier: 2, height: 48 },
      body: { radius: guardRadius, speed: 1.24, armor: 'armored', maxHp: 1380 }, runFps: 6, movement: ground,
      powers: [{ shape: 'single', profile: 'duel', trigger: 13, damage: 120, wallDamage: 0, ticks: 64, impactTick: 30 }],
    },
    {
      slot: unit.legendary, contentId: 10687, art: 'legendary', post: 'legendary',
      line: 'legendary', rank: 1, unlockRank: 15, requires: unit.greatswordElite, summonLimits: limits.legendary, spawnCooldownTicks: 1050,
      name: 'Gorge Maw',
      appearance: { kind: 'legendary', height: 70 },
      combatRole: role.maw,
      body: { radius: 18, speed: 1.32, maxHp: 1650 }, runFps: 5.8, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', trigger: 15, areaRadius: 36, damage: 195, ticks: 55, impactTick: 25 }],
    },
  ],
} as const satisfies RosterDefinition

type CatalogEntry = (typeof humans | typeof demons)['entries'][number]
export type RecruitContentId = Exclude<CatalogEntry, { requires: null }>['contentId']

export const unitCatalogs = /* @__PURE__ */ defineUnitCatalogs({ humans, demons })

// Keep legacy battle slots for the starting faction. Each additional roster owns a separate 16-bit range.
const rosterWidth = 0x10000
export const armyRaces = {
  humans: ['humans', 'demons'],
  demons: ['demons', 'humans'],
} as const satisfies Record<Race, readonly Race[]>

export function armySlot(primary: Race, race: Race, slot: UnitSlot): UnitSlot {
  return (armyRaces[primary].indexOf(race) * rosterWidth + slot) as UnitSlot
}

export function armyUnit(primary: Race, id: UnitSlot) {
  const race = armyRaces[primary][Math.floor(id / rosterWidth)]
  if (!race) throw new RangeError(`Invalid army slot ${id}`)
  return { race, slot: (id % rosterWidth) as UnitSlot }
}

export function armyUnitFor(primary: Race, id: UnitSlot): UnitDefinition {
  const { race, slot } = armyUnit(primary, id)
  return unitFor(race, slot)
}

export function unitFor(race: Race, slot: UnitSlot): UnitDefinition {
  const spec = unitCatalogs[race].bySlot.get(slot)
  if (!spec) throw new RangeError(`No ${race} unit at slot ${slot}`)
  return spec
}

export function guardSpec(race: Race, tier: Tier) {
  const spec = unitFor(race, unitCatalogs[race].guards[tier])
  const strike = guardStrike(spec.powers)
  if (!strike || !('tier' in spec.appearance)) {
    throw new RangeError(`Invalid ${race} armored guard tier ${tier}`)
  }
  return { name: spec.name, body: spec.body, appearance: spec.appearance, strike }
}

export function guardStrike(powers: PowerList): Attack | undefined {
  return powers.find(power => power.shape === 'forwardCircle') ?? powers.find(power => power.shape !== 'heal')
}

export function wallAttack(spec: Pick<UnitDefinition, 'movement' | 'powers'>) {
  return spec.movement.kind === 'flight' ? undefined : spec.powers.find((power): power is Extract<Power, { shape: 'single' }> => power.shape === 'single' && power.wallDamage > 0)
}
