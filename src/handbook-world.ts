import { biomeFor } from './content/biomes.ts'
import { ground, grounds, type Ground } from './content/ground.ts'
import type { Ornament } from './content/ornaments.ts'
import type { Race } from './content/races.ts'
import type { Location } from './generation/campaign-base.ts'
import type { Prop } from './generation/neighborhood.ts'
import { townKind } from './generation/town.ts'
import type { Row } from './handbook-damage.ts'
import type { FieldCard } from './handbook-links.ts'
import type { Army } from './input/hotbar-layout.ts'
import type { GroveHit } from './input/inspect-ground.ts'
import { categories, settlements, wizard, wizardGuide, wizardRows } from './locale/en/bestiary.ts'
import { raceName } from './locale/en/content.ts'
import * as text from './locale/en/handbook.ts'
import { hpTip, reach } from './locale/en/handbook-facts.ts'
import * as guide from './locale/en/handbook-world.ts'
import { allianceName, capitalName, ruins } from './locale/en/kingdom.ts'
import { abilityLabels } from './locale/en/upgrades.ts'
import { marker, settlementSheet } from './rendering/atlas-settlements.ts'
import { magicRange, wizardHealth } from './wizard.ts'
import type { GameSnapshot } from './world.ts'

type GroundArt = { kind: 'ground' } & (GroveHit | { ground: Ground | 'road' })
export type WorldArt = GroundArt
  | { kind: 'resident', race: Race }
  | { kind: 'scenery', race: Race, prop: Prop['kind'], u: number, v: number }
  | { kind: 'scenery', race: Race, prop: Ornament['species'], variant: number }

export type WorldSubject = WorldArt
  | { kind: 'wizard' }
  | { kind: 'settlement', site: Location, owned: boolean }

function terrainCard(illustration: GroundArt): FieldCard {
  const surface = illustration.ground
  const [name, description] = guide.surface[surface]
  const category = guide.terrain
  if (surface === 'road') {
    const { name: upgrade, effect } = abilityLabels.royalRoads
    return { page: 'topic:map', name, category, description, illustration,
      rows: [['speed', guide.groundTroops, guide.roadSpeed], ['magic', upgrade, effect]] }
  }
  const open = grounds[surface].elevations !== 0
  const rows: Row[] = [['ground', guide.groundTroops, open ? guide.passable : guide.blocked, undefined, open ? 'yes' : 'no']]
  const native = surface === ground.grass ? 'humans' : surface === ground.ash ? 'demons' : undefined
  if (native) rows.push(['troops', guide.nativeTo, raceName(native)], ['shield', text.terrainBonus, text.terrainCombat])
  if (!open) rows.push(['magic', guide.summoning, guide.blocked, undefined, 'no'])
  return { page: native ? 'topic:terrain' : 'topic:map', name, category, description, illustration, rows }
}

function settlementCard(site: Location, owned: boolean): FieldCard {
  const { town } = site
  const clearing = !town && (owned || site.id === 0)
  const kind = town ? townKind(town.level) : site.kind
  const pin = marker({ kind: clearing ? 'Clearing' : kind, race: town?.race ?? site.race })
  pin.style.setProperty('--settlement-sheet', settlementSheet)
  const level = owned ? town?.level ?? 0 : site.difficulty
  const rows: Row[] = []
  if (owned || level) rows.push(['star', guide.level, text.number(level)])
  if (!clearing) {
    const race = raceName(town?.race ?? site.race)
    rows.push(['troops', guide.faction, town?.ally ? allianceName(race, raceName(town.ally)) : race])
  }
  rows.push(['terrain', guide.terrain, biomeFor(site.biome).name])
  return {
    page: clearing ? owned ? 'topic:kingdom' : 'topic:summon' : `settlement:${kind}`,
    name: town?.capital ? capitalName(site.name) : site.name,
    category: clearing ? owned ? ruins : guide.clearing : text.category(kind, owned ? guide.friendly : guide.enemy),
    description: clearing ? owned ? guide.rebuild : guide.opening : owned ? guide.grow : settlements[kind],
    marker: pin, rows,
  }
}

export function worldCard(subject: WorldSubject, army: Army, snapshot: GameSnapshot): FieldCard {
  if (subject.kind === 'ground') return terrainCard(subject)
  if (subject.kind === 'settlement') return settlementCard(subject.site, subject.owned)
  if (subject.kind === 'resident') return {
    name: guide.resident, category: raceName(subject.race), description: guide.flee, illustration: subject,
    rows: [['heal', guide.repairs, guide.repairTargets], ['sword', guide.capture, guide.optional]],
  }
  if (subject.kind === 'scenery') return {
    name: guide.props[subject.prop === 'pine' || subject.prop === 'oak' ? 'ornamentalTree' : subject.prop],
    category: text.category(raceName(subject.race), guide.scenery), description: guide.decorative, illustration: subject, rows: [],
  }
  const max = wizardHealth(army.abilities)
  const hp = snapshot.wizardHp
  return {
    page: 'topic:wizard', name: wizard, category: categories.basics, illustration: 'wizard', description: wizardGuide,
    statsRows: [
      hp === undefined ? ['health', text.maxHP, text.number(max)] : ['health', text.hp, text.durability(hp, max), hpTip],
      ['range', reach, text.distance(magicRange(army.abilities))],
    ],
    rows: [['heal', guide.recovery, guide.outsideCombat], ...wizardRows],
  }
}
