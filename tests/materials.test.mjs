import assert from 'node:assert/strict'
import test from 'node:test'
import { buildingCatalogs } from '../src/content/buildings.ts'
import { archer, troop } from '../src/content/creatures.ts'
import { materialAt, materialFor, materialId, materialSchedule, registerMaterial } from '../src/content/materials.ts'
import { generateLevel } from '../src/generation/level.ts'
import { objectives } from '../src/battle-counts.ts'
import { enclose } from '../src/fort.ts'
import { battleHint } from '../src/guidance.ts'
import { buildingEffectivenessRow } from '../src/handbook-damage.ts'
import { armyFor, plans } from '../src/progression.ts'
import { rampartFrames } from '../src/rendering/rampart.ts'
import { siteFrames } from '../src/rendering/sheet.ts'
import { createHorde } from '../src/simulation/horde.ts'

const alloy = { id: 401, hpScale: 1.25, ignition: null, art: 'stone' }
const { wood, brick, stone } = materialId

test('material registration and schedules reject unknown IDs, recipes and unordered steps', () => {
  assert.throws(() => registerMaterial({ ...alloy, id: stone }), /duplicate material ID/)
  assert.throws(() => registerMaterial({ ...alloy, art: 'unpainted' }), /Unknown art recipe/)
  assert.throws(() => materialSchedule([1, 999]), /Unknown material ID 999/)
  assert.throws(() => materialSchedule([2, wood]), /start at difficulty 1/)
  assert.throws(() => materialSchedule([1, wood], [5, brick], [4, stone]), /difficulties must increase/)
})

test('generation rejects zero, infinite and unsafe HP after applying material scales', () => {
  const cases = [
    { site: buildingCatalogs.demons.outposts.house[0], difficulty: 3, hpScale: 0.001, hp: '0' },
    { site: buildingCatalogs.humans.strongholds.hut[0], difficulty: 1, hpScale: Number.MAX_VALUE, hp: 'Infinity' },
    { site: buildingCatalogs.demons.fortifications.rampart[0], difficulty: 3, hpScale: Number.MAX_SAFE_INTEGER, hp: '[1-9]\\d{16,}' },
  ]
  for (const [i, { site, difficulty, hpScale, hp }] of cases.entries()) {
    const id = registerMaterial({ ...alloy, id: alloy.id + i + 1, hpScale })
    const authored = site.materialSchedule
    site.materialSchedule = materialSchedule([1, id])
    try {
      assert.throws(() => generateLevel(42, difficulty), {
        name: 'RangeError', message: new RegExp(`^Invalid HP ${hp} for material ${id} from `),
      })
    } finally {
      site.materialSchedule = authored
    }
  }
})

test('a scheduled material can reuse stone art and take direct arrow damage without igniting', () => {
  const id = registerMaterial(alloy)
  const schedule = materialSchedule([1, wood], [3, stone], [5, id], [8, brick])
  assert.deepEqual([1, 2, 3, 4, 5, 7, 8, 20].map(n => materialAt(schedule, n)),
    [wood, wood, stone, stone, id, id, brick, brick])
  const material = materialAt(schedule, 5)
  const spec = materialFor(material)
  assert.equal(material, alloy.id)
  assert.equal(spec.hpScale, 1.25)
  assert.deepEqual(siteFrames('hut', spec.art), siteFrames('hut', 'stone'))
  assert.deepEqual(rampartFrames(spec.art), rampartFrames('stone'))
  const [, attacks] = buildingEffectivenessRow(spec, 'humans')
  assert.match(attacks, /Direct damage from .*arrows/)
  assert.doesNotMatch(attacks, /ignite/)
  const [, woodAttacks] = buildingEffectivenessRow(materialFor(wood), 'humans')
  assert.match(woodAttacks, /Fire Arrows can ignite/)
  assert.doesNotMatch(woodAttacks, /Direct damage from .*arrows/)

  const army = armyFor(plans.humans, [{ kind: 'unit', troop: troop.archer }, { kind: 'ability', id: 'fireArrows' }])
  const keep = { x: 0, y: 0, material, maxHp: 200 }
  const level = { ...generateLevel(42, 1), number: 6, buildings: [keep] }
  const fortified = { ...level, fort: enclose(keep, 0, 0, 10) }
  assert.equal(battleHint(fortified, undefined, army, objectives(fortified, undefined)).detail, 'Shoot through the gate with Archer')
  assert.match(battleHint(level, undefined, army, objectives(level, undefined)).action, /Lead with/)


  const field = generateLevel(42, 1)
  const horde = createHorde({
    ...field, terrain: undefined, buildings: [{ x: 90, y: 0, maxHp: 200, material }], abilities: new Set(['fireArrows']),
  }, 1)
  const [bow] = archer.attacks
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 0 })
  for (let t = 0; t <= bow.impactTick - bow.flightTicks; t++) horde.advance()
  assert.equal(horde.snapshot().arrows[0].flaming, false)
  horde.erase({ x: 0, y: 0 })
  for (let t = 0; t < bow.flightTicks; t++) horde.advance()
  assert.deepEqual(horde.snapshot().burning, [0])
  assert.deepEqual(horde.snapshot().hp, [200 - bow.damage])
  for (let t = 0; t < 60; t++) horde.advance()
  assert.deepEqual(horde.snapshot().burning, [0])
  assert.deepEqual(horde.snapshot().hp, [200 - bow.damage])
})
