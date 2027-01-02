import * as text from './locale/en/handbook.ts'
import { buildingName, raceName, spellText, unitName } from './locale/en/content.ts'
import { citySections, outside, outworkMask } from './city-wall.ts'
import { deployed } from './battle-counts.ts'
import { unitJob } from './content/unit-jobs.ts'
import { reserveTrainingTicks, type Garrison } from './content/buildings.ts'
import { materialFor } from './content/materials.ts'
import type { BattleUnit } from './content/creatures.ts'
import { bodyClass } from './content/matchups.ts'
import type { Race } from './content/races.ts'
import { armyUnit, canAttack, unitFor, wallAttack, type UnitSlot } from './content/units.ts'
import { emblem } from './emblems.ts'
import type { HandbookArt } from './handbook-art.ts'
import { buildingEffectivenessRow, garrisonDamageRows, type Row } from './handbook-damage.ts'
import type { KingdomCast } from './input/hotbar-layout.ts'
import { activation, kingdomActivation, sectorNames } from './locale/en/upgrades.ts'
import type { FieldSubject } from './input/inspect-field.ts'
import { summonLimit, trainUnit, type Spell, type armyFor } from './progression.ts'
import { abilityLabels, learnedTraining, trainingLabel } from './progression-labels.ts'
import { spellStats, spellCatalog } from './content/spells.ts'
import { spellStatus } from './input/spells.ts'
import { wizardActions, type WizardAction } from './wizard-actions.ts'
import { secondsLeft } from './roster.ts'
import { figureColumn } from './rendering/portrait-size.ts'
import humans from './generated/humans-figures.webp.ts'
import demons from './generated/demons-figures.webp.ts'
import { reachesAir } from './simulation/powers.ts'
import { fortMaterial, fortSpec, siteMaterial, siteSpec, stepMs, producerAt, type GameSnapshot, type InspectedTroop, type Level } from './world.ts'
import './handbook.css'

export { contextualDamageRows } from './handbook-damage.ts'

export type HandbookSubject = FieldSubject | { kind: 'tool', tool: UnitSlot | WizardAction } | { kind: 'spell', spell: Spell }
  | { kind: 'kingdom', ability: KingdomCast }
type HandbookContext = Readonly<{
  level: Level
  army: ReturnType<typeof armyFor>
  snapshot: GameSnapshot
}>
export type Card = Readonly<{
  name: string
  category: string
  description: string
  icon?: string
  figure?: UnitEntry
  illustration?: HandbookArt
  rows: readonly Row[]
}>
type UnitStats = Pick<BattleUnit, 'body' | 'movement' | 'powers'>
type UnitEntry = Readonly<{ id: UnitSlot, race: Level['race'], side: 'player' | 'settlement', stats: UnitStats, onHomeland?: boolean }>
export type ContextualDamageRows = (entry: UnitEntry, context: Pick<HandbookContext, 'army'>) => readonly Row[]

const { number, distance, seconds } = text
const interval = (ticks: number) => seconds(ticks * stepMs / 1000)
const speed = (perTick: number) => text.speed(perTick * 1000 / stepMs)

