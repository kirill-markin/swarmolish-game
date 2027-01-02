import * as text from './locale/en/handbook.ts'
import { buildingName, raceName, spellText, unitName } from './locale/en/content.ts'
import { citySections, outside, outworkMask } from './city-wall.ts'
import { deployed } from './battle-counts.ts'
import { armor } from './content/armor.ts'
import { unitJob } from './content/unit-jobs.ts'
import { reserveTrainingTicks, type Garrison, type SiteTactic } from './content/buildings.ts'
import { materialFor, materialId, type MaterialRecipe } from './content/materials.ts'
import type { bombard } from './content/bombard.ts'
import { armyUnit, unitFor, wallAttack, type UnitSlot } from './content/units.ts'
import { emblem } from './emblems.ts'
import { armorRow, buildingEffectiveness, garrisonDamageRows, troopTargets, type Row } from './handbook-damage.ts'
import type { KingdomCast } from './input/hotbar-layout.ts'
import { activation, kingdomActivation, sectorNames } from './locale/en/upgrades.ts'
import type { FieldSubject } from './input/inspect-field.ts'
import { summonLimit, trainUnit, type Spell, type armyFor } from './progression.ts'
import { abilityLabels, learnedTraining, trainingLabel } from './progression-labels.ts'
import type { Card } from './handbook-card.ts'
import { worldCard, type WorldSubject } from './handbook-world.ts'
import { renderFieldCard, type FieldCard } from './handbook-links.ts'
import { interval, unitFacts, type UnitEntry } from './handbook-units.ts'
import { spellFacts } from './handbook-spells.ts'
import * as facts from './locale/en/handbook-facts.ts'
import { spellStatus } from './input/spells.ts'
import { wizardActions, type WizardAction } from './wizard-actions.ts'
import { secondsLeft } from './roster.ts'
import type { createBattlefield } from './world-battles.ts'
import { fortMaterial, fortSpec, siteMaterial, siteSpec, producerAt, type GameSnapshot, type InspectedTroop, type Level } from './world.ts'

export type HandbookSubject = FieldSubject | WorldSubject | { kind: 'tool', tool: UnitSlot | WizardAction } | { kind: 'spell', spell: Spell }
  | { kind: 'kingdom', ability: KingdomCast }
type HandbookContext = Readonly<{
  level: Level
  army: ReturnType<typeof armyFor>
  snapshot: GameSnapshot
}>
const { number, distance, seconds } = text

function troopCard(tool: UnitSlot, context: HandbookContext, live?: InspectedTroop): Card {
  const { army, snapshot } = context
  const { race, slot } = armyUnit(tool)
  const base = unitFor(race, slot)
  const stats = snapshot.unitSpecs?.player[tool] ?? trainUnit(base, army.upgrades, army.bonuses)
  const entry: UnitEntry = { id: slot, race, side: 'player', stats, ...live }
  const sheet = unitFacts(entry, army.upgrades)
  const rows: Row[] = []
  const limit = summonLimit(base, army.unitRanks[tool] ?? 1, army.bonuses)
  rows.push(['troops', text.deployedWorldwide, limit ? text.deployment(snapshot.deployed?.[tool] ?? 0, limit) : text.unlimited])
  const recovery = snapshot.deathCooldowns?.[tool]
  if (recovery) {
    const remaining = secondsLeft(recovery.next - (snapshot.summonTick ?? snapshot.tick))
    rows.push(['troops', text.recoveringSlots, number(recovery.count)], ['time', text.nextSlot, seconds(remaining)])
  }
  if (base.spawnCooldownTicks) {
    const remaining = secondsLeft((snapshot.spawnReadyAt?.[tool] ?? 0) - (snapshot.summonTick ?? snapshot.tick))
    rows.push(['time', text.cooldownRemaining, remaining ? text.readyIn(remaining) : text.ready])
  }

  const trainingRows: Row[] = []
  for (const id of learnedTraining(army.upgrades)) {
    const training = trainingLabel(id, army.bonuses)
    if (training.key.startsWith(`${race}.${base.art}.`) && !training.key.endsWith('.limit')) {
      trainingRows.push(['training', training.name, training.trait ? training.effect : training.value(training.step)])
    }
  }
  if (wallAttack(stats) && army.abilities.has('sappers')) trainingRows.push(['wall', abilityLabels.sappers.name, abilityLabels.sappers.effect])
  const brush = (['wideBrushIII', 'wideBrushII', 'wideBrush'] as const).find(id => army.abilities.has(id))
  if (brush) trainingRows.push(['troops', abilityLabels[brush].name, abilityLabels[brush].effect])

  return { name: unitName(base), category: text.category(raceName(race), text.yourArmy), description: unitJob(race, slot),
    figure: entry, priority: rows, ...sheet, rows: [...sheet.rows, ...trainingRows] }
}

