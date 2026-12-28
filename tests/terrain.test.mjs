import assert from 'node:assert/strict'
import test from 'node:test'
import { biomeFor } from '../src/content/biomes.ts'
import { ground } from '../src/content/ground.ts'
import { guard, infantry, troop } from '../src/content/creatures.ts'
import { generateLevel } from '../src/generation/level.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { cellAt, center, obstruction, routes, tile, walkable } from '../src/terrain.ts'
import { radius } from '../src/world.ts'

test('seeded landscapes keep objectives clear and reject obstructed and off-map spawns', () => {
  for (const seed of [0, 42, 0xffffffff]) {
    for (const number of [1, 3, 5, 10, 25]) {
      const level = generateLevel(seed, number)
      const { cells } = level.terrain
      const battle = createHorde(level, 1)
      const { wooded, liquid } = biomeFor(level.biome).landscape
      for (const kind of [wooded, liquid, ground.ravine, ground.cliff, ground.mountain]) {
        assert.ok(cells.includes(kind))
        battle.spawn(center(level, cells.indexOf(kind)))
      }
      battle.spawn({ x: level.width / 2 - radius + 1, y: 0 })
      battle.spawn({ x: 0, y: -level.height })
      assert.equal(battle.snapshot().count, 0)
      for (const { x, y } of level.terrain.trail) {
        if (Math.abs(x) + radius > level.width / 2 || Math.abs(y) + radius > level.height / 2) continue
        assert.equal(obstruction(level, x, y, radius), undefined)
      }
      for (const p of [...level.buildings, ...level.towers, ...level.guards]) {
        assert.equal(obstruction(level, p.x, p.y, guard.body.radius), undefined)
      }
    }
  }
  assert.notDeepEqual(generateLevel(1, 1).terrain.cells, generateLevel(2, 1).terrain.cells)
})

test('the brush can place troops on the flat crest without straddling a drop', () => {
  const level = generateLevel(0, 1)
  for (const unit of [troop.infantry, troop.archer]) {
    for (const y of [54, 60]) {
      const battle = createHorde(level, 1)
      battle.select(unit)
      assert.equal(obstruction(level, -234, y, radius), undefined)
      battle.spawn({ x: -234, y })
      battle.spawn({ x: -234, y })
      const frame = battle.snapshot()
      assert.equal(frame.count, 1)
      assert.deepEqual([...frame.data.slice(0, 2)], [-234, y])
      assert.equal(frame.data[5], unit)
    }
  }
  assert.equal(obstruction(level, -234, 36, radius), ground.cliff)
})

test('infantry leave the high ground through a slope and reach the keep', () => {
  for (let seed = 0; seed < 24; seed++) {
    const generated = generateLevel(seed, 1)
    const level = { ...generated, buildings: generated.buildings.map(b => ({ ...b, garrison: undefined })) }
    const { cells } = level.terrain
    const battle = createHorde(level, seed)
    const high = cells.indexOf(ground.high)
    assert.ok(high >= 0)
    battle.spawn(center(level, high))
    let frame = battle.snapshot()
    let descended = false
    for (let t = 0; t < 480 && !frame.hits; t++) {
      const [x, y] = frame.data
      assert.equal(obstruction(level, x, y, radius), undefined)
      const kind = cells[cellAt(level, x, y)]
      if (kind === ground.slope) descended = true
      if (kind === ground.grass) assert.ok(descended)
      battle.advance()
      frame = battle.snapshot(frame.data.buffer)
    }
    assert.ok(frame.hits, 'Stalled on seed ' + seed)
  }
})

test('both troop types detour around a long barrier without clipping corners', () => {
  const width = 32 * tile, height = 30 * tile
  for (const kind of [ground.tree, ground.water, ground.lava, ground.ravine, ground.cliff, ground.mountain]) {
    const cells = Array.from({ length: 32 * 30 }, (_, i) =>
      i % 32 === 12 && i >= 32 * 4 && i < 32 * 26 ? kind : ground.grass)
    const level = { ...generateLevel(0, 1), width, height, terrain: { cells, trail: [] }, abilities: new Set(['fireArrows']), buildings: [{ x: 108, y: 0, material: 'wood', maxHp: 1 }] }
    for (const unit of [troop.infantry, troop.archer]) {
      const battle = createHorde(level, 1)
      battle.select(unit)
      battle.spawn({ x: -156, y: 0 })
      let detour = false
      for (let t = 0; t < 400 && !battle.cleared; t++) {
        battle.advance()
        const [x, y] = battle.snapshot().data
        if (Math.abs(y) > 11 * tile) detour = true
        assert.ok(walkable(cells[cellAt(level, x, y)]))
        assert.equal(obstruction(level, x, y, radius), undefined)
      }
      assert.ok(detour && battle.cleared)
    }
  }
})

test('routing across a compact grid treats off-grid shoulders as blocked', () => {
  const cells = Array(4).fill(ground.grass)
  assert.ok(routes(2, cells, 0).every(next => next >= 0))
})

test('a trail speeds up the attacking soldier and pursuing guard', () => {
  const base = generateLevel(0, 1)
  const cells = base.terrain.cells.map(() => ground.grass)
  const guards = [{ x: 100, y: 0, creature: guard }]
  for (const trail of [[], [{ x: 100, y: 0 }, { x: 174, y: 0 }]]) {
    const battle = createHorde({ ...base, guards, terrain: { cells, trail } }, 1)
    battle.spawn({ x: 174, y: 0 })
    battle.advance()
    const frame = battle.snapshot()
    const multiplier = trail.length ? 1.4 : 1
    assert.equal(frame.data[0], Math.fround(174 - infantry.body.speed * multiplier))
    assert.equal(frame.guards[0].x, 100 + guard.body.speed * multiplier)
  }
})