export function unitRows(entry: UnitEntry): Row[] {
  const { id, race, side, stats } = entry
  const base = unitFor(race, id)
  const compare = (start: string, actual: string) => start === actual ? actual
    : text.comparison(start, actual, side)
  const rows: Row[] = [
    [text.maxHP, compare(number(base.body.maxHp), number(stats.body.maxHp))],
    [text.nativeTerrain, text.terrainName(race, entry.onHomeland)],
    [text.terrainBonus, canAttack(stats.powers) ? text.terrainCombat : text.terrainProtection],
    [text.bodyClass, bodyClass(stats.body) === 'armored' ? text.armored : text.light],
    [text.movement, text.movementSpeed(stats.movement.kind, compare(speed(base.body.speed), speed(stats.body.speed)))],
  ]
  for (const [index, power] of stats.powers.entries()) {
    const original = base.powers[index] ?? power
    if (stats.powers.length > 1) rows.push([text.power(index + 1), power.shape === 'heal' ? text.heal
      : power.shape === 'arrow' ? text.shot : power.shape === 'forwardCircle' ? text.sweep : text.strike])
    rows.push(
      [power.shape === 'heal' ? text.healingRange : text.attackRange, compare(distance(original.trigger), distance(power.trigger))],
      [power.shape === 'heal' ? text.healInterval : text.attackInterval, compare(interval(original.ticks), interval(power.ticks))],
    )
    if (power.shape === 'heal') {
      rows.push([text.damage, text.none], [text.healingPerCast, text.health(power.amount)])
    } else {
      rows.push([text.targets, reachesAir(power, stats.movement) ? text.groundAndAirborne : text.groundOnly])
      rows.push([base.art === 'legendary' && race === 'demons' ? text.nominalDamagePerAttack : text.nominalDamagePerHit, compare(number(original.shape === 'heal' ? 0 : original.damage), number(power.damage))])
      if (side === 'player' && stats.movement.kind !== 'flight' && power.shape === 'single' && power.wallDamage > 0) {
        rows.push([text.nominalWallDamage, compare(number(original.shape === 'single' ? original.wallDamage : 0), number(power.wallDamage))])
      }
      if (power.shape === 'arrow') rows.push([text.minimumRange, distance(power.minRange)])
      if (power.shape === 'forwardCircle' && base.art !== 'legendary') {
        rows.push([text.sweepRadius, compare(distance(original.shape === 'forwardCircle' ? original.areaRadius : 0), distance(power.areaRadius))])
      }
    }
  }
  if (side === 'player') {
    if (base.deathCooldownTicks) rows.push([text.slotRecovery, interval(base.deathCooldownTicks)])
    else rows.push([text.summonCooldown, base.spawnCooldownTicks ? interval(base.spawnCooldownTicks) : text.none])
  }
  return rows
}

function troopCard(tool: UnitSlot, context: HandbookContext, extraDamage: ContextualDamageRows | undefined, live?: InspectedTroop): Card {
  const { army, snapshot } = context
  const { race, slot } = armyUnit(tool)
  const base = unitFor(race, slot)
  const stats = snapshot.unitSpecs?.player[tool] ?? trainUnit(base, army.upgrades, army.bonuses)
  const entry: UnitEntry = { id: slot, race, side: 'player', stats, onHomeland: live?.onHomeland }
  const rows = unitRows(entry)
  if (live) {
    rows.unshift([text.currentHP, number(live.hp)])
    if (stats.movement.kind === 'flight') rows.push([text.position, live.airborne ? text.airborne : text.onTheGround])
  }
  const limit = summonLimit(base, army.unitRanks[tool] ?? 1, army.bonuses)
  rows.push([text.deployedWorldwide, limit ? text.deployment(snapshot.deployed?.[tool] ?? 0, limit) : text.unlimited])
  const recovery = snapshot.deathCooldowns?.[tool]
  if (recovery) {
    const remaining = secondsLeft(recovery.next - (snapshot.summonTick ?? snapshot.tick))
    rows.push([text.recoveringSlots, number(recovery.count)], [text.nextSlot, seconds(remaining)])
  }
  if (base.spawnCooldownTicks) {
    const remaining = secondsLeft((snapshot.spawnReadyAt?.[tool] ?? 0) - (snapshot.summonTick ?? snapshot.tick))
    rows.push([text.cooldownRemaining, remaining ? text.readyIn(remaining) : text.ready])
  }

  if (extraDamage) rows.push(...extraDamage(entry, context))
  for (const id of learnedTraining(army.upgrades)) {
    const training = trainingLabel(id, army.bonuses)
    if (training.key.startsWith(`${race}.${base.art}.`) && !training.key.endsWith('.limit')) {
      rows.push([training.name, training.trait ? training.effect : training.value(training.step)])
    }
  }
  if (wallAttack(stats) && army.abilities.has('sappers')) rows.push([abilityLabels.sappers.name, abilityLabels.sappers.effect])
  const brush = (['wideBrushIII', 'wideBrushII', 'wideBrush'] as const).find(id => army.abilities.has(id))
  if (brush) rows.push([abilityLabels[brush].name, abilityLabels[brush].effect])

  return { name: unitName(base), category: text.category(raceName(race), text.yourArmy), description: unitJob(race, slot), figure: entry, rows }
}

