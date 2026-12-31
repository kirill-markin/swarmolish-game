import { citySections, outside, outwork } from './city-wall.ts'
import { deployed } from './battle-counts.ts'
import { unitJob } from './content/unit-jobs.ts'
import { reserveTrainingTicks, type SiteTactic } from './content/buildings.ts'
import { materialFor, materialNames } from './content/materials.ts'
import { defenderUnit, type BattleUnit } from './content/creatures.ts'
import { bodyClass } from './content/matchups.ts'
import { races, type Race } from './content/races.ts'
import { armyUnit, unitFor, wallAttack, type UnitSlot } from './content/units.ts'
import { emblem } from './emblems.ts'
import { buildingEffectivenessRow, garrisonDamageRows, type Row } from './handbook-damage.ts'
import type { FieldSubject } from './input/inspect-field.ts'
import { blockPercent, cooldown, duration, trainUnit, type Ability, type Spell, type armyFor } from './progression.ts'
import { abilityLabels, spells } from './progression-labels.ts'
import { recallSkills } from './recall.ts'
import { secondsLeft } from './roster.ts'
import { figureColumn } from './rendering/portrait-size.ts'
import humans from './generated/humans-figures.webp.ts'
import demons from './generated/demons-figures.webp.ts'
import { reachesAir } from './simulation/powers.ts'
import { fortMaterial, fortSpec, siteMaterial, siteSpec, stepMs, towerSpec, type GameSnapshot, type InspectedTroop, type Level, type SiteEffect } from './world.ts'
import './handbook.css'

export { contextualDamageRows } from './handbook-damage.ts'

export type HandbookSubject = FieldSubject | { kind: 'tool', tool: UnitSlot | keyof typeof recallSkills } | { kind: 'spell', spell: Spell }
type HandbookContext = Readonly<{
  level: Level
  army: ReturnType<typeof armyFor>
  snapshot: GameSnapshot
}>
type Card = Readonly<{
  name: string
  category: string
  description: string
  icon?: string
  figure?: UnitEntry
  rows: readonly Row[]
}>
type UnitStats = Pick<BattleUnit, 'body' | 'movement' | 'powers' | 'structureRangeBonus'>
type UnitEntry = Readonly<{ id: UnitSlot, race: Level['race'], side: 'player' | 'settlement', stats: UnitStats }>
export type ContextualDamageRows = (entry: UnitEntry, context: Pick<HandbookContext, 'army'>) => readonly Row[]

const number = (value: number) => String(Math.round(value * 100) / 100)
const distance = (value: number) => number(value) + ' px'
const seconds = (value: number) => number(value) + ' s'
const interval = (ticks: number) => seconds(ticks * stepMs / 1000)
const speed = (perTick: number) => distance(perTick * 1000 / stepMs) + '/s'

export function unitRows(entry: UnitEntry): Row[] {
  const { id, race, side, stats } = entry
  const base = unitFor(race, id)
  const compare = (start: string, actual: string) => start === actual ? actual
    : `${start} → ${actual} ${side === 'player' ? 'trained' : 'here'}`
  const rows: Row[] = [
    ['Max HP', compare(number(base.body.maxHp), number(stats.body.maxHp))],
    ['Body class', bodyClass(stats.body) === 'armored' ? 'Armored' : 'Light'],
    ['Movement', `${stats.movement.kind} · ${compare(speed(base.body.speed), speed(stats.body.speed))}`],
  ]
  for (const [index, power] of stats.powers.entries()) {
    const original = base.powers[index] ?? power
    if (stats.powers.length > 1) rows.push([`Power ${index + 1}`, power.shape === 'heal' ? 'Heal'
      : power.shape === 'arrow' ? 'Shot' : power.shape === 'forwardCircle' ? 'Sweep' : 'Strike'])
    rows.push(
      [power.shape === 'heal' ? 'Healing range' : 'Attack range', compare(distance(original.trigger), distance(power.trigger))],
      [power.shape === 'heal' ? 'Heal interval' : 'Attack interval', compare(interval(original.ticks), interval(power.ticks))],
    )
      if (power.shape === 'heal') {
      rows.push(['Damage', 'None'], ['Healing per cast', number(power.amount) + ' HP'])
    } else {
      rows.push(['Targets', reachesAir(power, stats.movement) ? 'Ground and airborne' : 'Ground only'])
      rows.push(['Nominal damage per hit', compare(number(original.shape === 'heal' ? 0 : original.damage), number(power.damage))])
      if (side === 'player' && stats.movement.kind !== 'flight' && power.shape === 'single' && power.wallDamage > 0) {
        rows.push(['Nominal wall damage', compare(number(original.shape === 'single' ? original.wallDamage : 0), number(power.wallDamage))])
      }
      if (power.shape === 'arrow') rows.push(['Minimum range', distance(power.minRange)])
      if (power.shape === 'arrow' && stats.structureRangeBonus) {
        rows.push(['Range vs buildings', compare(distance(original.trigger), distance(power.trigger + stats.structureRangeBonus))])
      }
      if (power.shape === 'forwardCircle') {
        rows.push(['Sweep radius', compare(distance(original.shape === 'forwardCircle' ? original.areaRadius : 0), distance(power.areaRadius))])
        if (power.counter) rows.push(['Against troops attacking at impact', `×${number(power.counter)} nominal damage`])
      }
    }
  }
  if (side === 'player') {
    rows.push(['Summon cooldown', base.spawnCooldownTicks ? interval(base.spawnCooldownTicks) : 'None'])
  }
  return rows
}

