import assert from 'node:assert/strict'
import test from 'node:test'
import { bolt, buildingCatalogs, outposts, strongholds } from '../src/content/buildings.ts'
import { troop } from '../src/content/creatures.ts'
import { createHorde } from '../src/simulation/horde.ts'

const field = { seed: 1, version: 7, number: 1, width: 768, height: 528, buildings: [], towers: [], guards: [] }
const { garrison } = strongholds.keep
const keep = { x: 0, y: 0, maxHp: 1000, garrison }

function advance(horde, ticks) {
  for (let t = 0; t < ticks; t++) horde.advance()
  return horde.snapshot()
}

test('one enemy arrow kills an infantry soldier or an archer', () => {
  for (const kind of [troop.infantry, troop.archer]) {
    const { garrison } = outposts.house
    const house = { x: 0, y: 0, maxHp: 160, kind: 'house', garrison }
    const horde = createHorde({ ...field, towers: [house] }, 1)
    horde.select(kind)
    horde.spawn({ x: 70, y: 0 })
    assert.equal(advance(horde, 1).bolts.length, 1)
    // The first arrow leads a runner, so it misses an archer that stops to shoot.
    const standing = advance(horde, bolt.flightTicks)
    assert.equal(standing.count, kind === troop.archer ? 1 : 0)
    assert.equal(advance(horde, garrison.reloadTicks).count, 0)
  }
})

test('a castle volley spreads over different soldiers in range and spares the rest', () => {
  const horde = createHorde({ ...field, buildings: [keep] }, 1)
  horde.select(troop.archer)
  for (let i = 0; i < 8; i++) {
    horde.spawn({ x: 80 * Math.cos(i * Math.PI / 4), y: 80 * Math.sin(i * Math.PI / 4) })
  }
  assert.equal(advance(horde, garrison.reloadTicks).casualties, 0)
  assert.equal(advance(horde, 1).bolts.length, garrison.shots)
  assert.equal(advance(horde, bolt.flightTicks).casualties, garrison.shots)

  const distant = createHorde({ ...field, buildings: [keep] }, 1)
  distant.spawn({ x: garrison.range + 5, y: 0 })
  assert.equal(advance(distant, 1).bolts.length, 0)
})

test('walls shoot until their section or castle falls', () => {
  const wall = { x: 0, y: 90, vertical: false }
  const fort = { keep: 0, maxHp: 10, walls: [wall], gate: { x: 36, y: 90 }, garrison: { shots: 1, reloadTicks: 75, range: 115 } }
  const quiet = { ...keep, garrison: undefined }
  const horde = createHorde({ ...field, buildings: [quiet], fort }, 1)
  horde.spawn({ x: 0, y: 150 })
  const [shot] = advance(horde, 1).bolts
  assert.deepEqual([shot.x, shot.y], [wall.x, wall.y])
})

test('numeric sites and forts respect recorded garrisons and default only when absent', () => {
  const wall = { x: 0, y: 90, vertical: false }
  const { rampart, gate } = buildingCatalogs.humans.legacy.fortifications
  const building = { x: 0, y: 0, maxHp: 1000, buildingId: strongholds.keep.contentId }
  const tower = { ...building, buildingId: outposts.house.contentId }
  const fort = {
    keep: 0, maxHp: 10, walls: [wall], gate: { x: 36, y: 90 },
    buildingIds: { rampart: rampart.contentId, gate: gate.contentId },
  }
  for (const [overrides, fires] of [[{}, true], [{ garrison: undefined }, false], [{ garrison: { ...garrison, range: 1 } }, false]]) {
    for (const [level, y] of [
      [{ ...field, buildings: [{ ...building, ...overrides }] }, 100],
      [{ ...field, towers: [{ ...tower, ...overrides }] }, 100],
      [{ ...field, buildings: [{ ...building, garrison: undefined }], fort: { ...fort, ...overrides } }, 150],
    ]) {
      const horde = createHorde(level, 1)
      horde.spawn({ x: 0, y })
      assert.equal(advance(horde, 1).bolts.length > 0, fires)
    }
  }
})
