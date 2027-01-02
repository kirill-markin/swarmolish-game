import { stepMs } from '../world-core.ts'
import { role, type CombatRole } from './combat-roles.ts'
import { armor } from './armor.ts'
import type { DamageProfile } from './matchups.ts'
import { baseDamage, canAttack, canBreach, demolitionCooldownTicks, soldierRadius } from './battle-rules.ts'
import type { Race } from './races.ts'
import { armyUnit, unit, type UnitSlot } from './army-slots.ts'

export { armyRaces, armySlot, armyUnit, swapArmySlot, unit, type UnitSlot } from './army-slots.ts'

export { baseDamage, actionFrame, canAttack } from './battle-rules.ts'

declare const contentIdBrand: unique symbol
export type UnitContentId = number & { readonly [contentIdBrand]: true }

export type Body = Readonly<{ radius: number, speed: number, maxHp: number, armor: number }>
export type Movement = Readonly<{ kind: 'ground' | 'mounted' } | { kind: 'flight', altitude: number, airStrike?: true }>

// Trigger measures the gap between body edges. Ticks measures the interval between starts.
// The first windup frame is tick zero.
type ActionTiming = Readonly<{ trigger: number, ticks: number, impactTick: number }>
export type Attack = Readonly<ActionTiming & { damage: number, penetration: number, profile?: DamageProfile } & (
  | { shape: 'single', breach: boolean }
  | { shape: 'arrow', flightTicks: number, minRange: number, resumeRange: number, retreatSpeed: number }
  | { shape: 'forwardCircle', areaRadius: number, breach: boolean }
)>
export type HealPower = Readonly<ActionTiming & { shape: 'heal', amount: number }>
export type Power = Attack | HealPower
export type PowerList = readonly [Power, ...Power[]]

export function tuneStrike(powers: PowerList, strike: Attack, damage: number, areaRadius: number | null): PowerList {
  const tuned = strike.shape === 'forwardCircle' && areaRadius !== null ? { ...strike, damage, areaRadius } : { ...strike, damage }
  const [first, ...others] = powers
  return [first === strike ? tuned : first, ...others.map(power => power === strike ? tuned : power)]
}

type Line = 'worker' | 'infantry' | 'ranged' | 'medic' | 'engineer' | 'fast' | 'flier' | 'legendary'
export type UnitAppearance = Readonly<{ height: number, kind: UnitArt }>

export const unitArt = ['worker', 'infantry', 'archer', 'medic', 'engineer', 'fast', 'flier', 'legendary'] as const
export type UnitArt = typeof unitArt[number]
export type PostRole = keyof typeof unit

export type UnitEntry = Readonly<{
  slot: number
  contentId: number // Keep this ID when renaming or moving an active definition. Reserve it on retirement.
  art: UnitArt
  post?: PostRole
  line: Line
  unlockRank: number
  requires: number | null
  summonLimits?: readonly [number, ...number[]]
  spawnCooldownTicks: number
  deathCooldownTicks?: number
  trained?: Readonly<{ health?: number, damage?: number, range?: number, healing?: number, fragments?: number }>
  name: string
  appearance: UnitAppearance
  combatRole?: CombatRole
  body: Body
  runFps: number
  movement: Movement
  powers: PowerList // Highest priority first among ready powers with a valid target in range.
}>
export type UnitDefinition = UnitEntry & Readonly<{
  race: Race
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
  retired: readonly number[]
}>