function troopCard(tool: UnitSlot, context: HandbookContext, extraDamage: ContextualDamageRows | undefined, live?: InspectedTroop): Card {
  const { army, snapshot } = context
  const { race, slot } = armyUnit(army.playerRace, tool)
  const base = unitFor(race, slot)
  const stats = snapshot.unitSpecs?.player[tool] ?? trainUnit(base, army.upgrades)
  const entry: UnitEntry = { id: slot, race, side: 'player', stats }
  const rows = unitRows(entry)
  if (live) {
    rows.unshift(['Current HP', number(live.hp)])
    if (stats.movement.kind === 'flight') rows.push(['Position', live.airborne ? 'Airborne' : 'On the ground'])
  }
  const limit = base.summonLimits?.[(army.unitRanks[tool] ?? 1) - 1]
  rows.push(['Deployed worldwide', limit ? `${snapshot.deployed?.[tool] ?? 0}/${limit}` : 'Unlimited'])
  if (base.spawnCooldownTicks) {
    const remaining = secondsLeft((snapshot.spawnReadyAt?.[tool] ?? 0) - (snapshot.summonTick ?? snapshot.tick))
    rows.push(['Cooldown remaining', remaining ? `${remaining} s to ready` : 'Ready'])
  }

  const relevant: Ability[] = ['reserves']
  if (stats.powers.some(power => power.shape !== 'heal')) relevant.push('siegecraft')
  if (stats.powers.some(power => power.shape === 'arrow')) relevant.push('multishot', 'deadeye')
  if (wallAttack(stats)) relevant.push('sappers')
  if (base.line === 'infantry') {
    relevant.push('shieldWall', 'lastBlast')
    if (army.upgrades.shields) rows.push(['Hits blocked', `${blockPercent(army.upgrades.shields)}% trained`])
  }
  if (extraDamage) rows.push(...extraDamage(entry, context))
  for (const id of relevant) {
    if (army.abilities.has(id)) rows.push([abilityLabels[id].name, abilityLabels[id].effect])
  }

  return { name: base.name, category: `${races[race].name} · Your army`, description: unitJob(race, slot), figure: entry, rows }
}

function defenderCard(index: number, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): Card {
  const { level, snapshot } = context
  const guard = snapshot.guards[index]
  const { creature, reserveFor, patrol } = level.guards[guard.template ?? index]
  const stats = snapshot.unitSpecs?.settlement[index] ?? defenderUnit(creature, level.race)
  const { id, race, name } = stats
  const entry: UnitEntry = { id, race, side: 'settlement', stats }
  const assignment = reserveFor === undefined ? patrol ? 'Patrol' : 'Starting post'
    : `Recruited at ${towerSpec(level.race, level.towers[reserveFor]).name}`
  const rows: Row[] = [['Current HP', number(guard.hp)], ['Assignment', assignment], ...unitRows(entry)]
  if (stats.movement.kind === 'flight') rows.push(['Position', guard.airborne ? 'Airborne' : 'On the ground'])
  for (const effect of snapshot.siteEffects ?? []) {
    if (effect.kind === 'ward' && effect.guard === index) rows.push(['Ward', 'Blocks one lethal blow while the source stands.'])
    if (effect.kind === 'charge' && effect.guard === index) rows.push(['Charge', 'Double chevrons mark faster attack recovery.'])
  }
  if (extraDamage) rows.push(...extraDamage(entry, context))
  return { name, category: `${races[race].name} · Settlement defender`, description: unitJob(race, id), figure: entry, rows }
}

