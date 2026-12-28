import { baseDamage, actionFrame, soldierRadius } from './battle-rules.ts'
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

export type Body = Readonly<{ radius: number, speed: number, maxHp: number }>
export type Movement = Readonly<{ kind: 'ground' | 'mounted' } | { kind: 'flight', altitude: number }>

// Trigger measures the gap between body edges. Ticks measures the interval between starts.
// The first windup frame is tick zero.
type ActionTiming = Readonly<{ trigger: number, ticks: number, impactTick: number }>
export type Attack = Readonly<ActionTiming & { damage: number } & (
  | { shape: 'single', wallDamage: number }
  | { shape: 'arrow', flightTicks: number, minRange: number, resumeRange: number, retreatSpeed: number }
  | { shape: 'forwardCircle', areaRadius: number }
)>
export type HealPower = Readonly<ActionTiming & { shape: 'heal', amount: number }>
export type Power = Attack | HealPower
export type PowerList = readonly [Power, ...Power[]]

export function tuneStrike(powers: PowerList, strike: Extract<Power, { shape: 'forwardCircle' }>, damage: number, areaRadius: number): PowerList {
  const tuned = { ...strike, damage, areaRadius }
  const [first, ...others] = powers
  return [first === strike ? tuned : first, ...others.map(power => power === strike ? tuned : power)]
}

type Line = 'worker' | 'infantry' | 'ranged' | 'medic' | 'engineer' | 'fast' | 'flier' | 'greatsword' | 'legendary'
export type UnitAppearance = Readonly<{ height: number, silhouette: string } & (
  | { kind: Exclude<Line, 'ranged' | 'greatsword'> | 'archer' }
  | { kind: 'armoredGuard', tier: Tier }
)>