function defenderCard(index: number, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): Card {
  const { army, level, snapshot } = context
  const guard = snapshot.guards[index]
  const { creature, reserveFor, patrol } = level.guards[guard.template ?? index]
  const stats = snapshot.unitSpecs?.settlement[index] ?? (level.town ? trainUnit(creature, army.upgrades, army.bonuses) : creature)
  const { id, race } = stats
  const entry: UnitEntry = { id, race, side: 'settlement', stats, onHomeland: guard.onHomeland }
  const assignment = reserveFor === undefined ? patrol ? text.patrol : text.startingPost
    : text.recruitedAt(buildingName(producerAt(level, reserveFor)))
  const rows: Row[] = [[text.currentHP, number(guard.hp)], [text.assignment, assignment], ...unitRows(entry)]
  if (stats.movement.kind === 'flight') rows.push([text.position, guard.airborne ? text.airborne : text.onTheGround])
  if (extraDamage) rows.push(...extraDamage(entry, context))
  const category = text.category(raceName(race), level.town ? text.yourGarrison : text.settlementDefender)
  return { name: unitName(unitFor(race, id)), category, description: unitJob(race, id), figure: entry, rows }
}

export function spellRows(spell: Spell, army: HandbookContext['army']): Row[] {
  const stats = spellStats(spell, army.upgrades)
  const { duration, cooldown, radius } = stats
  const rows: Row[] = [[text.tier, text.tiers[spellCatalog[spell].tier]], [text.cooldown, seconds(cooldown)]]
  if (duration) rows.push([text.duration, seconds(duration)])
  if (radius) rows.push([text.radius, distance(radius)])
  if (stats.distance) rows.push([spell === 'iceWall' ? text.length : text.travel, distance(stats.distance)])
  if (stats.count) rows.push([spell === 'armageddon' ? text.meteors : text.troopLimit, number(stats.count)])
  if (spell === 'fireball' || spell === 'giantsFist' || spell === 'earthquake') rows.push([text.damage, number(stats.damage)])
  if (spell === 'healing') rows.push([text.healing, text.health(stats.healing)])
  if (spell === 'shockWave') rows.push([text.knockback, distance(stats.knockback)])
  if (spell === 'protectiveDome' || spell === 'iceWall') rows.push([text.strength, number(stats.strength)])
  for (const id of learnedTraining(army.upgrades)) {
    const training = trainingLabel(id, army.bonuses)
    if (training.trait && training.key.startsWith(spell + '.')) rows.push([training.name, training.effect])
  }
  if (spellCatalog[spell].tier === 'legendary') {
    rows.push([text.targeting, text.aimOnMap],
      [text.friendlyFire, text.friendlyFireWarning])
  }
  return rows
}

function spellCard(spell: Spell, { army, snapshot }: HandbookContext): Card {
  const { name, effect } = spellText(spell)
  const status = spellStatus(spell, snapshot, army)
  const rows = spellRows(spell, army)
  rows.push([text.status, status.active ? text.activeFor(status.seconds)
    : status.seconds ? text.readyIn(status.seconds) : text.ready])
  if (status.capacity) rows.push([text.charges, status.capacity])
  return { name, category: text.spell, description: effect, icon: emblem(spell), rows }
}

export function siteDescription(spec: ReturnType<typeof siteSpec>, garrison: Garrison | undefined): string {
  const support = 'support' in spec ? spec.support : undefined
  const job = 'bombard' in spec && spec.bombard ? text.battery
    : support?.kind === 'heal' ? text.healingSite
    : support?.kind === 'repair' ? text.repair
    : spec.recruit ? text.reserve
    : garrison && !spec.tactic ? text.volley
    : spec.tactic ? '' : text.civilian
  return [job, spec.tactic && text.tacticJobs[spec.tactic]].filter(Boolean).join(' ')
}

