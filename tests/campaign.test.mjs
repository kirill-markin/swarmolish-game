import assert from 'node:assert/strict'
import test from 'node:test'
import { troop } from '../src/content/creatures.ts'
import { adjustDebugPoints } from '../src/debug.ts'
import { battlefield, createKingdom, frontier } from '../src/generation/campaign.ts'
import { bridgeSpans, district, ridge, shore } from '../src/generation/roads.ts'
import { zoomAt } from '../src/input/atlas.ts'
import { armyFor, plans, prepareArmy, victoryPoints } from '../src/progression.ts'

test('a single route through five battles opens into a choice of roads', () => {
  for (const seed of [0, 42, 318, 0xffffffff]) {
    const world = createKingdom(seed)
    const owned = new Map()
    assert.equal(world.trail[0], world.capital)
    assert.deepEqual(world.trail.map(s => s.difficulty), [1, 2, 3, 4, 5])
    assert.equal(new Set(world.trail.map(s => s.kind)).size, 4)
    for (const site of world.trail) {
      assert.deepEqual(frontier(world, owned), new Set([site.id]))
      owned.set(site.id, site)
    }
    const open = frontier(world, owned)
    assert.ok(open.size >= 3)
    const next = world.neighbors(world.trail.at(-1)).find(n => open.has(n.id))
    owned.set(next.id, next)
    open.delete(next.id)
    const expanded = frontier(world, owned)
    assert.ok(!expanded.has(next.id))
    for (const id of open) assert.ok(expanded.has(id))
  }
})

test('different settlements of equal difficulty pay separately and only once', () => {
  const world = createKingdom(42)
  const a = world.at(0, 1), b = world.at(-1, 1)
  assert.equal(a.difficulty, b.difficulty)
  const points = victoryPoints(b.id, new Map(), [a.id])
  assert.deepEqual(points, [a.id, b.id])
  assert.deepEqual(victoryPoints(a.id, new Map(), points), points)
})

test('debug points can fund upgrades alongside settlement points and be removed down to zero', () => {
  const plan = plans.humans
  const empty = new Map()
  const points = victoryPoints(0, empty, adjustDebugPoints(empty, [], 1))
  const army = prepareArmy(plan, empty, points, [plan.root.reward])
  const more = adjustDebugPoints(army.draft, army.remaining, 5)
  const shieldWall = army.tree.children[0]
  const trained = prepareArmy(plan, army.draft, more, [shieldWall.reward, shieldWall.children[0].reward])

  assert.deepEqual(more, [0, -2, -3, -4, -5, -6])
  assert.equal(trained.draft.size, 3)
  assert.deepEqual(adjustDebugPoints(trained.draft, trained.remaining, -5), [])
  assert.equal(armyFor(plan, trained.draft).roster[1], troop.archer)
  assert.equal(armyFor(plan, trained.draft).upgrades.shields, 1)
})

test('sparse roads connect entire districts and steer around ridges and lakes', () => {
  for (const seed of [318, 0, 0xffffffff]) {
    const world = createKingdom(seed)
    const span = 3 * district
    const inside = site => Math.max(Math.abs(site.col), Math.abs(site.row)) < span / 2
    const seen = new Map([[0, world.capital]])
    let degree = 0, peaks = 0, lakes = 0
    for (const site of seen.values()) {
      const roads = world.roads(site)
      degree += roads.length
      const linked = new Set()
      for (const road of roads) {
        const next = road.a.id === site.id ? road.b : road.a
        assert.ok(world.roads(next).includes(road))
        assert.ok(!linked.has(next.id))
        linked.add(next.id)
        if (inside(next)) seen.set(next.id, next)
      }
      for (const n of world.neighbors(site)) {
        if (linked.has(n.id)) continue
        const height = world.height((site.x + n.x) / 2, (site.y + n.y) / 2)
        if (height > ridge) peaks++
        if (height < shore) lakes++
      }
    }
    assert.equal(seen.size, span * span)
    assert.ok(degree > 2 * seen.size && degree < 3 * seen.size)
    assert.ok(peaks > 0 && lakes > 0)
  }
})

