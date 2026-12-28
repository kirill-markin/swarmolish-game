import assert from 'node:assert/strict'
import test from 'node:test'
import { readinessWarning } from '../src/battle-readiness.ts'
import { bombard } from '../src/content/bombard.ts'
import { buildingCatalogs, strongholds } from '../src/content/buildings.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { biomeId } from '../src/content/biomes.ts'
import { materialId } from '../src/content/materials.ts'
import { enclose } from '../src/fort.ts'
import { generateLevel } from '../src/generation/level.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { worldDistrict } from '../src/generation/world-settlements.ts'
import { armyFor, plans } from '../src/progression.ts'
import { prepareArmy } from '../src/upgrade-draft.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { fortMaterial } from '../src/world.ts'

const recruits = [unit.infantry, unit.archer].map(troop => ({ kind: 'unit', troop }))
const engineer = { kind: 'unit', troop: unit.engineer }
const fire = { kind: 'ability', id: 'fireArrows' }

test('both factions cover every required target at the first five world difficulties', () => {
  for (const seed of [0, 42, 318, 0xffffffff]) {
    const world = materializeWorld(planWorld(seed))
    for (const site of world.sites.filter(site => site.difficulty <= 5)) {
      const level = worldDistrict(world, site)
      for (const plan of Object.values(plans)) {
        const army = armyFor(plan, site.id === 0 ? [] : recruits)
        assert.equal(readinessWarning(level, army), '', `${seed}/${site.difficulty}/${plan.race}`)
      }
    }
  }
})

test('optional stone walls leave a wooden keep reachable through its gate', () => {
  const level = generateLevel(42, 10)
  assert.equal(level.fort.moat, 'full')
  assert.equal(fortMaterial(level.race, level.fort, 'rampart'), materialId.stone)
  const wooden = { ...level, buildings: level.buildings.map(site => ({ ...site, material: 'wood' })), towers: [] }
  assert.equal(readinessWarning(wooden, armyFor(plans.humans, recruits)), '')
})

test('masonry names its material and faction counter until the counter is owned', () => {
  const level = generateLevel(42, 10, { race: 'humans', biome: biomeId.grassland })
  for (const plan of Object.values(plans)) {
    const rewards = plan.race === 'humans' ? [...recruits, fire]
      : [...recruits, { kind: 'ability', id: 'multishot' }, fire]
    const unlocked = armyFor(plan, rewards)
    const pending = prepareArmy(plan, rewards, 1, [engineer])
    assert.deepEqual(pending.selected, [engineer])
    const warning = readinessWarning(level, unlocked)
    assert.match(warning, /stone Castle/)
    assert.match(warning, /brick Arsenal/)
    assert.ok(warning.includes(unitFor(plan.race, unit.engineer).name))
    assert.equal(readinessWarning(level, armyFor(plan, pending.draft)), '')
  }
})

test('Last Blast can destroy masonry even when every direct attack is resisted', () => {
  const level = {
    seed: 0, version: 14, race: 'humans', biome: biomeId.grassland, number: 6, width: 360, height: 300,
    buildings: [{ x: 0, y: 0, kind: 'hut', material: 'stone', maxHp: 1, garrison: strongholds.hut.garrison }],
    towers: [], guards: [],
  }
  assert.match(readinessWarning(level, armyFor(plans.demons, recruits)), /stone Hut/)
  const army = armyFor(plans.demons, [...recruits, { kind: 'ability', id: 'lastBlast' }])
  assert.equal(readinessWarning(level, army), '')
  const unarmed = { ...level.buildings[0], buildingId: buildingCatalogs.humans.legacy.strongholds.hut.contentId, garrison: undefined }
  assert.match(readinessWarning({ ...level, buildings: [unarmed] }, army), /stone Hut/)
  const shortRange = { ...unarmed, garrison: { ...strongholds.hut.garrison, range: 1 } }
  assert.match(readinessWarning({ ...level, buildings: [shortRange] }, army), /stone Hut/)
  const keep = { ...unarmed, material: 'wood' }
  const fort = { ...enclose(keep, 0, 36, 100), garrison: shortRange.garrison }
  assert.match(readinessWarning({ ...level, buildings: [keep, { ...unarmed, x: 140 }], fort }, army), /stone Hut/)
  const tower = { x: 200, y: 0, kind: 'bombard', material: 'wood', maxHp: 120 }
  const battery = { ...level, width: 900, height: 600, buildings: [unarmed] }
  assert.equal(readinessWarning({ ...battery, towers: [tower] }, army), '')
  const enclosed = { ...tower, footprint: { radius: bombard.range, height: 32 } }
  assert.match(readinessWarning({ ...battery, towers: [enclosed] }, army), /stone Hut/)
  const isolated = { ...level, width: 800, buildings: [unarmed, { ...level.buildings[0], x: 300, material: 'wood' }] }
  assert.match(readinessWarning(isolated, army), /stone Hut/)
  const nearby = { ...isolated, buildings: [unarmed, { ...isolated.buildings[1], x: 75 }] }
  assert.equal(readinessWarning(nearby, army), '')
  const horde = createHorde({ ...level, ...army }, 1)
  horde.select(unit.infantry)
  horde.spawn({ x: 44, y: 0 })
  for (let t = 0; t < 80 && !horde.cleared; t++) horde.advance()
  assert.ok(horde.cleared)
  assert.ok(horde.snapshot().damage.some(({ kind }) => kind === 'blast'))
})

test('plain arrows and learned Fire Arrows have different structural coverage', () => {
  const level = generateLevel(42, 1)
  const bowOnly = { ...armyFor(plans.humans, recruits), roster: [unit.archer] }
  assert.match(readinessWarning(level, bowOnly), /wood Hut/)
  assert.equal(readinessWarning(level, { ...bowOnly, abilities: new Set(['fireArrows']) }), '')
})

test('only initially deployed defenders can add an armor warning', () => {
  const level = generateLevel(42, 1)
  const armored = { x: 90, y: 30, creature: settlementUnit('demons', unit.greatsword) }
  const light = { ...armored, creature: settlementUnit('demons', unit.flier) }
  const siegeOnly = { ...armyFor(plans.humans, [engineer]), roster: [unit.engineer] }
  const barracks = { x: 110, y: -56, kind: 'barracks', maxHp: 120, material: 'wood' }
  const reserve = { ...level, towers: [barracks], guards: [{ ...armored, reserveFor: 0 }, light] }
  assert.equal(readinessWarning(reserve, siegeOnly), '')
  const active = { ...reserve, guards: [armored, light] }
  assert.match(readinessWarning(active, siegeOnly), /armored Horn Squire/)
  assert.equal(readinessWarning(active, armyFor(plans.humans, [engineer])), '')
})