function siteCard(index: number, { level, snapshot }: HandbookContext): Card {
  const towerIndex = index - level.buildings.length
  const tower = level.towers[towerIndex]
  const site = tower ?? level.buildings[index]
  const spec = siteSpec(level, index)
  const material = materialFor(siteMaterial(level, index))
  const support = 'support' in spec ? spec.support : undefined
  const battery = 'bombard' in spec ? spec.bombard : undefined
  const garrison = site.buildingId !== undefined && !('garrison' in site) ? spec.garrison : site.garrison
  const description = siteDescription(spec, garrison)
  const rows: Row[] = [
    [text.hp, text.durability(snapshot.hp[index], site.maxHp)],
    [text.material, text.materialNames[material.art]],
    buildingEffectivenessRow(material),
  ]
  if (level.fort?.keep === index) rows.push([text.fortifications, text.collapse])
  const effect = snapshot.siteEffects?.find(effect => effect.site === index)
  if (effect) rows.push([text.fieldEffect, text.siteEffectLabels[effect.kind]])
  if (garrison && spec.tactic !== 'beam') {
    rows.push([text.garrison, text.volleyStats(garrison.shots, garrison.range, interval(garrison.reloadTicks))],
      [text.garrisonTargets, text.groundAndAirborne], ...garrisonDamageRows())
  }
  if (battery) {
    rows.push([text.shellRange, distance(battery.range)], [text.blastRadius, distance(battery.blastRadius)],
      [text.shellDamage, number(battery.damage)], [text.reload, interval(battery.reloadTicks)])
  }

  if (spec.recruit) {
    const producer = tower ? towerIndex : level.towers.length + index
    const training = reserveTrainingTicks(spec, level.reserveTicks?.[producer])
    const reserve = level.guards.findIndex(home => home.reserveFor === producer)
    if (training && reserve >= 0) {
      const defender = level.guards[reserve].creature
      const ticks = snapshot.training[reserve]
      const status = ticks === 0 ? text.idle : ticks === -1 ? text.waitingForAClearExit : text.trainingLeft(secondsLeft(ticks))
      rows.push([text.recruit, unitName(unitFor(defender.race, defender.id))], [text.trainingTime, interval(training)], [text.production, status],
        [text.deployed, number(deployed(snapshot, reserve))],
        [text.reinforcements, text.trainingContinues])
    }
  }
  if (support) rows.push([text.supportRange, distance(support.range)])

  const condition = { hp: snapshot.hp[index], maxHp: site.maxHp }
  const illustration = { race: level.race, recipe: spec.art, material: material.art, condition }
  return { name: buildingName(spec), category: text.category(raceName(level.race), text.building), description, illustration, rows }
}

function defenseInfo(index: number, { level, snapshot }: HandbookContext) {
  const { fort, cityWall, race } = level
  const keepCount = fort ? fort.walls.length + 1 : 0
  if (fort && index < keepCount) {
    const gate = index === fort.walls.length
    const state = snapshot.keepGate!
    const spec = fortSpec(race, fort, 'rampart')
    return {
      name: gate ? text.keepGate : text.rampart, gate, stoneDoor: gate && cityWall?.bastion, open: state.open, breached: state.breached,
      hp: gate ? state.hp : snapshot.wallHp[index], max: gate ? state.maxHp : fort.maxHp,
      material: fortMaterial(race, fort, gate ? 'gate' : 'rampart'),
      garrison: !gate && (fort.buildingIds && !('garrison' in fort) ? spec.garrison : fort.garrison),
    }
  }
  if (!cityWall || !snapshot.cityWall) throw new RangeError(`Missing city defense ${index}`)
  const slot = index - keepCount
  const { gate, post, maxHp, material, zones } = citySections(cityWall)[slot]
  const { hp, open, breached, access } = snapshot.cityWall
  return {
    name: zones & outworkMask ? gate ? text.outpostGate : post ? text.outpostArchers : text.outpostWall
      : post && !gate ? text.wallArchers
      : !(zones & outside) ? gate ? text.wardGate : text.wardWall : gate === 'main' ? text.mainGate : gate ? text.sideGate : text.cityWall,
    gate: !!gate, open: open[slot], breached: access === undefined ? breached : (access & zones) === zones, hp: hp[slot], max: maxHp,
    material, garrison: post && cityWall.garrison,
  }
}