test('roads and advertised battles stay fixed after exploring beyond the cache', () => {
  const world = createKingdom(318)
  const roads = world.trail.map(world.roads)
  for (let i = 1; i < 100; i++) world.roads(world.at(i * district, -i * district))
  assert.deepEqual(world.trail.map(world.roads), roads)
  for (const site of [...world.trail, world.at(-3, 5), world.at(9, -4)]) {
    const battle = battlefield(site)
    assert.deepEqual(world.at(site.col, site.row), site)
    assert.equal(battle.number, site.difficulty)
    assert.equal(battle.race, site.race)
    assert.equal(battle.biome, site.biome)
    assert.equal(battle.seed, site.seed)
  }
})

test('settlements stay on dry banks and roads bridge some channels while leaving gaps elsewhere', () => {
  for (const seed of [0, 42, 318, 0xffffffff]) {
    const world = createKingdom(seed)
    let bridges = 0, gaps = 0
    for (let row = -5; row <= 5; row++) {
      for (let col = -5; col <= 5; col++) {
        const site = world.at(col, row)
        assert.ok(world.river(site.x, site.y) <= -14)
        const roads = world.roads(site)
        for (const road of roads.filter(road => road.a.id === site.id)) {
          for (const span of bridgeSpans(road, world.river)) {
            assert.ok(world.river(span[0].x, span[0].y) < 0)
            assert.ok(world.river(span.at(-1).x, span.at(-1).y) < 0)
            assert.ok(span.some(p => world.river(p.x, p.y) > 0))
            bridges++
          }
        }
        for (const other of world.neighbors(site).filter(n => n.id > site.id)) {
          if (roads.some(road => road.a.id === other.id || road.b.id === other.id)) continue
          for (let i = 1; i < 16; i++) {
            const t = i / 16
            if (world.river(site.x * (1 - t) + other.x * t, site.y * (1 - t) + other.y * t) > 0) {
              gaps++
              break
            }
          }
        }
      }
    }
    assert.ok(bridges > 0)
    assert.ok(gaps > bridges)
  }
})

test('wheel and pinch keep the world point under the moving gesture even at the zoom limits', () => {
  const view = { x: 90, y: -70, zoom: 2 }
  const from = { x: -180, y: 120 }
  for (const to of [from, { x: 50, y: 210 }]) {
    for (const factor of [.1, 1, 1.25, 10]) {
      const next = zoomAt(view, from, to, factor)
      assert.ok(next.zoom >= 1 && next.zoom <= 5)
      assert.equal(next.x + to.x / next.zoom, view.x + from.x / view.zoom)
      assert.equal(next.y + to.y / next.zoom, view.y + from.y / view.zoom)
    }
  }
})

test('only Archers are required, then saved victories can fund a whole branch without paying twice', () => {
  for (const plan of Object.values(plans)) {
    const initial = new Map()
    const first = victoryPoints(1, initial, [])
    const opening = prepareArmy(plan, initial, first, [])
    assert.equal(opening.ready, false)
    const recruited = prepareArmy(plan, initial, first, [opening.tree.reward])
    assert.equal(recruited.ready, true)
    assert.deepEqual(armyFor(plan, recruited.draft).roster, [troop.infantry, troop.archer])
    assert.equal(initial.size, 0)

    const second = victoryPoints(2, recruited.draft, recruited.remaining)
    const skipped = prepareArmy(plan, recruited.draft, second, [])
    assert.equal(skipped.ready, true)
    assert.deepEqual(victoryPoints(2, skipped.draft, skipped.remaining), [2])
    const third = victoryPoints(3, skipped.draft, skipped.remaining)
    const spell = skipped.tree.children[3]
    const learned = prepareArmy(plan, skipped.draft, third, [spell.reward])
    assert.ok(learned.tree.children[3].children[0].available)
    const both = prepareArmy(plan, skipped.draft, third, [spell.reward, spell.children[0].reward])
    assert.equal(armyFor(plan, both.draft).spells.size, 2)
    assert.deepEqual(victoryPoints(2, both.draft, both.remaining), [])
    assert.deepEqual(victoryPoints(3, both.draft, both.remaining), [])
  }
})
