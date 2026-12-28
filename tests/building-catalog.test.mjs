import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas } from '@napi-rs/canvas'
import { openingScenery } from '../scripts/opening-scenery.ts'
import { biomeId } from '../src/content/biomes.ts'
import { buildingDefinitions } from '../src/content/building-definitions.ts'
import { buildingPlacement } from '../src/content/building-placement.ts'
import { buildingCatalogs, buildingFor, defineBuildingCatalogs, supportRange } from '../src/content/buildings.ts'
import { settlementUnit, troop } from '../src/content/creatures.ts'
import { materialId } from '../src/content/materials.ts'
import { defineUnitCatalogs, unitCatalogs } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { battleHint } from '../src/guidance.ts'
import { objectives } from '../src/battle-counts.ts'
import { armyFor, plans } from '../src/progression.ts'
import { siteFrames, siteSails } from '../src/rendering/sheet.ts'
import { atlas, keepFrames, siteMeter } from '../src/rendering/soldier.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { inSupportRange, repairInterval, supportingTower } from '../src/simulation/support.ts'
import { fortMaterial, recruitDoor, siteSpec, towerSpec } from '../src/world.ts'

const inferno = { race: 'demons', biome: biomeId.inferno }
const { workshop, hospital, watchtower, arsenal, house } = buildingCatalogs.demons.legacy.outposts
const imp = unitCatalogs.demons.content.get(18792).unit
const relay = {
  ...workshop, contentId: 10_099, name: 'Soot relay', art: 'barracks',
  recruit: { ticks: 73, ranks: [{ from: 9, unitId: imp.contentId }] },
  support: { kind: 'heal', range: 235, amount: 3 },
}

function useDemonBuildings(t, definitions, outposts) {
  const previous = buildingCatalogs.demons
  buildingCatalogs.demons = defineBuildingCatalogs(
    { ...buildingDefinitions, demons: definitions },
    { ...buildingPlacement, demons: { ...buildingPlacement.demons, outposts } },
  ).demons
  t.after(() => { buildingCatalogs.demons = previous })
}

function replaceDemonBuildings(...specs) {
  return buildingDefinitions.demons.map(building => specs.find(spec => spec.contentId === building.contentId) ?? building)
}

test('two Demon buildings can share a placement role while another role is omitted', t => {
  const { hospital: _, ...choices } = buildingPlacement.demons.outposts
  useDemonBuildings(t, [...buildingDefinitions.demons, relay], { ...choices, workshop: [workshop.contentId, relay.contentId] })
  assert.ok(generateLevel(42, 7, inferno).towers.every(tower => tower.buildingId !== hospital.contentId))
  const humans = generateLevel(42, 7, { race: 'humans', biome: biomeId.grassland })
  assert.ok(humans.towers.some(tower => towerSpec('humans', tower).support?.kind === 'heal'))
  assert.throws(() => buildingFor('humans', relay.contentId), /Unknown humans building ID/)
  assert.ok(generateLevel(42, 9, inferno).towers.some(tower => tower.buildingId === workshop.contentId))

  const level = JSON.parse(JSON.stringify(generateLevel(92835, 9, inferno)))
  const index = level.towers.findIndex(tower => tower.buildingId === relay.contentId)
  assert.ok(index >= 0)
  const tower = level.towers[index]
  const spec = towerSpec('demons', tower)
  assert.equal(spec.name, relay.name)
  assert.deepEqual(siteFrames(spec.art, 'wood'), siteFrames('barracks', 'wood'))
  const post = level.guards.findIndex(home => home.reserveFor === index)
  assert.equal(level.guards[post].creature.contentId, imp.contentId)
  const left = objectives(level, undefined)
  assert.deepEqual([left.hospital, left.workshop], [1, 0])
  assert.equal(battleHint(level, undefined, { ...armyFor(plans.humans, []), roster: [troop.archer] }, left).action, 'Destroy the soot relay')

  const battle = createHorde(level, 1)
  const advance = ticks => {
    for (let t = 0; t < ticks; t++) battle.advance()
    return battle.snapshot()
  }
  assert.equal(battle.snapshot().training[post], relay.recruit.ticks)
  const guard = 1
  const home = level.guards[guard]
  battle.select(troop.archer)
  battle.spawn({ x: home.x, y: home.y + 80 })
  const before = advance(repairInterval - 1)
  const after = advance(1)
  assert.deepEqual(after.heals, [{ hospital: index, guard, tick: repairInterval }])
  const distance = Math.hypot(after.guards[guard].x - tower.x, after.guards[guard].y - tower.y)
  assert.ok(distance > supportRange && distance <= relay.support.range)
  assert.equal(after.guards[guard].hp, Math.min(home.creature.body.maxHp, before.guards[guard].hp + relay.support.amount))

  assert.equal(advance(relay.recruit.ticks - repairInterval - 1).guards[post].hp, 0)
  const arrived = advance(1).guards[post]
  const door = recruitDoor('demons', tower, level.guards[post].creature.body.radius)
  assert.deepEqual([arrived.x, arrived.y, arrived.spawnedAt], [door.x, door.y, relay.recruit.ticks])
})

