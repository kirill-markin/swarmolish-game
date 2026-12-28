import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas } from '@napi-rs/canvas'
import { biomeId } from '../src/content/biomes.ts'
import { legacyUnitContentId } from '../src/content/legacy-units.ts'
import { recruitAt } from '../src/content/buildings.ts'
import { defineUnitCatalogs, unitCatalogs } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { armyFor, createArmyPlan, prepareArmy, upgradeTree } from '../src/progression.ts'
import { portraitOffset, portraitSize, unitAtlas, unitPortraits } from '../src/rendering/unit-sheet.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { stride } from '../src/world.ts'

const { humans: humanCatalog, demons: demonCatalog } = unitCatalogs
const { starter, frontline, ranged } = humanCatalog.opening
const frontlineUnit = humanCatalog.bySlot.get(frontline)

function unusedValues(occupied, first, last, count) {
  const used = new Set(occupied)
  const values = []
  for (let value = first; value <= last && values.length < count; value++) {
    if (!used.has(value)) values.push(value)
  }
  assert.equal(values.length, count, 'Not enough unused values for catalog fixtures')
  return values
}

const [gapSlot, roadwrightSlot, alternateSlot] = unusedValues(
  [...humanCatalog.bySlot.keys(), ...demonCatalog.bySlot.keys()], 0, 0xffff, 3,
)
const [roadwrightId, retiredDemonId, extraDemonId] = unusedValues(
  [...humanCatalog.content.keys(), ...demonCatalog.content.keys()], 1, Number.MAX_SAFE_INTEGER, 3,
)
const retiredIds = catalog => [...catalog.content.values()].filter(entry => entry.status === 'retired').map(entry => entry.id)
const roadwright = {
  ...frontlineUnit,
  slot: roadwrightSlot, contentId: roadwrightId, post: undefined,
  name: 'Roadwright', line: 'engineer', unlockRank: 16, requires: frontline,
  body: { ...frontlineUnit.body, radius: 5.85 },
}
const demonDefinition = { ...demonCatalog, entries: demonCatalog.order, retired: [...retiredIds(demonCatalog), retiredDemonId] }

const withRoadwright = changes => ({
  humans: {
    ...humanCatalog, entries: [{ ...roadwright, ...changes }, ...humanCatalog.order.toReversed()], retired: retiredIds(humanCatalog),
  },
  demons: demonDefinition,
})

const recruit = troop => ({ kind: 'unit', troop })

test('v2 slots retain their published faction IDs after catalog additions, moves or retirements', () => {
  const published = {
    humans: [10863, 15602, 44593, 25633, 22558, 34883, 51580, 61883, 12834, 27681, 63995, 42086, 10685, 54907, 23455],
    demons: [2172, 9467, 18792, 38723, 48734, 6804, 59492, 17978, 32273, 40609, 40796, 49744, 20775, 62685, 10687],
  }
  for (const [race, ids] of Object.entries(published)) {
    const catalog = unitCatalogs[race]
    for (const [slot, id] of ids.entries()) {
      assert.equal(legacyUnitContentId(race, slot), id)
      const entry = catalog.content.get(id)
      assert.ok(entry, `Missing published ${race} unit ID ${id}`)
      if (entry.status === 'active') {
        assert.equal(entry.unit.contentId, id)
        assert.equal(catalog.bySlot.get(entry.unit.slot), entry.unit)
      } else {
        assert.deepEqual(entry, { status: 'retired', id })
      }
    }
    assert.equal(legacyUnitContentId(race, ids.length), undefined)
  }
})

test('the capital points are reserved for the opening pair despite early side branches', () => {
  const pair = [frontline, ranged].map(recruit)
  const side = recruit(roadwright.slot)
  const available = node => [...(node.available ? [node.reward] : []), ...node.children.flatMap(available)]

  for (const requires of [starter, frontline]) {
    const plan = createArmyPlan(defineUnitCatalogs(withRoadwright({ requires })).humans)
    assert.deepEqual(available(upgradeTree(plan, [], 2)), pair.slice(0, 1))
    assert.deepEqual(available(upgradeTree(plan, pair.slice(0, 1), 1)), pair.slice(1))
    const { selected, draft, remaining } = prepareArmy(plan, [], 2, [side, pair[0], side, pair[1]])
    assert.deepEqual(selected, pair)
    assert.equal(remaining, 0)
    assert.deepEqual(prepareArmy(plan, draft, 1, [side]).selected, [side])
    assert.deepEqual(prepareArmy(plan, [side], 2, pair).draft, [side, ...pair])
  }
})