function spellCard(spell: Spell, snapshot: GameSnapshot): Card {
  const { name, effect } = spells[spell]
  const start = snapshot.castAt[spell]
  const elapsed = start === undefined ? cooldown : ((snapshot.summonTick ?? snapshot.tick) - start) * stepMs / 1000
  const status = elapsed < duration ? `Active · ${Math.ceil(duration - elapsed)} s left`
    : elapsed < cooldown ? `${Math.ceil(cooldown - elapsed)} s to ready` : 'Ready'
  return {
    name, category: 'Spell', description: effect, icon: emblem(spell),
    rows: [['Duration', seconds(duration)], ['Cooldown from cast', seconds(cooldown)], ['Status', status]],
  }
}

const siteJobs = {
  hut: 'A small stronghold with a slow garrison.',
  manor: 'After the first damaging hit, an orange burst above the roof warns of a one-time reprisal. A Bridge Bell ram can suppress the upcoming volley.',
  abbey: 'Can ward a nearby starting defender against one lethal blow. Matching shield marks show the protected guard and the source. Destroy the source to remove the ward.',
  keep: 'A heavily garrisoned stronghold that fires wide volleys.',
  house: 'Worker housing with a slow garrison.',
  mill: {
    humans: 'The first arrow that could damage or ignite the Windmill triggers a gust that deflects it. Pale wind streaks mark the brief window when arrows bounce off.',
    demons: 'The first damaging hit scatters a temporary patch of cinders toward the attack. The dark, glowing patch slows your troops on the ground, including landed fliers.',
  },
  watchtower: 'The longest-range garrison. Take it down early to clear a safer approach.',
  bombard: 'Lobs shells over walls at ground troops between the white and red range rings. The blast damages your troops on the ground, including landed fliers. Draw inside the white ring to get under the cannon’s aim.',
  barracks: 'The helmet marks a standing attack boost for nearby defenders. Destroy this site to remove the boost and cut off its infantry recruits.',
  hospital: 'A green cross marks healing. Defenders share one health bar’s worth of recovery per life across this site and medics.',
  workshop: 'A hammer marks repairs. Each nearby structure has a limited repair allowance shared by all workshops.',
  arsenal: 'Grants one charge per battle when a nearby defender winds up. Double chevrons mark faster recovery for a short time while the guard stays in range and this site stands.',
  stables: 'A production site for fast troops.',
  aviary: 'A production site for flying troops.',
  menagerie: 'A production site for legendary defenders.',
}

const siteEffectLabels: Record<SiteEffect['kind'], string> = {
  gust: 'Gust deflecting arrows',
  cinders: 'Cinders slowing troops on the ground',
  volley: 'Reprisal warning',
  ward: 'Lethal-hit ward ready',
  charge: 'Defender charged',
  spentCharge: 'Charge inactive',
}