test('central support falls back when the selected recipe or effect cannot fit', async t => {
  for (const [reason, variant] of [
    ['repair range', { ...relay, support: { ...workshop.support, range: 30 } }],
    ['footprint', { ...relay, radius: 300 }],
  ]) {
    await t.test(reason, t => {
      useDemonBuildings(t, [...buildingDefinitions.demons, variant], {
        ...buildingPlacement.demons.outposts, workshop: [workshop.contentId, relay.contentId],
      })
      const level = generateLevel(92835, 9, inferno)
      const index = level.towers.findIndex(tower => tower.buildingId === workshop.contentId)
      assert.ok(index >= 0)
      assert.ok(level.towers.every(tower => tower.buildingId !== relay.contentId))
      assert.ok(level.guards.some(guard => guard.reserveFor === index))
    })
  }
})

test('an oversized central cannon yields to a recipe that fits beside the workshop', t => {
  const { bombard: cannon } = buildingCatalogs.demons.legacy.outposts
  const wide = { ...cannon, contentId: 10_133, name: 'Wide cannon', radius: 69 }
  useDemonBuildings(t, [...buildingDefinitions.demons, wide], {
    ...buildingPlacement.demons.outposts, bombard: [wide.contentId, cannon.contentId],
  })
  const level = generateLevel(42, 9, inferno)
  assert.ok(level.towers.some(tower => tower.buildingId === workshop.contentId))
  assert.ok(level.towers.some(tower => tower.buildingId === cannon.contentId))
  assert.ok(level.towers.every(tower => tower.buildingId !== wide.contentId))
})

test('central and outskirts healers can reach their own recruit posts', t => {
  const healer = { ...relay, support: { ...relay.support, range: 70 } }
  useDemonBuildings(t, [...buildingDefinitions.demons, healer], {
    ...buildingPlacement.demons.outposts, workshop: [workshop.contentId, relay.contentId], watchtower: [relay.contentId],
  })
  const level = generateLevel(92835, 9, inferno)
  assert.equal(level.towers[1].buildingId, healer.contentId)
  assert.ok(level.towers.slice(2).some(tower => tower.buildingId === healer.contentId))
  for (const [index, site] of level.towers.entries()) {
    if (site.buildingId !== healer.contentId) continue
    const inRange = guard => inSupportRange(site, guard, healer.support.range)
    assert.ok(level.guards.some(guard => guard.reserveFor === index && inRange(guard)))
    assert.ok(level.guards.every(guard => guard.reserveFor !== undefined || !inRange(guard)))
  }
})

test('old layouts retain the archived geometry, art and effects after placement changes', t => {
  const original = generateLevel(42, 10, inferno)
  assert.ok(original.towers.some(tower => tower.buildingId === workshop.contentId))
  assert.ok(original.towers.some(tower => tower.buildingId === hospital.contentId))
  const legacy = ({ buildingId, ...site }, i) => ({ ...site, kind: siteSpec(original, i).art })
  const { buildingIds, ...fort } = original.fort
  const recorded = JSON.parse(JSON.stringify({
    ...original, fort, buildings: original.buildings.map(legacy),
    towers: original.towers.map((tower, i) => legacy(tower, original.buildings.length + i)),
  }))
  const initial = createHorde(recorded, 1).snapshot()
  const choices = { ...buildingPlacement.demons.outposts, hospital: [], workshop: [relay.contentId] }
  const previous = unitCatalogs.demons
  const [{ unitId }] = workshop.recruit.ranks
  const { humans } = unitCatalogs
  unitCatalogs.demons = defineUnitCatalogs({
    humans: { ...humans, entries: humans.order, retired: [] },
    demons: { ...previous, entries: previous.order.filter(unit => unit.contentId !== unitId), retired: [unitId] },
  }).demons
  t.after(() => { unitCatalogs.demons = previous })
  useDemonBuildings(t, [...buildingDefinitions.demons, relay], choices)
  assert.throws(() => defineBuildingCatalogs(buildingDefinitions, buildingPlacement), /Invalid first recruitment rank/)

  for (const [i, tower] of recorded.towers.entries()) {
    assert.equal(towerSpec('demons', tower), towerSpec('demons', original.towers[i]))
  }
  assert.deepEqual(createHorde(recorded, 1).snapshot(), initial)
  for (const [kind, wrong] of [['gate', buildingIds.rampart], ['rampart', buildingIds.gate]]) {
    const invalid = { ...original.fort, buildingIds: { ...buildingIds, [kind]: wrong } }
    assert.throws(() => fortMaterial('demons', invalid, kind), new RegExp(`Invalid demons ${kind}`))
    assert.throws(() => createHorde({ ...original, fort: invalid }, 1), new RegExp(`Invalid demons ${kind}`))
  }
})