test('an unpaired recruit can be bought, drawn and painted from its faction catalog', () => {
  const { humans, demons } = defineUnitCatalogs(withRoadwright({}))
  const { slot, contentId } = roadwright
  assert.equal(humans.bySlot.has(gapSlot), false)
  assert.equal(demons.bySlot.has(slot), false)
  assert.equal(demons.content.has(contentId), false)
  assert.deepEqual(demons.content.get(retiredDemonId), { status: 'retired', id: retiredDemonId })

  const plan = createArmyPlan(humans)
  const purchases = [frontline, ranged, slot].map(recruit)
  const { draft, selected } = prepareArmy(plan, [], 3, purchases)
  assert.deepEqual(selected, purchases)
  const demonOpening = [demons.opening.frontline, demons.opening.ranged].map(recruit)
  assert.deepEqual(prepareArmy(createArmyPlan(demons), demonOpening, 1, [recruit(slot)]).selected, [])

  const level = { ...generateLevel(42, 1), terrain: undefined, ...armyFor(plan, draft) }
  const battle = createHorde(level, 1, humans)
  battle.select(slot)
  battle.spawn({ x: 120, y: 0 })
  const { count, data, unitSpecs } = battle.snapshot()
  assert.equal(count, 1)
  assert.equal(data[5], slot)
  assert.equal(unitSpecs.player[slot].name, roadwright.name)
  assert.equal(unitSpecs.player[slot].body.radius, roadwright.body.radius)
  assert.equal(unitSpecs.player[slot].art, frontlineUnit.art)

  globalThis.OffscreenCanvas = Canvas
  const portraits = unitPortraits(humans, unitAtlas(humans))
  const context = portraits.getContext('2d')
  const pixels = slot => context.getImageData(portraitOffset(humans, slot), 0, portraitSize, portraitSize).data
  assert.ok(pixels(slot).some(value => value > 0))
  assert.deepEqual(pixels(slot), pixels(frontline))
  assert.throws(() => portraitOffset(demons, slot), /No portrait/)
})

test('catalog validation rejects duplicate IDs, missing art and broken prerequisites', () => {
  assert.throws(() => defineUnitCatalogs(withRoadwright({ contentId: retiredDemonId })), /duplicated unit content ID/)
  assert.throws(() => defineUnitCatalogs(withRoadwright({ art: 'missing' })), /Unknown artwork/)
  assert.throws(() => defineUnitCatalogs(withRoadwright({ requires: gapSlot })), /Broken humans prerequisite/)
  assert.throws(() => defineUnitCatalogs(withRoadwright({ requires: roadwright.slot })), /Broken humans prerequisite/)

  const { humans } = defineUnitCatalogs(withRoadwright({ name: 'Renamed recruit', slot: alternateSlot, unlockRank: 12.5 }))
  const result = humans.content.get(roadwright.contentId)
  assert.equal(result.status, 'active')
  assert.equal(result.unit.name, 'Renamed recruit')
  assert.equal(result.unit.slot, alternateSlot)
  assert.equal(humans.bySlot.get(alternateSlot), result.unit)
})