function defenderCard(index: number, context: HandbookContext): Card {
  const { army, level, snapshot } = context
  const guard = snapshot.guards[index]
  const { creature, reserveFor, patrol } = level.guards[guard.template ?? index]
  const stats = snapshot.unitSpecs?.settlement[index] ?? (level.town ? trainUnit(creature, army.upgrades, army.bonuses) : creature)
  const { id, race } = stats
  const entry: UnitEntry = { id, race, side: 'settlement', stats, onHomeland: guard.onHomeland, hp: guard.hp, airborne: !!guard.airborne }
  const assignment = reserveFor === undefined ? patrol ? text.patrol : text.startingPost
    : text.recruitedAt(buildingName(producerAt(level, reserveFor)))
  const sheet = unitFacts(entry, army.upgrades)
  const rows: Row[] = [['building', text.assignment, assignment]]
  const category = text.category(raceName(race), level.town ? text.yourGarrison : text.settlementDefender)
  return { name: unitName(unitFor(race, id)), category, description: unitJob(race, id), figure: entry, ...sheet, rows: [...rows, ...sheet.rows] }
}

function spellCard(spell: Spell, { army, snapshot }: HandbookContext): FieldCard {
  const { name, effect } = spellText(spell)
  const status = spellStatus(spell, snapshot, army)
  const rows: Row[] = []
  rows.push(['magic', text.status, status.active ? text.activeFor(status.seconds)
    : status.seconds ? text.readyIn(status.seconds) : text.ready])
  if (status.capacity) rows.push(['magic', text.charges, status.capacity])
  return { page: `spell:${spell}`, name, category: text.spell, description: effect, icon: emblem(spell), priority: rows, ...spellFacts(spell, army) }
}

export function ignitionRow(recipe: MaterialRecipe): Row {
  const burn = materialFor(materialId[recipe]).ignition
  return ['fire', text.ignition, burn ? facts.canBurn : facts.fireproof, burn ? facts.fireTip : facts.fireproof]
}

export function garrisonRows(garrison: Garrison, tactic: SiteTactic | undefined): Row[] {
  const rows: Row[] = [['range', facts.reach, distance(garrison.range)]]
  if (tactic === 'beam') return [...rows, ...troopTargets(true, true)]
  rows.push(['bow', facts.volley, number(garrison.shots)], ['time', text.reload, interval(garrison.reloadTicks)], ...garrisonDamageRows())
  return rows
}

export function bombardRows(battery: typeof bombard): Row[] {
  return [
    ['siege', text.shellDamage, number(battery.damage)],
    ['range', text.shellRange, distance(battery.range)],
    ['radius', text.blastRadius, distance(battery.blastRadius)],
    ['time', text.reload, interval(battery.reloadTicks)],
    ...troopTargets(true, false),
  ]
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

function siteCard(index: number, { level, snapshot }: HandbookContext): FieldCard {
  const towerIndex = index - level.buildings.length
  const tower = level.towers[towerIndex]
  const site = tower ?? level.buildings[index]
  const spec = siteSpec(level, index)
  const material = materialFor(siteMaterial(level, index))
  const support = 'support' in spec ? spec.support : undefined
  const battery = 'bombard' in spec ? spec.bombard : undefined
  const garrison = site.buildingId !== undefined && !('garrison' in site) ? spec.garrison : site.garrison
  const description = siteDescription(spec, garrison)
  const statsRows: Row[] = [
    ['health', text.hp, text.durability(snapshot.hp[index], site.maxHp)],
    armorRow(spec.armor),
    [material.art, text.material, text.materialNames[material.art]],
    ignitionRow(material.art),
  ]
  const rows: Row[] = []
  if (level.fort?.keep === index) rows.push(['wall', text.fortifications, text.collapse])
  const effect = snapshot.siteEffects?.find(effect => effect.site === index)
  if (effect) rows.push(['magic', text.fieldEffect, text.siteEffectLabels[effect.kind]])
  if (garrison) rows.push(...garrisonRows(garrison, spec.tactic))
  if (battery) rows.push(...bombardRows(battery))

  if (spec.recruit) {
    const producer = tower ? towerIndex : level.towers.length + index
    const training = reserveTrainingTicks(spec, level.reserveTicks?.[producer])
    const reserve = level.guards.findIndex(home => home.reserveFor === producer)
    if (training && reserve >= 0) {
      const defender = level.guards[reserve].creature
      const ticks = snapshot.training[reserve]
      const status = ticks === 0 ? text.idle : ticks === -1 ? text.waitingForAClearExit : text.trainingLeft(secondsLeft(ticks))
      rows.push(['training', text.recruit, unitName(unitFor(defender.race, defender.id))], ['time', text.trainingTime, interval(training)], ['training', text.production, status],
        ['troops', text.deployed, number(deployed(snapshot, reserve))],
        ['troops', text.reinforcements, text.trainingContinues])
    }
  }
  if (support) rows.push(['range', text.supportRange, distance(support.range)])

  const condition = { hp: snapshot.hp[index], maxHp: site.maxHp }
  const illustration = { race: level.race, recipe: spec.art, material: material.art, condition }
  return { page: `building:${spec.contentId}`, name: buildingName(spec), category: text.category(raceName(level.race), text.building), description, illustration,
    statsRows, defenses: buildingEffectiveness({ material, armor: spec.armor }), rows }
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
      protection: gate ? fortSpec(race, fort, 'gate').armor : spec.armor,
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
    material, protection: gate ? armor.gate : armor.wall, garrison: post && cityWall.garrison,
  }
}