function siteCard(index: number, { level, snapshot, army }: HandbookContext): Card {
  const towerIndex = index - level.buildings.length
  const tower = level.towers[towerIndex]
  const site = tower ?? level.buildings[index]
  const spec = siteSpec(level, index)
  const race = races[level.race]
  const material = materialFor(siteMaterial(level, index))
  const tacticJobs: Record<SiteTactic, string> = {
    ward: siteJobs.abbey, volley: siteJobs.manor, charge: siteJobs.arsenal,
    gust: siteJobs.mill.humans, cinders: siteJobs.mill.demons,
  }
  const support = 'support' in spec ? spec.support : undefined
  const battery = 'bombard' in spec ? spec.bombard : undefined
  const garrison = site.buildingId !== undefined && !('garrison' in site) ? spec.garrison : site.garrison
  const description = 'civilian' in spec && spec.civilian ? 'Unarmed civilian building. Destroy it to claim this settlement.'
    : !garrison && (spec.art === 'house' || spec.art === 'hut') ? 'Unarmed worker housing.'
    : spec.tactic ? tacticJobs[spec.tactic]
    : battery ? siteJobs.bombard : support?.kind === 'attack' ? siteJobs.barracks
      : support?.kind === 'heal' ? siteJobs.hospital : support?.kind === 'repair' ? siteJobs.workshop
        : support?.kind === 'recovery' ? 'Nearby defenders recover faster between attacks.'
          : 'countsAs' in spec && spec.countsAs ? siteJobs[spec.countsAs]
            : 'durability' in spec && spec.art === 'keep' ? siteJobs.keep : siteJobs.hut
  const rows: Row[] = [
    ['HP', `${number(snapshot.hp[index])} / ${number(site.maxHp)}`],
    ['Material', materialNames[material.art]],
    buildingEffectivenessRow(material, army.playerRace),
  ]
  if (level.fort?.keep === index) rows.push(['Fortifications', 'The remaining walls collapse when this stronghold falls.'])
  const effect = snapshot.siteEffects?.find(effect => effect.site === index)
  if (effect) rows.push(['Field effect', siteEffectLabels[effect.kind]])
  if (garrison) {
    rows.push(['Garrison', `${garrison.shots} per volley · ${distance(garrison.range)} range · every ${interval(garrison.reloadTicks)}`],
      ['Garrison targets', 'Ground and airborne'], ...garrisonDamageRows())
  }
  if (battery) {
    rows.push(['Shell range', `${number(battery.minRange)}–${distance(battery.range)}`], ['Blast radius', distance(battery.blastRadius)],
      ['Shell damage', number(battery.damage)], ['Reload', interval(battery.reloadTicks)])
  }

  if (tower) {
    const training = reserveTrainingTicks(towerSpec(level.race, tower), level.reserveTicks?.[towerIndex])
    const reserve = level.guards.findIndex(home => home.reserveFor === towerIndex)
    if (training && reserve >= 0) {
      const defender = defenderUnit(level.guards[reserve].creature, level.race)
      const ticks = snapshot.training[reserve]
      const status = ticks === 0 ? 'Idle' : ticks === -2 ? 'At capacity'
        : ticks === -1 ? 'Waiting for a clear exit' : `Training · ${secondsLeft(ticks)} s left`
      rows.push(['Recruit', defender.name], ['Training time', interval(training)], ['Production', status],
        ['Deployed', number(deployed(snapshot, reserve))],
        ['Reinforcements', 'Training continues during wartime. Deployed defenders fight on if this site falls.'])
    }
    if (support) rows.push(['Support range', distance(support.range)])
  }

  return { name: spec.name, category: `${race.name} · Building`, description, rows }
}

function defenseInfo(index: number, { level, snapshot }: HandbookContext) {
  const { fort, cityWall, race } = level
  const keepCount = fort ? fort.walls.length + 1 : 0
  if (fort && index < keepCount) {
    const gate = index === fort.walls.length
    const state = snapshot.keepGate!
    const spec = fortSpec(race, fort, 'rampart')
    return {
      name: gate ? 'Keep gate' : 'Rampart', gate, armoredDoor: gate && cityWall?.bastion, open: state.open, breached: state.breached,
      hp: gate ? state.hp : snapshot.wallHp[index], max: gate ? state.maxHp : fort.maxHp,
      material: fortMaterial(race, fort, gate ? 'gate' : 'rampart'),
      garrison: !gate && (fort.buildingIds && !('garrison' in fort) ? spec.garrison : fort.garrison),
    }
  }
  if (!cityWall || !snapshot.cityWall) throw new RangeError(`Missing city defense ${index}`)
  const slot = index - keepCount
  const { gate, post, archer, straight, maxHp, material, zones } = citySections(cityWall)[slot]
  const { hp, open, breached, access } = snapshot.cityWall
  return {
    name: zones & outwork ? gate ? 'Outpost gate' : post ? 'Outpost archers' : 'Outpost wall'
      : archer || (cityWall.bastion && post && straight) ? 'Wall archers'
      : !(zones & outside) ? gate ? 'Ward gate' : 'Ward wall' : gate === 'main' ? 'Main gate' : gate ? 'Side gate' : post ? 'Wall tower' : 'City wall',
    gate: !!gate, open: open[slot], breached: access === undefined ? breached : (access & zones) === zones, hp: hp[slot], max: maxHp,
    material, garrison: post && cityWall.garrison,
  }
}

