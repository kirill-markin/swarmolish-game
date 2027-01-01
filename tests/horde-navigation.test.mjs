import assert from 'node:assert/strict'
import test from 'node:test'
import { citySections, insideCity } from '../src/city-wall.ts'
import { materialId } from '../src/content/materials.ts'
import { unitCatalogs } from '../src/content/units.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { stride } from '../src/world.ts'

test('a stalled Imp queue advances through a fresh breach', () => {
  const center = { x: 0, y: 0 }
  const cityWall = { center, columns: 13, rows: 13, gates: [19, 45], posts: [],
    material: materialId.stone, maxHp: 1000, gateMaxHp: 500 }
  const gate = citySections(cityWall)[cityWall.gates[0]]
  const hut = { ...center, kind: 'hut', maxHp: 1000 }
  const battle = createHorde({
    seed: 42, version: 30, number: 8, width: 840, height: 720, race: 'humans',
    cityWall, buildings: [hut], towers: [], guards: [], roaming: true,
  }, 1, unitCatalogs.demons)
  for (let x = 0; x < 20; x++) {
    for (let y = 0; y < 8; y++) assert.ok(battle.spawn({ x: gate.x + 98 + 6 * x, y: gate.y + 38 + 6 * y }))
  }
  for (let tick = 0; tick < 120; tick++) battle.advance()
  const before = battle.snapshot()
  const gateHp = before.cityWall.hp[gate.index]
  assert.ok(gateHp > 0 && gateHp < gate.maxHp)
  const queued = new Set()
  for (let i = 0; i < before.data.length; i += stride) {
    const x = before.data[i], y = before.data[i + 1]
    assert.ok(!insideCity(cityWall, x, y, 0))
    const stoppedAt = -before.data[i + 3]
    if (stoppedAt > 0 && before.tick - stoppedAt >= 12 && Math.hypot(x - gate.x, y - gate.y) > 60) {
      queued.add(before.troopIds[i / stride])
    }
  }
  assert.ok(queued.size > 0)
  battle.barriers.damage(gate.index, gateHp, undefined, assert.fail)
  for (let tick = 0; tick < 240; tick++) battle.advance()
  const after = battle.snapshot()
  assert.ok(after.troopIds.some((id, k) => queued.has(id)
    && insideCity(cityWall, after.data[k * stride], after.data[k * stride + 1], 0)))
  assert.ok(after.hp[0] < hut.maxHp)
})