function defenseCard(index: number, context: HandbookContext): Card {
  const { name, gate, stoneDoor, open, breached, hp, max, material, garrison } = defenseInfo(index, context)
  const rows: Row[] = [
    [text.hp, text.durability(hp, max)],
    [gate ? text.gateposts : text.material, text.materialNames[materialFor(material).art]],
    [text.enclosure, breached ? text.breached : text.protectedFromDrawing],
  ]
  if (gate) rows.push([stoneDoor ? text.stoneDoors : text.woodenDoors, !hp ? text.destroyed : open ? text.open : text.closed])
  if (hp && garrison) rows.push([text.garrison, text.volleyStats(garrison.shots, garrison.range, interval(garrison.reloadTicks))],
    ...garrisonDamageRows())
  const description = !hp ? text.fallen
    : stoneDoor ? text.stoneDefense
    : gate ? text.gateDefense
      : text.wallDefense
  const illustration = { level: context.level, state: context.snapshot, index }
  return { name, category: text.category(raceName(context.level.race), text.defense), description, illustration, rows }
}

function cardFor(subject: HandbookSubject, context: HandbookContext, extraDamage: ContextualDamageRows | undefined): Card {
  if (subject.kind === 'kingdom') {
    const { name, effect } = abilityLabels[subject.ability]
    return { name, icon: emblem(subject.ability), category: sectorNames.kingdom, description: effect, rows: [[activation, kingdomActivation]] }
  }
  if (subject.kind === 'spell') return spellCard(subject.spell, context)
  if (subject.kind === 'defense') return defenseCard(subject.index, context)
  if (subject.kind === 'site') return siteCard(subject.index, context)
  if (subject.kind === 'defender') {
    const guard = context.snapshot.guards[subject.index]
    return guard?.hp && (subject.spawnedAt === undefined || guard.spawnedAt === subject.spawnedAt)
      ? defenderCard(subject.index, context, extraDamage)
      : { name: text.defenderUnavailable, category: text.settlementDefender, description: text.defenderLeft, rows: [] }
  }
  if (subject.kind === 'troop') {
    const live = context.snapshot.inspectedTroop
    return live ? troopCard(live.tool, context, extraDamage, live) : {
      name: text.troopUnavailable, category: text.yourArmy,
      description: text.troopLeft, rows: [],
    }
  }
  return typeof subject.tool === 'number' ? troopCard(subject.tool, context, extraDamage) : wizardActionCard(subject.tool)
}

export function wizardActionCard(tool: WizardAction): Card {
  const { name, effect } = wizardActions[tool]
  const rows: Row[] = [[text.cooldown, text.none]]
  if (tool !== 'moveWizard') rows.push([text.casualties, text.recallCasualties], [text.summons, text.recallCooldown])
  return { name, icon: emblem(tool), category: text.learnedSkill, description: effect, rows }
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
  const { illustration } = card
  if (illustration) {
    const figure = document.createElement('span')
    figure.className = 'handbook-illustration'
    figure.ariaHidden = 'true'
    title.prepend(figure)
    void import('./handbook-art.ts').then(({ illustrate }) => illustrate(figure, illustration))
      .catch(reason => console.warn('Cannot load the handbook illustration.', { reason }))
  }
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
  container.classList.add('handbook-card')
  container.replaceChildren(category, title, description, details)
}