function defenseCard(index: number, context: HandbookContext): Card {
  const { name, gate, armoredDoor, open, breached, hp, max, material, garrison } = defenseInfo(index, context)
  const rows: Row[] = [
    ['HP', number(hp) + ' / ' + number(max)],
    [gate ? 'Gateposts' : 'Material', materialNames[materialFor(material).art]],
    ['Enclosure', breached ? 'Breached' : 'Protected from drawing'],
  ]
  if (gate) rows.push([armoredDoor ? 'Armored doors' : 'Wooden doors', !hp ? 'Destroyed' : open ? 'Open' : 'Closed'])
  if (hp && garrison) rows.push(['Garrison', `${garrison.shots} per volley · ${distance(garrison.range)} range · every ${interval(garrison.reloadTicks)}`],
    ...garrisonDamageRows())
  const description = !hp ? 'This section has fallen. Troops can pass through the gap.'
    : armoredDoor ? 'The armored doors close during an attack. Use siege troops to breach them.'
    : gate ? 'The doors close during an attack once the passage is clear. Break them to force a way in.'
      : 'Ground troops and arrows need a gap to get through. Breach a section from accessible ground to draw in the adjoining district.'
  return { name, category: races[context.level.race].name + ' · Defense', description, rows }
}

function cardFor(subject: HandbookSubject, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): Card {
  if (subject.kind === 'spell') return spellCard(subject.spell, context.snapshot)
  if (subject.kind === 'defense') return defenseCard(subject.index, context)
  if (subject.kind === 'site') return siteCard(subject.index, context)
  if (subject.kind === 'defender') {
    const guard = context.snapshot.guards[subject.index]
    return guard?.hp && (subject.spawnedAt === undefined || guard.spawnedAt === subject.spawnedAt)
      ? defenderCard(subject.index, context, extraDamage)
      : { name: 'Defender unavailable', category: 'Settlement defender', description: 'This defender left the battlefield before it paused.', rows: [] }
  }
  if (subject.kind === 'troop') {
    const live = context.snapshot.inspectedTroop
    return live ? troopCard(live.tool, context, extraDamage, live) : {
      name: 'Troop unavailable', category: 'Your army',
      description: 'This troop left the battlefield before it paused.', rows: [],
    }
  }
  return typeof subject.tool === 'number' ? troopCard(subject.tool, context, extraDamage) : recallCard(subject.tool)
}

export function recallCard(tool: keyof typeof recallSkills): Card {
  const { name, effect, icon } = recallSkills[tool]
  return {
    name, icon, category: 'Active skill · Learned', description: effect,
    rows: [['Cooldown', 'None'], ['Casualties', 'Recalled troops do not count as losses.'],
      ['Summons', 'Recalling a deployed troop keeps its summon cooldown.']],
  }
}

export function renderHandbook(container: HTMLElement, subject: HandbookSubject, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): void {
  renderCard(container, cardFor(subject, context, extraDamage))
}

export function unitFigure(race: Race, id: UnitSlot): HTMLElement {
  const figure = document.createElement('span')
  figure.className = 'unit-figure'
  figure.style.backgroundImage = `url("${{ humans, demons }[race]}")`
  figure.style.backgroundPositionX = -112 * figureColumn[unitFor(race, id).art] + 'px'
  return figure
}

export function renderCard(container: HTMLElement, card: Card): void {
  const category = document.createElement('small')
  category.textContent = card.category
  const title = document.createElement('h3')
  title.textContent = card.name
  if (card.icon) title.insertAdjacentHTML('afterbegin', card.icon)
  if (card.figure) title.prepend(unitFigure(card.figure.race, card.figure.id))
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