test('watchtowers deploy the eligible lower rank when the defending faction lacks an elite archer', t => {
  const bow = demonCatalog.bySlot.get(demonCatalog.opening.ranged)
  const veteran = {
    ...(demonCatalog.posts.archerVeteran ?? bow),
    slot: alternateSlot, contentId: extraDemonId, requires: bow.slot, post: 'archerVeteran',
  }
  const elite = demonCatalog.posts.archerElite
  const entries = demonCatalog.order.filter(spec => spec !== elite).map(spec => ({
    ...spec,
    post: spec.post === 'archerVeteran' ? undefined : spec.post,
    requires: elite && spec.requires === elite.slot ? veteran.slot : spec.requires,
  }))
  const retired = elite ? [...demonDefinition.retired, elite.contentId] : demonDefinition.retired
  const { demons } = defineUnitCatalogs({
    ...withRoadwright({}),
    demons: { ...demonDefinition, entries: [...entries, veteran], retired },
  })
  t.after(() => { unitCatalogs.demons = demonCatalog })
  unitCatalogs.demons = demons

  assert.equal(recruitAt('watchtower', 24, 'demons'), veteran.slot)
  assert.equal(recruitAt('watchtower', 16, 'demons'), demons.posts.archer?.slot)
  const level = generateLevel(0, 24, { race: 'demons', biome: biomeId.inferno })
  const atWatchtower = level.guards.filter(guard => level.towers[guard.reserveFor]?.kind === 'watchtower')
  assert.ok(atWatchtower.length > 0)
  assert.ok(atWatchtower.every(guard => guard.creature.id === veteran.slot))
  assert.ok(level.guards.some(guard => guard.reserveFor === undefined && guard.creature.id === veteran.slot))
})

test('only armored starting posts tune a secondary sweep to settlement difficulty', t => {
  const number = 24
  const setting = { race: 'demons', biome: biomeId.inferno }
  const baseline = generateLevel(0, number, setting)
  const archer = demonCatalog.bySlot.get(recruitAt('watchtower', number, 'demons'))
  const armored = demonCatalog.bySlot.get(demonCatalog.guards[2])
  const [arrow] = archer.powers
  const [sweep] = armored.powers
  const entries = demonCatalog.order.map(entry => entry === archer || entry === armored ? { ...entry, powers: [arrow, sweep] } : entry)
  const { demons } = defineUnitCatalogs({
    ...withRoadwright({}),
    demons: { ...demonCatalog, entries, retired: retiredIds(demonCatalog) },
  })
  t.after(() => { unitCatalogs.demons = demonCatalog })
  unitCatalogs.demons = demons

  const level = generateLevel(0, number, setting)
  const watch = level.guards.filter(guard => guard.creature.id === archer.slot)
  assert.ok(watch.some(guard => guard.reserveFor === undefined))
  assert.ok(watch.some(guard => level.towers[guard.reserveFor]?.kind === 'watchtower'))
  for (const { creature } of watch) {
    assert.deepEqual(creature.body, archer.body)
    assert.deepEqual(creature.powers, [arrow, sweep])
  }
  const first = level.guards.find(guard => guard.reserveFor === undefined && guard.creature.id === armored.slot)
  const tuned = baseline.guards.find(guard => guard.reserveFor === undefined && guard.creature.id === armored.slot).creature
  assert.notEqual(tuned.body.maxHp, armored.body.maxHp)
  assert.deepEqual(first.creature.body, tuned.body)
  assert.deepEqual(first.creature.powers, [arrow, tuned.powers[0]])
})

test('the opening bow keeps its attack stagger when its faction moves it to another slot', () => {
  const oldSlot = demonCatalog.opening.ranged
  const movedSlot = alternateSlot
  const bow = demonCatalog.bySlot.get(oldSlot)
  const entries = demonCatalog.order.map(spec => spec.slot === oldSlot ? { ...spec, slot: movedSlot }
    : spec.requires === oldSlot ? { ...spec, requires: movedSlot } : spec)
  entries.push({ ...bow, contentId: extraDemonId, post: undefined, requires: movedSlot })
  const { demons } = defineUnitCatalogs({
    ...withRoadwright({}),
    demons: { ...demonDefinition, opening: { ...demonCatalog.opening, ranged: movedSlot }, entries },
  })
  const level = { ...generateLevel(42, 1), terrain: undefined, playerRace: 'demons', roster: [movedSlot, oldSlot] }
  const battle = createHorde(level, 1, demons)
  battle.spawn({ x: 80, y: -22 })
  battle.spawn({ x: 80, y: 0 })
  battle.select(oldSlot)
  battle.spawn({ x: 80, y: 22 })
  battle.advance()
  const { count, data } = battle.snapshot()
  assert.equal(count, 3)
  assert.deepEqual([data[4], data[stride + 4], data[2 * stride + 4]], [0, 1, 0])
})
