import assert from 'node:assert/strict'
import test from 'node:test'
import { bombard } from '../src/content/bombard.ts'
import { troop } from '../src/content/creatures.ts'
import { generateLevel } from '../src/generation/level.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { isVictory, towerSpec } from '../src/world.ts'

const tower = { x: 0, y: 0, material: 'wood', maxHp: bombard.maxHp }
const field = { ...generateLevel(42, 1), buildings: [], towers: [tower] }

function advance(horde, ticks) {
  for (let t = 0; t < ticks; t++) horde.advance()
  return horde.snapshot()
}

test('bombards cover the lanes between keeps after the first siege', () => {
  for (const seed of [0, 42, 123, 0xffffffff]) {
    const bombards = ({ race, towers }) => towers.filter(t => towerSpec(race, t).bombard)
    assert.equal(bombards(generateLevel(seed, 3)).length, 0)
    const lesson = generateLevel(seed, 4)
    const [tower] = lesson.towers
    assert.equal(bombards(generateLevel(seed, 4)).length, 1)
    assert.equal(towerSpec(lesson.race, tower).art, 'bombard')
    assert.ok(Math.abs(tower.y) + bombard.range <= lesson.height / 2)
    const wave = createHorde(lesson, 1)
    for (let i = 0; i < 24; i++) {
      const angle = i * Math.PI / 12
      wave.spawn({ x: tower.x + 43 * Math.cos(angle), y: tower.y + 43 * Math.sin(angle) })
    }
    assert.equal(wave.snapshot().count, 24)
    assert.deepEqual(advance(wave, 1).shells, [])
    assert.equal(bombards(generateLevel(seed, 6)).length, 0)
    const level = generateLevel(seed, 25)
    const battery = bombards(level)
    assert.equal(battery.length, 2)
    for (const t of battery) {
      const horde = createHorde(level, 1)
      for (const dx of [-30, 30]) horde.spawn({ x: t.x + dx, y: t.y })
      assert.equal(horde.snapshot().count, 2)
    }
  }
})

test('a marked shot misses a runner and hits the troops in its blast at impact', () => {
  const horde = createHorde(field, 1)
  horde.spawn({ x: 90, y: 0 })
  const launch = advance(horde, 1)
  assert.deepEqual(launch.shells, [{ x: 90, y: 0, tower: 0, impact: 1 + bombard.flightTicks }])
  horde.select(troop.archer)
  for (const y of [-37, -12, 12, 36]) horde.spawn({ x: 90, y })
  assert.equal(advance(horde, bombard.flightTicks - 1).count, 5)
  const impact = advance(horde, 1)
  assert.equal(impact.casualties, 3)
  assert.equal(impact.count, 2)
  assert.ok(impact.data[0] < bombard.minRange)
  assert.equal(advance(horde, bombard.reloadTicks - bombard.flightTicks - 1).shells.length, 0)
  assert.equal(advance(horde, 1).shells.length, 1)
})

test('the tower cannot fire into its blind spot or beyond its range, and must fall for victory', () => {
  const horde = createHorde({ ...field, towers: [{ ...tower, maxHp: 1 }], abilities: new Set(['fireArrows']) }, 2)
  horde.spawn(tower)
  assert.equal(horde.snapshot().count, 0)
  assert.equal(isVictory(horde.snapshot()), false)
  horde.spawn({ x: bombard.range + 100, y: 0 })
  horde.select(troop.archer)
  horde.spawn({ x: 55, y: 0 })
  assert.equal(horde.snapshot().count, 2)
  const end = advance(horde, 35)
  assert.ok(horde.cleared)
  assert.equal(end.hits, 1)
  assert.equal(end.casualties, 0)
  assert.ok(Math.hypot(end.data[0], end.data[1]) > bombard.range)
  assert.deepEqual(end.shells, [])
})

test('destroying a tower opens its footprint and stops new shots while a shell is airborne', () => {
  const horde = createHorde({
    ...field, buildings: [{ x: 180, y: 0, material: 'wood', maxHp: 600 }], towers: [{ ...tower, maxHp: 1 }],
  }, 3)
  horde.spawn({ x: 27, y: 0 })
  horde.select(troop.archer)
  horde.spawn({ x: 100, y: 0 })
  const fallen = advance(horde, 10)
  assert.deepEqual(fallen.hp, [600, 0])
  assert.equal(fallen.shells.length, 1)
  horde.spawn(tower)
  assert.equal(horde.snapshot().count, 3)
  const end = advance(horde, 2 * bombard.reloadTicks)
  assert.equal(end.casualties, 1)
  assert.deepEqual(end.shells, [])
  assert.ok(end.hp[0] < 600)
})
