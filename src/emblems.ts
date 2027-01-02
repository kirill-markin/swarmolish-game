import type { unitTracks, spellTracks } from './content/training-ids.ts'
import type { Ability, Passive, Spell, Upgrade } from './progression.ts'
import { kingdom, upgrades } from './emblem-layout.ts'
import atlas from './generated/emblems.webp.ts'
import kingdomAtlas from './generated/kingdom-emblems.webp.ts'
import { wizardActions, type WizardAction } from './wizard-actions.ts'

// Cell indices in the 8 × 6 upgrade sheet. Recall has its own small hotbar sheet.
const spells = {
  fireball: 0, healing: 1, shockWave: 2, arrowStorm: 3, giantsFist: 4, iceWall: 5, protectiveDome: 6, tornado: 7,
  earthquake: 8, portal: 9, resurrection: 10, timeStop: 11, armageddon: 12, blackHole: 13, cataclysm: 14, moonfall: 15,
} satisfies Record<Spell, number>

const ranks = 28, blade = 29, shield = 30, target = 31, arrows = 32, flame = 33, boot = 34, area = 35
const wings = 36, hourglass = 37, dazzle = 38, fangs = 39, pairedCare = 40, swarm = 41, poison = 42

const passives = {
  wideBrush: 16, wideBrushII: 16, wideBrushIII: 16, magicalPresence: 17, magicalPresenceII: 17, vitality: 18, regeneration: 19, sappers: 20,
  magicReserve: 21, soulHarvest: 22, bloodSacrifice: 23, spellEcho: 24, phoenix: 25,
} satisfies Record<Passive, number>

const kingdomSkills = {
  raiseSettlement: 0, teleport: 1, returnHome: 2, royalRoads: 3, greaterInfluence: 4, arcaneTowers: 5, borderlands: 6,
  omnipresence: 7, empireOfMagic: 8, greatArchitect: 9, capital: 10, metropolis: 11, secondLife: 12, prosperity: 13,
  reconstruction: 14, divineConquest: 15, transfiguration: 16, instantTransfiguration: 17, alliance: 18, militaryEmpire: 19, blessedLands: 20,
} satisfies Record<Exclude<Ability, Passive>, number>

const recalls = { eraser: 26, recallAll: 27 } satisfies Record<Exclude<WizardAction, 'moveWizard'>, number>
type StatKeys<T> = T extends object ? keyof T : never
type Rosters = typeof unitTracks[keyof typeof unitTracks]
type Stat = 'limit' | StatKeys<Rosters[keyof Rosters] | typeof spellTracks[Spell]>

const training = {
  limit: ranks, health: passives.vitality, shieldDurability: shield, coverWidth: area, lastStand: passives.phoenix,
  woodDamage: blade, torches: passives.sappers, range: target, firingRate: arrows, fireArrows: flame, skyHunter: wings,
  healing: spells.healing, secondAlly: pairedCare, deathPulse: spells.shockWave, speed: boot, chargeDamage: blade,
  knockback: spells.shockWave, pierce: arrows, breachDamage: passives.sappers, roof: shield, silence: spells.timeStop,
  damage: blade, fragments: dazzle, burningShots: spells.fireball, wings, cleave: blade, leap: boot,
  blind: dazzle, pillar: spells.resurrection, backstab: target, spines: spells.arrowStorm, poison,
  sprint: arrows, execute: fangs, armorDamage: blade, takeoff: wings, interrupt: spells.timeStop,
  sweep: spells.shockWave, firstHit: dazzle, abduction: wings, blastRadius: area, ignite: spells.armageddon, stone: passives.sappers,
  capacity: fangs, ring: area, swallow: swarm, feast: spells.healing, hellfire: flame,
  burningGround: spells.fireball, volley: spells.armageddon, fissures: spells.earthquake, gates: spells.portal,
  radius: area, shockwave: spells.shockWave, split: spells.armageddon, density: swarm, length: arrows, strength: shield,
  duration: hourglass, distance: arrows, count: ranks,
} satisfies Record<Stat, number>

const emblems = { ...spells, ...passives, ...recalls }
const future = { mark: 43, technocrats: 44, insects: 45, undead: 46, magic: 47 }

const standard = { ...upgrades, url: atlas }
const heraldry = { ...kingdom, url: kingdomAtlas }

function cell(index: number, { url, columns, rows } = standard, symbol?: string) {
  const tag = symbol ? 'symbol' : 'svg'
  const attributes = symbol ? `id="future-${symbol}"` : 'aria-hidden="true"'
  return `<${tag} ${attributes} viewBox="${index % columns} ${Math.floor(index / columns)} 1 1"
    overflow="hidden" preserveAspectRatio="xMidYMid slice">
    <image href="${url}" width="${columns}" height="${rows}"/>
  </${tag}>`
}

export function futureSymbols() {
  return Object.entries(future).map(([id, index]) => cell(index, standard, id)).join('')
}

export function futureEmblem(id: Exclude<keyof typeof future, 'mark'>) {
  return cell(future[id])
}

export function statEmblem(stat: Stat): string {
  return cell(training[stat])
}

export function emblem(id: Ability | Spell | Upgrade | WizardAction | 'owned' | 'future'): string {
  if (id === 'moveWizard') return wizardActions.moveWizard.icon
  if (id === 'future') return cell(future.mark)
  if (id === 'owned') return `<svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M1 9h4v3h3V9h3V6h3V3h5v5h-3v3h-3v3h-3v3H6v-2H4v-2H1z"/></svg>`
  if (Object.hasOwn(kingdomSkills, id)) return cell(kingdomSkills[id as keyof typeof kingdomSkills], heraldry)
  const index = Object.hasOwn(emblems, id)
    ? emblems[id as keyof typeof emblems]
    : training[id.split('.').at(-2) as Stat]
  if (typeof index !== 'number') throw new RangeError(`Missing emblem for ${id}`)
  return cell(index)
}