type ContentLookup =
  | { status: 'active', unit: UnitDefinition }
  | { status: 'retired', id: UnitContentId }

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
      if (!Number.isSafeInteger(entry.body.armor) || entry.body.armor < 0 || entry.powers.some(power =>
        power.shape !== 'heal' && (!Number.isSafeInteger(power.penetration) || power.penetration < 0))) {
        throw new RangeError(`Invalid armor or penetration for ${entry.name}`)
      }
      const contentId = claim(entry.contentId)
      const runPhasePerUnit = entry.runFps * 3 * stepMs / (1000 * entry.body.speed)
      const spec = { ...entry, race, runPhasePerUnit, contentId, slot, requires: requires as UnitSlot | null }
      if (post) {
        if (posts[post]) throw new RangeError(`Duplicated ${race} post role ${post}`)
        posts[post] = spec
      }
      bySlot.set(slot, spec)
      content.set(contentId, { status: 'active', unit: spec })
    }
    // A retired ID stays reserved for this faction. Missing IDs have never belonged to it.
    for (const value of retired) {
      const id = claim(value)
      content.set(id, { status: 'retired', id })
    }
    if (bySlot.get(opening.starter)?.requires !== null
      || bySlot.get(opening.frontline)?.requires !== opening.starter
      || bySlot.get(opening.ranged)?.requires !== opening.starter) {
      throw new RangeError(`Invalid ${race} opening recruitment path`)
    }
    for (const slot of guards) {
      const spec = bySlot.get(slot)
      if (!spec || !canAttack(spec.powers)) {
        throw new RangeError(`Invalid ${race} guard slot ${slot}`)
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
const opening = { starter: unit.worker, frontline: unit.infantry, ranged: unit.archer }

const humans = {
  opening,
  guards: [unit.infantry, unit.fast, unit.infantry],
  retired: [25633, 22558, 34883, 51580, 27681, 63995, 42086, 54907, 23455],
  entries: [
    {
      slot: unit.worker, contentId: 44593, art: 'worker', post: 'worker',
      line: 'worker', unlockRank: 1, requires: null, spawnCooldownTicks: 0,
      trained: { health: 70 },
      name: 'Peasant', appearance: { kind: 'worker', height: 17 }, combatRole: role.peasant,
      body: { radius: 3.5, speed: 1.8, armor: armor.unarmored, maxHp: 30 }, runFps: 8.5, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', penetration: 2, trigger: 3, damage: baseDamage, breach: true, ticks: 32, impactTick: 10 }],
    },
    {
      slot: unit.infantry, contentId: 10863, art: 'infantry', post: 'infantry',
      line: 'infantry', unlockRank: 2, requires: unit.worker, summonLimits: [50, 125, 300, 700, 1500], spawnCooldownTicks: 0,
      name: 'Shieldbearer', appearance: { kind: 'infantry', height: 30 }, combatRole: role.shieldbearer,
      body: { radius: soldierRadius, speed: 1.45, armor: armor.armored, maxHp: 180 }, runFps: 6.6, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', penetration: 2, trigger: 4, damage: 8, breach: true, ticks: 29, impactTick: 9 }],
    },
    {
      slot: unit.archer, contentId: 15602, art: 'archer', post: 'archer',
      line: 'ranged', unlockRank: 3, requires: unit.worker, summonLimits: [32, 100, 250, 600, 1200], spawnCooldownTicks: 0,
      trained: { range: 150 },
      name: 'Archer', appearance: { kind: 'archer', height: 21 }, combatRole: role.archer,
      body: { radius: soldierRadius, speed: 1.88, armor: armor.unarmored, maxHp: 40 }, runFps: 8, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', penetration: 0, minRange: 25, resumeRange: 40, trigger: 85, retreatSpeed: 0.6,
        damage: 18, ticks: 38, impactTick: 21, flightTicks: 9,
      }],
    },
    {
      slot: unit.medic, contentId: 61883, art: 'medic', post: 'medic',
      line: 'medic', unlockRank: 4, requires: unit.archer, summonLimits: [6, 18, 48, 120], spawnCooldownTicks: 0,
      trained: { range: 95, healing: 100 },
      name: 'Lantern Medic', appearance: { kind: 'medic', height: 28 }, combatRole: role.medic,
      body: { radius: 5, speed: 1.92, armor: armor.unarmored, maxHp: 80 }, runFps: 7.8, movement: ground,
      powers: [{ shape: 'heal', trigger: 45, amount: 36, ticks: 44, impactTick: 16 }],
    },
    {
      slot: unit.fast, contentId: 10685, art: 'fast', post: 'fast',
      line: 'fast', unlockRank: 5, requires: unit.infantry, summonLimits: [4, 12, 32, 80], spawnCooldownTicks: 0,
      trained: { health: 900 },
      name: 'Knight', appearance: { kind: 'fast', height: 43 }, combatRole: role.knight,
      body: { radius: 9, speed: 3.05, armor: armor.armored, maxHp: 400 }, runFps: 8.5, movement: { kind: 'mounted' },
      powers: [{ shape: 'single', profile: 'breaker', penetration: 3, trigger: 12, damage: 40, breach: true, ticks: 34, impactTick: 10 }],
    },
    {
      slot: unit.engineer, contentId: 12834, art: 'engineer', post: 'engineer',
      line: 'engineer', unlockRank: 6, requires: unit.infantry, summonLimits: [2, 5, 12], spawnCooldownTicks: 0,
      name: 'Battering Ram', appearance: { kind: 'engineer', height: 44 }, combatRole: role.ram,
      body: { radius: 12, speed: 1.12, armor: armor.unarmored, maxHp: 800 }, runFps: 5.5, movement: ground,
      powers: [{ shape: 'single', profile: 'siege', penetration: 7, trigger: 10, damage: 150, breach: true, ticks: 52, impactTick: 23 }],
    },
    {
      slot: unit.flier, contentId: 70341, art: 'flier', post: 'flier',
      line: 'engineer', unlockRank: 7, requires: unit.engineer, summonLimits: [1, 3, 6], spawnCooldownTicks: 0,
      trained: { damage: 650, fragments: 320 },
      name: 'Catapult', appearance: { kind: 'flier', height: 50 }, combatRole: role.catapult,
      body: { radius: 13, speed: 1.04, armor: armor.unarmored, maxHp: 280 }, runFps: 5.5, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'siege', penetration: 7, minRange: 72, resumeRange: 90, trigger: 245, retreatSpeed: 0.35,
        damage: 300, ticks: 108, impactTick: 53, flightTicks: 30,
      }],
    },
    {
      slot: unit.legendary, contentId: 70342, art: 'legendary', post: 'legendary',
      line: 'legendary', unlockRank: 8, requires: unit.fast, summonLimits: [1], spawnCooldownTicks: 1050,
      name: 'Celestial Judge', appearance: { kind: 'legendary', height: 95 }, combatRole: role.judge,
      body: { radius: 19, speed: 1.65, armor: armor.unarmored, maxHp: 2600 }, runFps: 4, movement: { kind: 'flight', altitude: 54, airStrike: true },
      powers: [{ shape: 'forwardCircle', penetration: 7, trigger: 125, areaRadius: 28, damage: 450, breach: true, ticks: 85, impactTick: 36 }],
    },
  ],
} as const satisfies RosterDefinition