test('standing reserves use the same eligibility at placement and battle setup', t => {
  const standing = spec => ({ ...spec, recruit: { ...spec.recruit, standingReserve: true } })
  useDemonBuildings(t, replaceDemonBuildings(standing(watchtower), {
    ...arsenal, recruit: { standingReserve: true, ticks: 73, ranks: [{ from: 10, unitId: imp.contentId }] },
  }), buildingPlacement.demons.outposts)
  const early = generateLevel(42, 3, inferno)
  const eye = early.towers.findIndex(tower => tower.buildingId === watchtower.contentId)
  assert.ok(eye >= 0)
  assert.ok(early.guards.every(guard => guard.reserveFor !== eye))
  assert.doesNotThrow(() => createHorde(early, 1))

  const later = generateLevel(0, 10, inferno)
  const frame = createHorde(later, 1).snapshot()
  for (const kind of ['attack', 'recovery']) {
    const i = later.towers.findIndex(tower => towerSpec(later.race, tower).support?.kind === kind)
    assert.ok(i >= 0)
    const posts = later.guards.flatMap((guard, post) => guard.reserveFor === i ? [post] : [])
    assert.equal(posts.length, 1)
    assert.equal(frame.training[posts[0]], towerSpec(later.race, later.towers[i]).recruit.ticks)
  }
})

test('outskirts support is placed only where it can reach an actual target', t => {
  assert.ok(generateLevel(1, 2, inferno).towers.some(tower => tower.buildingId === house.contentId))
  const repair = (contentId, range) => ({ ...house, contentId, support: { ...workshop.support, range } })
  const relayId = 10_111
  const wide = repair(relayId, supportRange)
  useDemonBuildings(t, [...replaceDemonBuildings(repair(house.contentId, 30)), wide], {
    ...buildingPlacement.demons.outposts, house: [house.contentId, wide.contentId], mill: [],
  })
  assert.ok(generateLevel(1, 2, inferno).towers.some(tower => tower.buildingId === wide.contentId))
  const level = generateLevel(42, 2, inferno)
  assert.ok(level.towers.every(tower => tower.buildingId !== house.contentId))
  const index = level.towers.findIndex(tower => tower.buildingId === wide.contentId)
  assert.ok(index >= 0)
  const hp = [...level.buildings, ...level.towers].map(site => site.maxHp)
  assert.ok([...level.buildings, ...level.towers].some(site => supportingTower(level, hp, 'repair', site)?.index === index))
})

test('guidance names the support source that reaches the target', t => {
  useDemonBuildings(t, [...buildingDefinitions.demons, relay], buildingPlacement.demons.outposts)
  const level = generateLevel(42, 7, inferno)
  const remote = { buildingId: relay.contentId, maxHp: relay.maxHp, x: -level.width / 2, y: -level.height / 2 }
  assert.ok(level.guards.every(guard => Math.hypot(guard.x - remote.x, guard.y - remote.y) > relay.support.range))
  const field = { ...level, towers: [remote, ...level.towers] }
  assert.equal(battleHint(field, undefined, { ...armyFor(plans.humans, []), roster: [troop.archer] }, objectives(field, undefined)).action, 'Destroy the soul well')
  const isolated = { ...field, guards: [] }
  assert.deepEqual(battleHint(isolated, undefined, { ...armyFor(plans.humans, []), roster: [troop.archer] }, objectives(isolated, undefined)),
    { kind: 'hospital', action: 'Destroy the soot relay', detail: 'Draw troops beside it' })
})

test('attack and recovery guidance skips towers that reach only a healer', t => {
  const { barracks, arsenal } = buildingCatalogs.demons.legacy.outposts
  const alternates = [barracks, arsenal].map((spec, i) => ({ ...spec, contentId: 10_121 + i, name: 'Rear post' }))
  useDemonBuildings(t, [...buildingDefinitions.demons, ...alternates], buildingPlacement.demons.outposts)
  const defender = (id, x) => ({ x, y: 0, creature: settlementUnit('demons', unitCatalogs.demons.content.get(id).unit.slot) })
  const medic = defender(17978, -270)
  const fighter = defender(2172, 270)
  const level = generateLevel(42, 1, inferno)
  for (const [i, spec] of [barracks, arsenal].entries()) {
    const [near, far] = [spec, alternates[i]].map(({ contentId: buildingId, maxHp }, i) => ({
      buildingId, maxHp, x: i ? 270 : -270, y: 0,
    }))
    const field = { ...level, towers: [near, far], guards: [medic, fighter] }
    assert.match(battleHint(field, undefined, { ...armyFor(plans.humans, []), roster: [] }, objectives(field, undefined)).action, /the rear post$/)
    const healers = { ...field, guards: [medic] }
    assert.equal(battleHint(healers, undefined, { ...armyFor(plans.humans, []), roster: [] }, objectives(healers, undefined)).detail, 'Draw troops beside it')
  }
})