export const unitArt = [
  'worker', 'infantry', 'archer', 'infantryVeteran', 'archerVeteran', 'medic',
  'infantryElite', 'archerElite', 'engineer', 'fast', 'flier', 'guard0', 'guard1', 'guard2', 'legendary',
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
  spawnCooldownTicks: number
  name: string
  job: string
  appearance: UnitAppearance
  body: Body
  movement: Movement
  powers: PowerList // Highest priority first among ready powers with a valid target in range.
}>
export type UnitDefinition = UnitEntry & Readonly<{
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
      const contentId = claim(entry.contentId)
      const spec = { ...entry, contentId, slot, requires: requires as UnitSlot | null }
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
      if (spec?.appearance.kind !== 'armoredGuard' || !spec.powers.some(power => power.shape === 'forwardCircle')) {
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

const humans = {
  opening: { starter: unit.worker, frontline: unit.infantry, ranged: unit.archer },
  guards: [unit.greatsword, unit.greatswordVeteran, unit.greatswordElite],
  retired: [],
  entries: [
    {
      slot: unit.worker, contentId: 44593, art: 'worker', post: 'worker',
      line: 'worker', rank: 1, unlockRank: 1, requires: null, spawnCooldownTicks: 0,
      name: 'Peasant', job: 'Swarm exposed targets with cheap pitchfork jabs.',
      appearance: { kind: 'worker', height: 17, silhouette: 'A rolled hat brim, patched smock and two-tine fork.' },
      body: { radius: 3.5, speed: 2.1, maxHp: 14 }, movement: ground,
      powers: [{ shape: 'single', trigger: 3, damage: 2, wallDamage: 1, ticks: 32, impactTick: 10 }],
    },
    {
      slot: unit.infantry, contentId: 10863, art: 'infantry', post: 'infantry',
      line: 'infantry', rank: 1, unlockRank: 2, requires: unit.worker, spawnCooldownTicks: 0,
      name: 'Infantry', job: 'Close quickly and hold the line with short sword strikes.',
      appearance: { kind: 'infantry', height: 21, silhouette: 'A crested helmet with a short sword and trailing pennant.' },
      body: { radius: soldierRadius, speed: 2.4, maxHp: 40 }, movement: ground,
      powers: [{ shape: 'single', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 23, impactTick: 7 }],
    },
    {
      slot: unit.archer, contentId: 15602, art: 'archer', post: 'archer',
      line: 'ranged', rank: 1, unlockRank: 3, requires: unit.infantry, spawnCooldownTicks: 0,
      name: 'Archer', job: 'Volley from behind the first line and back away from melee.',
      appearance: { kind: 'archer', height: 21, silhouette: 'A shortbow, pointed cap and hip quiver.' },
      body: { radius: soldierRadius, speed: 2, maxHp: 24 }, movement: ground,
      powers: [{
        shape: 'arrow', minRange: 25, resumeRange: 40, trigger: 72, retreatSpeed: 0.6,
        damage: baseDamage, ticks: 42, impactTick: 21, flightTicks: 9,
      }],
    },
    {
      slot: unit.infantryVeteran, contentId: 25633, art: 'infantryVeteran', post: 'infantryVeteran',
      line: 'infantry', rank: 2, unlockRank: 4, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Bridge Warden', job: 'Hold a breach under return fire with heavier armor and a thrusting spear.',
      appearance: { kind: 'infantry', height: 27, silhouette: 'A tall rectangular shield, kettle helmet and short spear.' },
      body: { radius: 5.5, speed: 2.25, maxHp: 76 }, movement: ground,
      powers: [{ shape: 'single', trigger: 6, damage: 7, wallDamage: 2, ticks: 26, impactTick: 9 }],
    },
    {
      slot: unit.archerVeteran, contentId: 22558, art: 'archerVeteran', post: 'archerVeteran',
      line: 'ranged', rank: 2, unlockRank: 5, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Yew Longbow', job: 'Outrange ordinary archers and shoot into open courtyards.',
      appearance: { kind: 'archer', height: 30, silhouette: 'A straight-backed archer under a long, narrow bow and split cape.' },
      body: { radius: 5, speed: 1.95, maxHp: 38 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 94, damage: 8, ticks: 45, impactTick: 22,
        flightTicks: 10, minRange: 27, resumeRange: 43, retreatSpeed: 0.6,
      }],
    },
    {
      slot: unit.medic, contentId: 61883, art: 'medic', post: 'medic',
      line: 'medic', rank: 1, unlockRank: 6, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Lantern Medic', job: 'Keep wounded front-line allies fighting from a short distance.',
      appearance: { kind: 'medic', height: 28, silhouette: 'A broad coat with a square satchel and a lantern on a bent pole.' },
      body: { radius: 5, speed: 2, maxHp: 52 }, movement: ground,
      powers: [{ shape: 'heal', trigger: 45, amount: 24, ticks: 44, impactTick: 16 }],
    },
    {
      slot: unit.infantryElite, contentId: 34883, art: 'infantryElite', post: 'infantryElite',
      line: 'infantry', rank: 3, unlockRank: 7, requires: unit.infantryVeteran, spawnCooldownTicks: 0,
      name: 'Pavise Captain', job: 'Anchor an exposed front with armor and long-reaching polearm strikes.',
      appearance: { kind: 'infantry', height: 33, silhouette: 'A scalloped pavise and a tall polearm with an offset axe head.' },
      body: { radius: 6.5, speed: 2.15, maxHp: 128 }, movement: ground,
      powers: [{ shape: 'single', trigger: 9, damage: 12, wallDamage: 3, ticks: 27, impactTick: 10 }],
    },
    {
      slot: unit.archerElite, contentId: 51580, art: 'archerElite', post: 'archerElite',
      line: 'ranged', rank: 3, unlockRank: 8, requires: unit.archerVeteran, spawnCooldownTicks: 0,
      name: 'Tower Arbalist', job: 'Deliver heavy bolts from the safest available firing lane.',
      appearance: { kind: 'archer', height: 32, silhouette: 'A low, wide crossbow with a foot stirrup and a tall bolt case.' },
      body: { radius: 6, speed: 1.8, maxHp: 65 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 112, damage: 19, ticks: 52, impactTick: 25,
        flightTicks: 9, minRange: 31, resumeRange: 49, retreatSpeed: 0.55,
      }],
    },
    {
      slot: unit.engineer, contentId: 12834, art: 'engineer', post: 'engineer',
      line: 'engineer', rank: 1, unlockRank: 9, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Wedgewright', job: 'Open breaches with a portable screw ram braced against the wall.',
      appearance: { kind: 'engineer', height: 30, silhouette: 'A squat brace frame topped by a long horizontal screw and iron wedge.' },
      body: { radius: 7, speed: 1.65, maxHp: 112 }, movement: ground,
      powers: [{ shape: 'single', trigger: 5, damage: 6, wallDamage: 28, ticks: 40, impactTick: 23 }],
    },
    {
      slot: unit.fast, contentId: 27681, art: 'fast', post: 'fast',
      line: 'fast', rank: 1, unlockRank: 10, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Reed Lancer', job: 'Ride around a flank and reach exposed back-line units with a long lance.',
      appearance: { kind: 'fast', height: 38, silhouette: 'A low rider, streaming reed pennant and lance carried over a long horse.' },
      body: { radius: 9, speed: 3.25, maxHp: 148 }, movement: { kind: 'mounted' },
      powers: [{ shape: 'single', trigger: 12, damage: 21, wallDamage: 3, ticks: 34, impactTick: 10 }],
    },
    {
      slot: unit.flier, contentId: 63995, art: 'flier', post: 'flier',
      line: 'flier', rank: 1, unlockRank: 11, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Kite Skirmisher', job: 'Cross terrain barriers to find an open firing lane.',
      appearance: { kind: 'flier', height: 23, silhouette: 'A cloth diamond wing with a split tail and a slung bow platform.' },
      body: { radius: 7, speed: 2.8, maxHp: 100 }, movement: { kind: 'flight', altitude: 34 },
      powers: [{
        shape: 'arrow', trigger: 84, damage: 14, ticks: 39, impactTick: 18,
        flightTicks: 9, minRange: 23, resumeRange: 37, retreatSpeed: 0.75,
      }],
    },
    {
      slot: unit.greatsword, contentId: 42086, art: 'guard0', post: 'greatsword',
      line: 'greatsword', rank: 1, unlockRank: 12, requires: unit.infantryElite, spawnCooldownTicks: 300,
      name: 'Squire', job: 'Break the first packed line with a broad, deliberate greatsword sweep.',
      appearance: { kind: 'armoredGuard', tier: 0, height: guardHeight, silhouette: 'Heavy plate, a broad hat brim and an oversized silver blade.' },
      body: { radius: guardRadius, speed: .9, maxHp: 800 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 26, damage: 72, ticks: 52, impactTick: 21 }],
    },
    {
      slot: unit.greatswordVeteran, contentId: 10685, art: 'guard1', post: 'greatswordVeteran',
      line: 'greatsword', rank: 2, unlockRank: 13, requires: unit.greatsword, spawnCooldownTicks: 450,
      name: 'Knight', job: 'Stay in the largest melee cluster and recover sooner between sweeps.',
      appearance: { kind: 'armoredGuard', tier: 1, height: guardHeight, silhouette: 'Heavy plate, a closed visor and a long mantle behind the blade.' },
      body: { radius: guardRadius, speed: 1, maxHp: 1120 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 29, damage: 100, ticks: 45, impactTick: 21 }],
    },
    {
      slot: unit.greatswordElite, contentId: 54907, art: 'guard2', post: 'greatswordElite',
      line: 'greatsword', rank: 3, unlockRank: 14, requires: unit.greatswordVeteran, spawnCooldownTicks: 600,
      name: 'Crown champion', job: 'Hold a breach against whole waves with the fastest and widest human greatsword strike.',
      appearance: { kind: 'armoredGuard', tier: 2, height: guardHeight, silhouette: 'A stepped crown on a closed helm above broad plate and a silver greatsword.' },
      body: { radius: guardRadius, speed: 1.1, maxHp: 1440 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 32, damage: 132, ticks: 40, impactTick: 21 }],
    },
    {
      slot: unit.legendary, contentId: 23455, art: 'legendary', post: 'legendary',
      line: 'legendary', rank: 1, unlockRank: 15, requires: unit.greatswordElite, spawnCooldownTicks: 1050,
      name: 'Bridge Bell', job: 'Lead a siege through heavy fire and crack masonry with a swinging bell ram.',
      appearance: { kind: 'legendary', height: 78, silhouette: 'A walking trestle with two wide stone feet and a bronze bell hung on chains.' },
      body: { radius: 19, speed: 1.15, maxHp: 1720 }, movement: ground,
      powers: [{ shape: 'single', trigger: 15, damage: 152, wallDamage: 100, ticks: 57, impactTick: 27 }],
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
      name: 'Imp', job: 'Slip into narrow gaps and chip away with quick claws.',
      appearance: { kind: 'worker', height: 10, silhouette: 'A tiny crouched body with tall ears and a hook tail.' },
      body: { radius: 2.5, speed: 2.5, maxHp: 10 }, movement: ground,
      powers: [{ shape: 'single', trigger: 2, damage: 1, wallDamage: 1, ticks: 27, impactTick: 8 }],
    },
    {
      slot: unit.infantry, contentId: 2172, art: 'infantry', post: 'infantry',
      line: 'infantry', rank: 1, unlockRank: 2, requires: unit.worker, spawnCooldownTicks: 0,
      name: 'Cinderblade', job: 'Rush unprotected flanks with a hooked blade.',
      appearance: { kind: 'infantry', height: 21, silhouette: 'Sloping shoulders, a chipped brow horn and a short hook blade.' },
      body: { radius: soldierRadius, speed: 2.6, maxHp: 36 }, movement: ground,
      powers: [{ shape: 'single', trigger: 3, damage: baseDamage, wallDamage: 1, ticks: 22, impactTick: 7 }],
    },
    {
      slot: unit.archer, contentId: 9467, art: 'archer', post: 'archer',
      line: 'ranged', rank: 1, unlockRank: 3, requires: unit.infantry, spawnCooldownTicks: 0,
      name: 'Ashbow', job: 'Fire quick volleys through gate openings.',
      appearance: { kind: 'archer', height: 21, silhouette: 'A low hood and bow made from a split horn.' },
      body: { radius: soldierRadius, speed: 2.2, maxHp: 22 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 68, damage: baseDamage, ticks: 38, impactTick: 18,
        flightTicks: 9, minRange: 23, resumeRange: 37, retreatSpeed: 0.65,
      }],
    },
    {
      slot: unit.infantryVeteran, contentId: 38723, art: 'infantryVeteran', post: 'infantryVeteran',
      line: 'infantry', rank: 2, unlockRank: 4, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Clinker Mauler', job: 'Force a way into packed formations with heavy hammer blows.',
      appearance: { kind: 'infantry', height: 26, silhouette: 'A hunched back under stacked slag plates and a one-sided hammer.' },
      body: { radius: 5.5, speed: 2.4, maxHp: 65 }, movement: ground,
      powers: [{ shape: 'single', trigger: 4, damage: 9, wallDamage: 3, ticks: 26, impactTick: 9 }],
    },
    {
      slot: unit.archerVeteran, contentId: 48734, art: 'archerVeteran', post: 'archerVeteran',
      line: 'ranged', rank: 2, unlockRank: 5, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Spinecaster', job: 'Keep up sustained fire as melee troops advance.',
      appearance: { kind: 'archer', height: 27, silhouette: 'A downturned beak, ribbed bracer and backward-pointing spine rack.' },
      body: { radius: 5, speed: 2.2, maxHp: 34 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 82, damage: 7, ticks: 32, impactTick: 14,
        flightTicks: 8, minRange: 23, resumeRange: 36, retreatSpeed: 0.7,
      }],
    },
    {
      slot: unit.medic, contentId: 17978, art: 'medic', post: 'medic',
      line: 'medic', rank: 1, unlockRank: 6, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Ember Stitcher', job: 'Follow fast allies and patch their wounds at close range.',
      appearance: { kind: 'medic', height: 25, silhouette: 'Four narrow hands, a glowing spool and loops of trailing thread.' },
      body: { radius: 4.5, speed: 2.35, maxHp: 45 }, movement: ground,
      powers: [{ shape: 'heal', trigger: 31, amount: 20, ticks: 32, impactTick: 12 }],
    },
    {
      slot: unit.infantryElite, contentId: 6804, art: 'infantryElite', post: 'infantryElite',
      line: 'infantry', rank: 3, unlockRank: 7, requires: unit.infantryVeteran, spawnCooldownTicks: 0,
      name: 'Kiln Breaker', job: 'Trade rapid, heavy cleaver hits with heavily armored troops.',
      appearance: { kind: 'infantry', height: 34, silhouette: 'A flared furnace apron, one chimney shoulder and two slab cleavers.' },
      body: { radius: 6.5, speed: 2.35, maxHp: 104 }, movement: ground,
      powers: [{ shape: 'single', trigger: 6, damage: 16, wallDamage: 5, ticks: 25, impactTick: 8 }],
    },
    {
      slot: unit.archerElite, contentId: 59492, art: 'archerElite', post: 'archerElite',
      line: 'ranged', rank: 3, unlockRank: 8, requires: unit.archerVeteran, spawnCooldownTicks: 0,
      name: 'Crucible Spitter', job: 'Sustain heavy ranged pressure without a long reload.',
      appearance: { kind: 'archer', height: 34, silhouette: 'A suspended crucible chest and a narrow, raised firing spout.' },
      body: { radius: 6, speed: 1.95, maxHp: 58 }, movement: ground,
      powers: [{
        shape: 'arrow', trigger: 98, damage: 15, ticks: 35, impactTick: 15,
        flightTicks: 8, minRange: 26, resumeRange: 42, retreatSpeed: 0.65,
      }],
    },
    {
      slot: unit.engineer, contentId: 32273, art: 'engineer', post: 'engineer',
      line: 'engineer', rank: 1, unlockRank: 9, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Slag Auger', job: 'Chew through masonry with repeated short drills.',
      appearance: { kind: 'engineer', height: 29, silhouette: 'A low harness with a tapered drill and a hooked counterweight tail.' },
      body: { radius: 6.5, speed: 1.85, maxHp: 96 }, movement: ground,
      powers: [{ shape: 'single', trigger: 4, damage: 7, wallDamage: 22, ticks: 30, impactTick: 14 }],
    },
    {
      slot: unit.fast, contentId: 40609, art: 'fast', post: 'fast',
      line: 'fast', rank: 1, unlockRank: 10, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Flint Jackal', job: 'Run through smaller gaps to harry isolated ranged troops.',
      appearance: { kind: 'fast', height: 24, silhouette: 'A low four-legged runner with split foreclaws and flint along its spine.' },
      body: { radius: 6.5, speed: 3.75, maxHp: 98 }, movement: ground,
      powers: [{ shape: 'single', trigger: 4, damage: 17, wallDamage: 2, ticks: 21, impactTick: 6 }],
    },
    {
      slot: unit.flier, contentId: 40796, art: 'flier', post: 'flier',
      line: 'flier', rank: 1, unlockRank: 11, requires: unit.archer, spawnCooldownTicks: 0,
      name: 'Hookwing', job: 'Cross obstacles and dive on isolated troops where there is room to land.',
      appearance: { kind: 'flier', height: 25, silhouette: 'A crescent wing with hooked tips and long folded talons.' },
      body: { radius: 7, speed: 3.15, maxHp: 121 }, movement: { kind: 'flight', altitude: 38 },
      powers: [{ shape: 'single', trigger: 7, damage: 23, wallDamage: 3, ticks: 27, impactTick: 9 }],
    },
    {
      slot: unit.greatsword, contentId: 49744, art: 'guard0', post: 'greatsword',
      line: 'greatsword', rank: 1, unlockRank: 12, requires: unit.infantryElite, spawnCooldownTicks: 300,
      name: 'Horn Squire', job: 'Close on dense melee troops and clear space with a single wide slash.',
      appearance: { kind: 'armoredGuard', tier: 0, height: guardHeight, silhouette: 'Short horns, a wide red cloak and an oversized ember blade.' },
      body: { radius: guardRadius, speed: 1.05, maxHp: 760 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 26, damage: 80, ticks: 54, impactTick: 21 }],
    },
    {
      slot: unit.greatswordVeteran, contentId: 20775, art: 'guard1', post: 'greatswordVeteran',
      line: 'greatsword', rank: 2, unlockRank: 13, requires: unit.greatsword, spawnCooldownTicks: 450,
      name: 'Hellguard', job: 'Pursue shifting formations and cut down their middle ranks.',
      appearance: { kind: 'armoredGuard', tier: 1, height: guardHeight, silhouette: 'A violet face with medium hooked horns above a scalloped cloak.' },
      body: { radius: guardRadius, speed: 1.15, maxHp: 1080 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 29, damage: 111, ticks: 47, impactTick: 21 }],
    },
    {
      slot: unit.greatswordElite, contentId: 62685, art: 'guard2', post: 'greatswordElite',
      line: 'greatsword', rank: 3, unlockRank: 14, requires: unit.greatswordVeteran, spawnCooldownTicks: 600,
      name: 'Pit sovereign', job: 'Chase down the densest part of a horde and cleave across several ranks.',
      appearance: { kind: 'armoredGuard', tier: 2, height: guardHeight, silhouette: 'Tall horns framing a crown above a ragged cloak and ember greatsword.' },
      body: { radius: guardRadius, speed: 1.25, maxHp: 1380 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 10, areaRadius: 32, damage: 147, ticks: 42, impactTick: 21 }],
    },
    {
      slot: unit.legendary, contentId: 10687, art: 'legendary', post: 'legendary',
      line: 'legendary', rank: 1, unlockRank: 15, requires: unit.greatswordElite, spawnCooldownTicks: 1050,
      name: 'Gorge Maw', job: 'Sweep an entire approach with a crushing bite across a wide arc.',
      appearance: { kind: 'legendary', height: 70, silhouette: 'A broad, legged jaw of basalt with a narrow ridge of glowing teeth.' },
      body: { radius: 18, speed: 1.4, maxHp: 1650 }, movement: ground,
      powers: [{ shape: 'forwardCircle', trigger: 15, areaRadius: 36, damage: 195, ticks: 55, impactTick: 25 }],
    },
  ],
} as const satisfies RosterDefinition

export const unitCatalogs = /* @__PURE__ */ defineUnitCatalogs({ humans, demons })

export function unitFor(race: Race, slot: UnitSlot): UnitDefinition {
  const spec = unitCatalogs[race].bySlot.get(slot)
  if (!spec) throw new RangeError(`No ${race} unit at slot ${slot}`)
  return spec
}

export function guardSpec(race: Race, tier: Tier) {
  const spec = unitFor(race, unitCatalogs[race].guards[tier])
  const strike = spec.powers.find(power => power.shape === 'forwardCircle')
  if (!strike || spec.appearance.kind !== 'armoredGuard') {
    throw new RangeError(`Invalid ${race} armored guard tier ${tier}`)
  }
  return { name: spec.name, body: spec.body, appearance: spec.appearance, strike }
}