const demons = {
  opening: { ...opening, frontline: unit.fast },
  guards: [unit.fast, unit.infantry, unit.medic],
  retired: [2172, 9467, 38723, 17978, 59492, 49744, 20775, 62685],
  entries: [
    {
      slot: unit.worker, contentId: 18792, art: 'worker', post: 'worker',
      line: 'worker', unlockRank: 1, requires: null, spawnCooldownTicks: 0,
      trained: { damage: 4 },
      name: 'Imp', appearance: { kind: 'worker', height: 10 }, combatRole: role.imp,
      body: { radius: 2.5, speed: 2.14, armor: armor.unarmored, maxHp: 20 }, runFps: 9.5, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', penetration: 2, trigger: 2, damage: 2, breach: true, ticks: 27, impactTick: 8 }],
    },
    {
      slot: unit.archer, contentId: 48734, art: 'archer', post: 'archer',
      line: 'ranged', unlockRank: 2, requires: unit.worker, summonLimits: [40, 100, 250, 600, 1200], spawnCooldownTicks: 0,
      trained: { damage: 28 },
      name: 'Spinecaster', appearance: { kind: 'archer', height: 27 }, combatRole: role.spinecaster,
      body: { radius: 5, speed: 2.04, armor: armor.unarmored, maxHp: 55 }, runFps: 8.2, movement: ground,
      powers: [{
        shape: 'arrow', profile: 'bow', penetration: 0, trigger: 68, damage: 12, ticks: 32, impactTick: 14,
        flightTicks: 8, minRange: 23, resumeRange: 36, retreatSpeed: 0.7,
      }],
    },
    {
      slot: unit.fast, contentId: 40609, art: 'fast', post: 'fast',
      line: 'fast', unlockRank: 3, requires: unit.worker, summonLimits: [24, 60, 150, 350, 800], spawnCooldownTicks: 0,
      name: 'Hellhound', appearance: { kind: 'fast', height: 24 }, combatRole: role.hellhound,
      body: { radius: 6.5, speed: 3.28, armor: armor.unarmored, maxHp: 110 }, runFps: 9.6, movement: ground,
      powers: [{ shape: 'single', profile: 'blade', penetration: 2, trigger: 4, damage: 16, breach: true, ticks: 21, impactTick: 6 }],
    },
    {
      slot: unit.infantry, contentId: 6804, art: 'infantry', post: 'infantry',
      line: 'infantry', unlockRank: 4, requires: unit.fast, summonLimits: [10, 30, 75, 180], spawnCooldownTicks: 0,
      trained: { health: 700 },
      name: 'Crusher', appearance: { kind: 'infantry', height: 34 }, combatRole: role.crusher,
      body: { radius: 7.5, speed: 1.38, armor: armor.armored, maxHp: 300 }, runFps: 6.9, movement: ground,
      powers: [{ shape: 'single', profile: 'breaker', penetration: 3, trigger: 7, damage: 48, breach: true, ticks: 34, impactTick: 12 }],
    },
    {
      slot: unit.flier, contentId: 40796, art: 'flier', post: 'flier',
      line: 'flier', unlockRank: 5, requires: unit.archer, summonLimits: [6, 18, 45, 100], spawnCooldownTicks: 0,
      name: 'Harpy', appearance: { kind: 'flier', height: 25 }, combatRole: role.harpy,
      body: { radius: 7, speed: 2.84, armor: armor.unarmored, maxHp: 120 }, runFps: 7.5, movement: { kind: 'flight', altitude: 38 },
      powers: [{ shape: 'single', profile: 'blade', penetration: 2, trigger: 7, damage: 40, breach: false, ticks: 27, impactTick: 9 }],
    },
    {
      slot: unit.engineer, contentId: 32273, art: 'engineer', post: 'engineer',
      line: 'engineer', unlockRank: 6, requires: unit.fast, summonLimits: [5, 15, 40], spawnCooldownTicks: 0, deathCooldownTicks: demolitionCooldownTicks,
      trained: { health: 220 },
      name: 'Demolition Demon', appearance: { kind: 'engineer', height: 29 }, combatRole: role.demolition,
      body: { radius: 6.5, speed: 2.15, armor: armor.unarmored, maxHp: 100 }, runFps: 7.6, movement: ground,
      powers: [{ shape: 'single', penetration: 7, trigger: 5, damage: 200, breach: true, ticks: 30, impactTick: 6 }],
    },
    {
      slot: unit.medic, contentId: 10687, art: 'medic', post: 'medic',
      line: 'infantry', unlockRank: 7, requires: unit.infantry, summonLimits: [2, 4, 8], spawnCooldownTicks: 0,
      name: 'Gorge Maw', appearance: { kind: 'medic', height: 57 }, combatRole: role.maw,
      body: { radius: 15, speed: 1.32, armor: armor.unarmored, maxHp: 800 }, runFps: 5.8, movement: ground,
      powers: [{ shape: 'forwardCircle', profile: 'cleave', penetration: 0, trigger: 12, areaRadius: 26, damage: 36, breach: false, ticks: 49, impactTick: 19 }],
    },
    {
      slot: unit.legendary, contentId: 70343, art: 'legendary', post: 'legendary',
      line: 'legendary', unlockRank: 8, requires: unit.medic, summonLimits: [1], spawnCooldownTicks: 1050,
      name: 'Lord of the Inferno', appearance: { kind: 'legendary', height: 92 }, combatRole: role.lord,
      body: { radius: 19, speed: 1.12, armor: armor.unarmored, maxHp: 3200 }, runFps: 4, movement: ground,
      powers: [{ shape: 'forwardCircle', penetration: 7, trigger: 100, areaRadius: 42, damage: 420, breach: true, ticks: 95, impactTick: 18 }],
    },
  ],
} as const satisfies RosterDefinition

type CatalogEntry = (typeof humans | typeof demons)['entries'][number]
export type RecruitContentId = Exclude<CatalogEntry, { requires: null }>['contentId']

export const unitCatalogs = /* @__PURE__ */ defineUnitCatalogs({ humans, demons })

export function armyUnitFor(id: UnitSlot): UnitDefinition {
  const { race, slot } = armyUnit(id)
  return unitFor(race, slot)
}

export function unitFor(race: Race, slot: UnitSlot): UnitDefinition {
  const spec = unitCatalogs[race].bySlot.get(slot)
  if (!spec) throw new RangeError(`No ${race} unit at slot ${slot}`)
  return spec
}

export function guardStrike(powers: PowerList): Attack | undefined {
  return powers.find(power => power.shape === 'forwardCircle') ?? powers.find(power => power.shape !== 'heal')
}

export function wallAttack(spec: Pick<UnitDefinition, 'powers'>) {
  return spec.powers.find(canBreach)
}