test('the opening scenery includes every eligible Human recipe, its sails and its meter', t => {
  const previous = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = Canvas
  t.after(() => { globalThis.OffscreenCanvas = previous })
  const hut = buildingCatalogs.humans.legacy.strongholds.hut
  const mill = { ...hut, contentId: 10_103, radius: 40, art: 'mill' }
  const keep = { ...hut, contentId: 10_104, art: 'keep' }
  const { humans } = defineBuildingCatalogs(
    { ...buildingDefinitions, humans: [...buildingDefinitions.humans, mill, keep] },
    { ...buildingPlacement, humans: {
      ...buildingPlacement.humans, strongholds: { ...buildingPlacement.humans.strongholds, hut: [hut.contentId, mill.contentId, keep.contentId] },
    } },
  )
  const source = atlas('humans')
  const opening = openingScenery(source, humans.strongholds.hut, 'humans', biomeId.grassland)
  const sails = siteSails(mill.art, 'humans')
  const meter = siteMeter(mill.radius)
  const { u: keepU, damage, collapse } = keepFrames('wood')
  for (const bounds of [
    ...[0, 144, 288].map(offset => ({ u: keepU + offset, v: damage, width: 144, height: 152 })),
    ...collapse.map(frame => ({ ...frame, width: 144, height: 152 })),
    { ...siteFrames('mill', 'wood'), width: 144, height: 152 },
    { ...sails, width: sails.size * sails.frames, height: sails.size },
    { ...meter, width: meter.width + 2 * meter.border, height: 2 * (meter.height + meter.border) },
  ]) {
    const { u, v, width, height } = bounds
    const original = source.getContext('2d').getImageData(u, v, width, height).data
    assert.ok(original.some((value, i) => i % 4 === 3 && value > 0))
    assert.deepEqual(opening.getContext('2d').getImageData(u, v, width, height).data, original)
  }
})

test('building authors get early errors for invalid IDs, recipes, schedules and effects', () => {
  const define = changes => defineBuildingCatalogs({
    ...buildingDefinitions, demons: replaceDemonBuildings({ ...hospital, ...changes }),
  }, buildingPlacement)
  const append = spec => defineBuildingCatalogs({
    ...buildingDefinitions, demons: [...buildingDefinitions.demons, spec],
  }, { ...buildingPlacement, demons: { ...buildingPlacement.demons, outposts: {} } })
  assert.throws(() => append({ ...relay, contentId: hospital.contentId }), /duplicated demons building ID/)
  assert.throws(() => append({ ...relay, contentId: buildingCatalogs.humans.legacy.strongholds.hut.contentId }), /duplicated demons building ID/)
  assert.throws(() => define({ art: 'unpainted' }), /Unknown artwork/)
  assert.throws(() => define({ materialSchedule: [[1, materialId.wood], [5, materialId.brick], [4, materialId.stone]] }),
    /difficulties must increase/)
  for (const unitId of [1, unitCatalogs.humans.bySlot.get(unitCatalogs.humans.opening.starter).contentId]) {
    assert.throws(() => define({ recruit: { ticks: 150, ranks: [{ from: 1, unitId }] } }), /Invalid recruitment rank/)
  }
  const { guardBuffer: _, ...site } = hospital
  for (const support of [
    { kind: 'heal', range: 210, amount: -1 }, { kind: 'heal', range: Infinity, amount: 64 },
    { kind: 'attack', range: 210, scale: NaN }, { kind: 'repair', range: 210, fraction: 2, maxPerPulse: 80 },
    { kind: 'repair', range: 210, fraction: 0.1, maxPerPulse: Infinity }, { kind: 'recovery', range: 210, ticks: 0.5 },
  ]) {
    assert.throws(() => append({ ...site, contentId: relay.contentId, support }), new RegExp(`Invalid ${support.kind} support.*${relay.contentId}`))
  }
  assert.throws(() => defineBuildingCatalogs(buildingDefinitions, {
    ...buildingPlacement, demons: { ...buildingPlacement.demons, strongholds: {} },
  }), /Missing demons placement for hut/)
})
