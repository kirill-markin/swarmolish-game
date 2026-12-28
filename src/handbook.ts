import { unitJob } from './content/unit-jobs.ts'
import { bombard } from './content/bombard.ts'
import { outpostSpec } from './content/buildings.ts'
import { defenderUnit, type BattleUnit } from './content/creatures.ts'
import { bodyClass } from './content/matchups.ts'
import { races } from './content/races.ts'
import { unitFor, wallAttack, type UnitId } from './content/units.ts'
import { emblem } from './emblems.ts'
import { garrisonDamageRows, type Row } from './handbook-damage.ts'
import type { FieldSubject } from './input/inspect-field.ts'
import { blockPercent, cooldown, duration, trainUnit, type Ability, type Spell, type armyFor } from './progression.ts'
import { abilityLabels, spells } from './progression-labels.ts'
import { portrait, secondsLeft, type Portraits } from './roster.ts'
import { siteMaterial, stepMs, type GameSnapshot, type Level } from './world.ts'
import './handbook.css'

export { contextualDamageRows } from './handbook-damage.ts'

export type HandbookSubject = FieldSubject | { kind: 'tool', tool: 'eraser' } | { kind: 'spell', spell: Spell }
type HandbookContext = Readonly<{
  level: Level
  army: ReturnType<typeof armyFor>
  snapshot: GameSnapshot
  portraits: Portraits
}>
type Card = Readonly<{
  name: string
  category: string
  description: string
  icon?: string | HTMLCanvasElement
  rows: readonly Row[]
}>
type UnitStats = Pick<BattleUnit, 'body' | 'movement' | 'powers' | 'structureRange'>
type UnitEntry = Readonly<{ id: UnitId, race: Level['race'], side: 'player' | 'settlement', stats: UnitStats }>
export type ContextualDamageRows = (entry: UnitEntry, context: HandbookContext) => readonly Row[]

const number = (value: number) => String(Math.round(value * 100) / 100)
const distance = (value: number) => number(value) + ' px'
const seconds = (value: number) => number(value) + ' s'
const interval = (ticks: number) => seconds(ticks * stepMs / 1000)
const speed = (perTick: number) => distance(perTick * 1000 / stepMs) + '/s'

function unitRows(entry: UnitEntry): Row[] {
  const { id, race, side, stats } = entry
  const base = unitFor(race, id)
  const [original] = base.powers
  const [power] = stats.powers
  const compare = (start: string, actual: string) => start === actual ? actual
    : `${start} → ${actual} ${side === 'player' ? 'trained' : 'here'}`
  const rows: Row[] = [
    ['Max HP', compare(number(base.body.maxHp), number(stats.body.maxHp))],
    ['Body class', bodyClass(stats.body) === 'armored' ? 'Armored' : 'Light'],
    ['Movement', `${stats.movement.kind} · ${compare(speed(base.body.speed), speed(stats.body.speed))}`],
    [power.shape === 'heal' ? 'Healing range' : 'Attack range', compare(distance(original.trigger), distance(power.trigger))],
    [power.shape === 'heal' ? 'Heal interval' : 'Attack interval', compare(interval(original.ticks), interval(power.ticks))],
  ]
  if (power.shape === 'heal') {
    rows.push(['Damage', 'None'], ['Healing per cast', number(power.amount) + ' HP'])
  } else {
    rows.push(['Nominal damage per hit', compare(number(original.shape === 'heal' ? 0 : original.damage), number(power.damage))])
    const wall = side === 'player' && wallAttack(stats)
    const originalWall = wall && wallAttack(base)
    if (wall && originalWall) {
      rows.push(['Nominal wall damage', compare(number(originalWall.wallDamage), number(wall.wallDamage))])
    }
    if (power.shape === 'arrow') rows.push(['Minimum range', distance(power.minRange)])
    if (stats.structureRange !== undefined && stats.structureRange !== power.trigger) {
      rows.push(['Range vs buildings', compare(distance(original.trigger), distance(stats.structureRange))])
    }
    if (power.shape === 'forwardCircle') {
      rows.push(['Sweep radius', compare(distance(original.shape === 'forwardCircle' ? original.areaRadius : 0), distance(power.areaRadius))])
      if (power.counter) rows.push(['Against attacking troops', `×${number(power.counter)} damage`])
    }
  }
  if (side === 'player') {
    rows.push(['Summon cooldown', base.spawnCooldownTicks ? interval(base.spawnCooldownTicks) : 'None'])
  }
  return rows
}

function troopCard(tool: UnitId, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): Card {
  const { army, snapshot, portraits } = context
  const race = army.playerRace
  const base = unitFor(race, tool)
  const stats = snapshot.unitSpecs?.player[tool] ?? trainUnit(race, tool, army.upgrades)
  const entry: UnitEntry = { id: tool, race, side: 'player', stats }
  const rows = unitRows(entry)
  if (base.spawnCooldownTicks) {
    const remaining = secondsLeft((snapshot.spawnReadyAt?.[tool] ?? snapshot.tick) - snapshot.tick)
    rows.push(['Summon status', remaining ? `${remaining} s to ready` : 'Ready'])
  }

  const relevant: Ability[] = ['reserves']
  const [power] = stats.powers
  if (power.shape !== 'heal') relevant.push('siegecraft')
  if (power.shape === 'arrow') relevant.push('multishot', 'deadeye')
  if (wallAttack(stats)) relevant.push('sappers')
  if (base.line === 'infantry') {
    relevant.push('shieldWall', 'lastBlast')
    if (army.upgrades.shields) rows.push(['Hits blocked', `${blockPercent(army.upgrades.shields)}% trained`])
  }
  if (extraDamage) rows.push(...extraDamage(entry, context))
  for (const id of relevant) {
    if (army.abilities.has(id)) rows.push([abilityLabels[id].name, abilityLabels[id].effect])
  }

  return { name: base.name, category: `${races[race].name} · Your army`, description: unitJob(race, tool), icon: portrait(portraits, tool), rows }
}

