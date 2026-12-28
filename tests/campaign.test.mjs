import assert from 'node:assert/strict'
import test from 'node:test'
import { troop } from '../src/content/creatures.ts'
import { battlefield, connected, createKingdom, frontier } from '../src/generation/campaign.ts'
import { zoomAt } from '../src/input/atlas.ts'
import { armyFor, plans, prepareArmy, victoryPoints } from '../src/progression.ts'

test('the capital and required outposts unlock the whole connected frontier in either order', () => {
  for (const seed of [0, 42, 0xffffffff]) {
    const world = createKingdom(seed)
    const { capital, outposts } = world
    assert.deepEqual([capital, ...outposts].map(site => [site.difficulty, site.biome]),
      [[1, 'grassland'], [2, 'grassland'], [3, 'inferno']])
    for (const [first, other] of [outposts, outposts.toReversed()]) {
      const owned = new Map([[capital.id, capital]])
      const targets = () => frontier(world, owned).targets
      assert.deepEqual(targets(), new Set([first.id, other.id]))
      owned.set(first.id, first)
      assert.deepEqual(targets(), new Set([other.id]))
      owned.set(other.id, other)
      const open = targets()
      assert.ok(open.size > 4)
      const sites = [...owned.values()].flatMap(site => world.neighbors(site).filter(n => connected(site, n)))
        .filter(site => !owned.has(site.id))
      assert.deepEqual(open, new Set(sites.map(site => site.id)))
      assert.ok(sites.some(s => s.row < 0) && sites.some(s => s.row > 0))
      const [a, b] = open
      owned.set(a, sites.find(site => site.id === a))
      assert.ok(!targets().has(a) && targets().has(b))
    }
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

test('roads are bidirectional, reach the center and lead to the advertised battles', () => {
  const world = createKingdom(318)
  const ids = new Set()
  for (let row = -12; row <= 12; row++) {
    for (let col = -12; col <= 12; col++) {
      const site = world.at(col, row)
      assert.ok(!ids.has(site.id))
      ids.add(site.id)
      const edges = world.neighbors(site).filter(n => connected(site, n))
      assert.ok(edges.every(n => connected(n, site) && world.neighbors(n).some(s => s.id === site.id)))
      assert.ok(!site.id || edges.some(n => Math.abs(n.col) + Math.abs(n.row) < Math.abs(col) + Math.abs(row)))
    }
  }
  for (const site of [world.capital, ...world.outposts, world.at(-3, 5), world.at(9, -4)]) {
    const battle = battlefield(site)
    assert.deepEqual(world.at(site.col, site.row), site)
    assert.equal(battle.number, site.difficulty)
    assert.equal(battle.race, site.race)
    assert.equal(battle.biome, site.biome)
    assert.equal(battle.seed, site.seed)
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
