import { stepMs } from '../world-core.ts'
import { rank as trainingRank, type Ranks } from './training.ts'

export const spellIds = {
  fireball: 81001, healing: 81002, shockWave: 81003, arrowStorm: 81004, giantsFist: 81005, iceWall: 81006,
  protectiveDome: 81007, tornado: 81008, earthquake: 81009, portal: 81010, resurrection: 81011, timeStop: 81012,
  armageddon: 81013, blackHole: 81014, cataclysm: 81015, moonfall: 81016,
} as const
export type Spell = keyof typeof spellIds

type SpellDefinition = Readonly<{
  name: string, effect: string, tier: 'common' | 'epic' | 'legendary'
  cooldown: number, duration: number, radius: number
}>

export const spellCatalog = {
  fireball: { name: 'Fireball', effect: 'Blast and scatter friendly and enemy ground troops. Ignite wooden buildings.',
    tier: 'common', cooldown: 8, duration: 0, radius: 32 },
  healing: { name: 'Healing', effect: 'Restore health to allied troops in a green wave.',
    tier: 'common', cooldown: 10, duration: 0, radius: 75 },
  shockWave: { name: 'Shock Wave', effect: 'Scatter enemy ground troops and stun them on landing.',
    tier: 'common', cooldown: 9, duration: 1, radius: 68 },
  arrowStorm: { name: 'Arrow Storm', effect: 'Shower a wide area with arrows, hitting both ground troops and fliers.',
    tier: 'common', cooldown: 12, duration: 2, radius: 96 },
  giantsFist: { name: 'Giant’s Fist', effect: 'Crush the nearest ground enemy, wall or building with a single blow.',
    tier: 'common', cooldown: 14, duration: 0, radius: 24 },
  iceWall: { name: 'Ice Wall', effect: 'Drag to raise an ice barrier that blocks both armies on the ground.',
    tier: 'common', cooldown: 15, duration: 6, radius: 7 },
  protectiveDome: { name: 'Protective Dome', effect: 'Intercept enemy projectiles entering the dome until its shield breaks.',
    tier: 'epic', cooldown: 35, duration: 10, radius: 92 },
  tornado: { name: 'Tornado', effect: 'Drag to send a vortex through enemy ranks and wooden buildings.',
    tier: 'epic', cooldown: 45, duration: 5, radius: 55 },
  earthquake: { name: 'Earthquake', effect: 'Shatter walls and stone buildings without harming troops.',
    tier: 'epic', cooldown: 50, duration: 2, radius: 152 },
  portal: { name: 'Portal', effect: 'Draw troops inside intact walls on open ground within the portal.',
    tier: 'epic', cooldown: 60, duration: 5, radius: 52 },
  resurrection: { name: 'Resurrection', effect: 'Raise nearby fallen troops of both armies as temporary allies. Each body can rise once.',
    tier: 'epic', cooldown: 75, duration: 20, radius: 136 },
  timeStop: { name: 'Time Stop', effect: 'Freeze enemies, towers and incoming shots while your troops keep fighting.',
    tier: 'epic', cooldown: 90, duration: 6, radius: 175 },
  armageddon: { name: 'Armageddon', effect: 'Rain meteors on the marked circles. Troops between impacts survive.',
    tier: 'legendary', cooldown: 300, duration: 5, radius: 450 },
  blackHole: { name: 'Black Hole', effect: 'Drag armies and projectiles into the vortex and swallow settlements in its core.',
    tier: 'legendary', cooldown: 480, duration: 5, radius: 600 },
  cataclysm: { name: 'Cataclysm', effect: 'Send a shock wave out from the center, leveling settlements in its path.',
    tier: 'legendary', cooldown: 600, duration: 4, radius: 850 },
  moonfall: { name: 'Moonfall', effect: 'Drown an entire region in a lake that remains on the world map.',
    tier: 'legendary', cooldown: 900, duration: 7, radius: 2500 },
} as const satisfies Record<Spell, SpellDefinition>

export type LegendarySpell = { [K in Spell]: typeof spellCatalog[K]['tier'] extends 'legendary' ? K : never }[Spell]

export function isLegendary(spell: Spell): spell is LegendarySpell {
  return spellCatalog[spell].tier === 'legendary'
}

const trainedRadius: Readonly<Partial<Record<Spell, number>>> = {
  fireball: 60, healing: 135, shockWave: 160, arrowStorm: 170, protectiveDome: 160, tornado: 95,
  earthquake: 270, portal: 115, resurrection: 250, timeStop: 310, cataclysm: 1500, moonfall: 4200,
}

export function spellStats(spell: Spell, ranks?: Ranks) {
  const base: SpellDefinition = spellCatalog[spell]
  const rank = (key: string) => trainingRank(ranks, spell + '.' + key)
  const stats = {
    radius: rank('radius') ? trainedRadius[spell] ?? base.radius : base.radius,
    duration: base.duration, cooldown: base.cooldown, distance: 0, count: 0, damage: 0,
    healing: rank('healing') ? 180 : 60, knockback: rank('knockback') ? 120 : 48, density: 10,
    strength: rank('strength') ? 100 : 30,
    split: rank('split') > 0, burning: rank('burningGround') > 0,
  }
  switch (spell) {
    case 'fireball': stats.damage = rank('damage') ? 120 : 75; break
    case 'giantsFist': stats.damage = rank('damage') ? 1200 : 450; break
    case 'earthquake': stats.damage = rank('damage') ? 1800 : 650; break
    case 'iceWall':
      stats.distance = rank('length') ? 320 : 135
      stats.strength = rank('strength') ? 30 : 10
      if (rank('strength')) stats.duration = 15
      break
    case 'tornado':
      stats.distance = rank('distance') ? 600 : 260
      stats.duration = Math.round(base.duration * stats.distance / 260 * 10) / 10
      break
    case 'portal': if (rank('duration')) stats.duration = 15; break
    case 'timeStop': if (rank('duration')) stats.duration = 14; break
    case 'resurrection':
      stats.count = [8, 32, 96][rank('count')]
      if (rank('radius')) stats.duration = 50
      break
    case 'armageddon': stats.count = 16; break
  }
  return stats
}

const ticksPerSecond = Math.round(1000 / stepMs)

export function spellStatus(spell: Spell, magicReserve: boolean, last: number | undefined, tick: number) {
  const capacity = magicReserve && spellCatalog[spell].tier === 'common' ? 2 : 1
  const period = spellCatalog[spell].cooldown * ticksPerSecond
  const elapsed = last === undefined ? capacity * period : tick - last
  const charges = Math.min(capacity, Math.floor(elapsed / period))
  const cooldown = charges === capacity ? 0 : (period - elapsed % period) / ticksPerSecond
  // Backdate the first cast by one period per remaining charge. The same clock
  // then tracks both a single cooldown and sequentially refilling reserves.
  const spentAt = charges === capacity ? tick - (capacity - 1) * period : last! + period
  const fullAt = last === undefined ? tick : last + capacity * period
  const refundedAt = last === undefined ? undefined : last - period
  return { charges, capacity, cooldown, spentAt, fullAt, refundedAt }
}