function defenseCard(index: number, context: HandbookContext): FieldCard {
  const { name, gate, stoneDoor, open, breached, hp, max, material, protection, garrison } = defenseInfo(index, context)
  const priority: Row[] = [
    ['health', text.hp, text.durability(hp, max)],
    armorRow(protection),
    [materialFor(material).art, gate ? text.gateposts : text.material, text.materialNames[materialFor(material).art]],
    ['wall', text.enclosure, breached ? text.breached : text.protectedFromDrawing],
  ]
  if (gate) priority.splice(1, 0, [stoneDoor ? 'stone' : 'wood', stoneDoor ? text.stoneDoors : text.woodenDoors, !hp ? text.destroyed : open ? text.open : text.closed])
  const rows = hp && garrison ? garrisonRows(garrison, undefined) : []
  const description = !hp ? text.fallen
    : stoneDoor ? text.stoneDefense
    : gate ? text.gateDefense
      : text.wallDefense
  const illustration = { level: context.level, state: context.snapshot, index }
  const wall = materialFor(gate && !stoneDoor ? materialId.wood : material)
  return { page: 'topic:walls', name, category: text.category(raceName(context.level.race), text.defense), description, illustration, priority,
    defenses: hp ? buildingEffectiveness({ wall, armor: protection }) : [], rows }
}

function cardFor(subject: HandbookSubject, context: HandbookContext): FieldCard {
  if (subject.kind === 'wizard' || subject.kind === 'settlement' || subject.kind === 'ground'
    || subject.kind === 'resident' || subject.kind === 'scenery') return worldCard(subject, context.army, context.snapshot)
  if (subject.kind === 'kingdom') {
    const { name, effect } = abilityLabels[subject.ability]
    return { page: `ability:${subject.ability}`, name, icon: emblem(subject.ability), category: sectorNames.kingdom, description: effect, rows: [['magic', activation, kingdomActivation]] }
  }
  if (subject.kind === 'spell') return spellCard(subject.spell, context)
  if (subject.kind === 'defense') return defenseCard(subject.index, context)
  if (subject.kind === 'site') return siteCard(subject.index, context)
  if (subject.kind === 'defender') {
    const guard = context.snapshot.guards[subject.index]
    return guard?.hp && (subject.spawnedAt === undefined || guard.spawnedAt === subject.spawnedAt)
      ? defenderCard(subject.index, context)
      : { name: text.defenderUnavailable, category: text.settlementDefender, description: text.defenderLeft, rows: [] }
  }
  if (subject.kind === 'troop') {
    const live = context.snapshot.inspectedTroop
    return live ? troopCard(live.tool, context, live) : {
      name: text.troopUnavailable, category: text.yourArmy,
      description: text.troopLeft, rows: [],
    }
  }
  return typeof subject.tool === 'number' ? troopCard(subject.tool, context) : wizardActionCard(subject.tool)
}

export function wizardActionCard(tool: WizardAction): Card & { page: `action:${WizardAction}` } {
  const { name, effect } = wizardActions[tool]
  const rows: Row[] = [['time', text.cooldown, text.none]]
  if (tool !== 'moveWizard') rows.push(['shield', text.casualties, text.recallCasualties], ['troops', text.summons, text.recallCooldown])
  return { page: `action:${tool}`, name, icon: emblem(tool), category: text.learnedSkill, description: effect, rows }
}

type Inspection = HandbookContext & {
  field?: ReturnType<typeof createBattlefield>
  siteId: number
  district?: number
}

export function renderHandbook(container: HTMLElement, subject: HandbookSubject, context: Inspection): string {
  const { level, army, snapshot, field, siteId, district } = context
  const local = district === undefined || (!snapshot.neighbors && district === siteId)
    ? snapshot : field?.frame(snapshot, district)
  const arena = district === undefined || district === siteId ? level : field?.districts.get(district)?.level
  if (!local || !arena) return text.missingEntry
  const frame = local === snapshot ? local : { ...local, inspectedTroop: snapshot.inspectedTroop }
  renderFieldCard(container, cardFor(subject, { level: arena, army, snapshot: frame }))
  return ''
}