function defenderCard(index: number, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): Card {
  const { level, snapshot } = context
  const stats = snapshot.unitSpecs?.settlement[index] ?? defenderUnit(level.guards[index].creature, level.race)
  const { id, race, name } = stats
  const entry: UnitEntry = { id, race, side: 'settlement', stats }
  const rows: Row[] = [['Current HP', number(snapshot.guards[index].hp)], ...unitRows(entry)]
  if (extraDamage) rows.push(...extraDamage(entry, context))
  return { name, category: `${races[race].name} · Settlement defender`, description: unitJob(race, id), rows }
}

function spellCard(spell: Spell, snapshot: GameSnapshot): Card {
  const { name, effect } = spells[spell]
  const start = snapshot.castAt[spell]
  const elapsed = start === undefined ? cooldown : (snapshot.tick - start) * stepMs / 1000
  const status = elapsed < duration ? `Active · ${Math.ceil(duration - elapsed)} s left`
    : elapsed < cooldown ? `${Math.ceil(cooldown - elapsed)} s to ready` : 'Ready'
  return {
    name, category: 'Spell', description: effect, icon: emblem(spell),
    rows: [['Duration', seconds(duration)], ['Cooldown from cast', seconds(cooldown)], ['Status', status]],
  }
}

function siteCard(index: number, { level, snapshot }: HandbookContext): Card {
  const towerIndex = index - level.buildings.length
  const tower = level.towers[towerIndex]
  const site = tower ?? level.buildings[index]
  const kind = tower ? tower.kind ?? 'bombard' : level.buildings[index].kind ?? 'keep'
  const race = races[level.race]
  const rows: Row[] = [
    ['HP', `${number(snapshot.hp[index])} / ${number(site.maxHp)}`],
    ['Material', siteMaterial(level, index)],
  ]
  const { garrison } = site
  if (garrison) rows.push(['Garrison', `${garrison.shots} per volley · ${distance(garrison.range)} range · every ${interval(garrison.reloadTicks)}`], ...garrisonDamageRows())
  let description = garrison ? 'The garrison fires at nearby troops.' : 'Demolish this building to help capture the settlement.'
  if (level.fort?.keep === index) description = 'Destroying this stronghold collapses its remaining walls.'
  if (kind === 'bombard') {
    description = 'Lobs shells over walls. The marked ground takes splash damage when the shell lands.'
    rows.push(['Shell range', `${number(bombard.minRange)}–${distance(bombard.range)}`], ['Blast radius', distance(bombard.blastRadius)],
      ['Shell damage', number(bombard.damage)], ['Reload', interval(bombard.reloadTicks)])
  }

  if (tower) {
    const { recruit, support } = outpostSpec(tower.kind)
    const reserve = level.guards.findIndex(home => home.reserveFor === towerIndex)
    if (recruit && reserve >= 0) {
      const defender = defenderUnit(level.guards[reserve].creature, level.race)
      const ticks = snapshot.training[reserve]
      const status = ticks === 0 ? 'Deployed' : ticks === -1 ? 'Waiting for a clear exit' : `Training · ${secondsLeft(ticks)} s left`
      description = 'Trains one defender at a time and begins training a replacement after a loss.'
      rows.push(['Recruit', defender.name], ['Training time', interval(recruit.ticks)], ['Production', status])
    }
    if (support) {
      const effect = support.kind === 'attack' ? 'Boosts nearby defenders’ attacks.'
        : support.kind === 'heal' ? 'Heals nearby defenders.'
          : support.kind === 'repair' ? 'Repairs nearby buildings.'
            : 'Shortens nearby defenders’ attack recovery.'
      rows.push(['Support', effect], ['Support range', distance(support.range)])
    }
  }

  return { name: race.buildings[kind], category: `${race.name} · Building`, description, rows }
}

function cardFor(subject: HandbookSubject, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): Card {
  if (subject.kind === 'spell') return spellCard(subject.spell, context.snapshot)
  if (subject.kind === 'site') return siteCard(subject.index, context)
  if (subject.kind === 'defender') return defenderCard(subject.index, context, extraDamage)
  if (subject.tool !== 'eraser') return troopCard(subject.tool, context, extraDamage)
  return {
    name: 'Eraser', category: 'Brush tool',
    description: 'Sweep over your troops to free space for reinforcements.',
    rows: [['Casualties', 'Erased troops do not count as losses.']],
  }
}

export function renderHandbook(container: HTMLElement, subject: HandbookSubject, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): void {
  const card = cardFor(subject, context, extraDamage)
  const category = document.createElement('small')
  category.textContent = card.category
  const title = document.createElement('h3')
  title.textContent = card.name
  if (typeof card.icon === 'string') title.insertAdjacentHTML('afterbegin', card.icon)
  else if (card.icon) title.prepend(card.icon)
  const description = document.createElement('p')
  description.textContent = card.description
  const details = document.createElement('dl')
  for (const [label, value] of card.rows) {
    const term = document.createElement('dt')
    term.textContent = label
    const definition = document.createElement('dd')
    definition.textContent = value
    const row = document.createElement('div')
    row.append(term, definition)
    details.append(row)
  }
  container.replaceChildren(category, title, description, details)
}
