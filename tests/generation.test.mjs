import assert from 'node:assert/strict'
import test from 'node:test'
import { bombard } from '../src/content/bombard.ts'
import { infantry } from '../src/content/creatures.ts'
import { generateLevel } from '../src/generation/level.ts'
import { isVictory, levelViewport, projection, radius, towerRadius } from '../src/world.ts'

const seeds = [0, 1, 42, 0x12345678, 0xffffffff]
const screens = [[1440, 900], [1280, 720], [681, 481], [375, 812], [320, 568], [640, 320], [320, 180]]

test('one practice keep, then increasing guard pressure and a breather', () => {
  for (const seed of seeds) {
    const first = generateLevel(seed, 1)
    assert.deepEqual(first.buildings, [{ x: 0, y: 0, maxHp: 600 }])
    const encounters = Array.from({ length: 6 }, (_, i) => {
      const { buildings, guards } = generateLevel(seed, i + 1)
      return [buildings.length, guards.length]
    })
    assert.deepEqual(encounters, [[1, 0], [1, 1], [2, 1], [2, 3], [3, 5], [2, 1]])
  }
})

test('both keeps and guards must fall, in either order', () => {
  const guards = [{ hp: 0 }, { hp: 1 }]
  assert.equal(isVictory({ hp: [0, 0], guards }), false)
  guards[1].hp = 0
  assert.equal(isVictory({ hp: [1, 0], guards }), false)
  assert.equal(isVictory({ hp: [0, 0], guards }), true)
  assert.equal(isVictory({ hp: [0], guards: [] }), true)
})

test('replay depends only on run seed and level, including after resizing', () => {
  const level = generateLevel(42, 25)
  const saved = JSON.parse(JSON.stringify(level))
  assert.equal(saved.seed, 42)
  assert.equal(saved.number, 25)
  assert.equal(saved.version, 4)
  for (const [w, h] of screens) levelViewport(w, h, level)
  assert.deepEqual(level, saved)
  assert.notDeepEqual(generateLevel(43, 25).buildings, saved.buildings)
  assert.notDeepEqual(generateLevel(42, 26).buildings, saved.buildings)
  const openingGuards = seeds.map(seed => generateLevel(seed, 2).guards[0])
  assert.ok(new Set(openingGuards.map(g => g.creature.body.maxHp)).size > 1)
  assert.ok(new Set(openingGuards.map(g => g.x)).size > 1)
  assert.deepEqual(generateLevel(42, 25), saved)
  for (const n of [0, -1, 2.5, NaN, Infinity, 2 ** 53]) assert.throws(() => generateLevel(0, n), RangeError)
  for (const seed of [-1, 2 ** 32, 0.1, NaN]) assert.throws(() => generateLevel(seed, 1), RangeError)
})

function checkLayout(level) {
  const { width, height, buildings, guards } = level
  assert.ok(buildings.length >= 1 && buildings.length <= 4)
  const clearance = towerRadius + 6 * radius
  for (const [i, b] of buildings.entries()) {
    assert.ok(Number.isSafeInteger(b.maxHp) && b.maxHp >= 600 && b.maxHp <= 1000)
    assert.ok(Math.abs(b.x) + clearance <= width / 2)
    assert.ok(Math.abs(b.y) + clearance <= height / 2)
    for (const other of buildings.slice(0, i)) {
      const dx = Math.abs(other.x - b.x)
      const dy = Math.abs(other.y - b.y)
      assert.ok(Math.hypot(dx, dy) >= 2 * clearance)
      assert.ok(dx >= 144 || dy * projection >= 152 + 16)
    }
  }
  assert.ok(guards.length <= 7 && guards.length <= 2 * buildings.length)
  for (const [i, { x, y, creature }] of guards.entries()) {
    const { body, behavior, attacks: [strike] } = creature
    assert.ok(Number.isSafeInteger(body.maxHp) && body.maxHp >= 280 && body.maxHp <= 360)
    assert.ok(strike.damage >= infantry.body.maxHp && strike.damage <= 30)
    assert.ok(strike.areaRadius >= body.radius + radius + strike.trigger && strike.areaRadius <= 32)
    const distances = buildings.map(b => Math.hypot(b.x - x, b.y - y))
    const gate = level.fort?.gate
    const toGate = gate ? Math.hypot(x - gate.x, y - gate.y) : Infinity
    assert.ok(Math.min(...distances, toGate) <= behavior.aggro)
    assert.ok(Math.min(...distances) >= towerRadius + body.radius + 6 * radius)
    for (const other of guards.slice(0, i)) {
      assert.ok(Math.hypot(other.x - x, other.y - y) >= strike.areaRadius + other.creature.attacks[0].areaRadius)
    }
  }
}

function checkScreen(level, width, height) {
  const { w, h, cx, cy } = levelViewport(width, height, level)
  assert.ok(cx >= level.width / 2 && cx + level.width / 2 <= w)
  assert.ok(cy >= level.height * projection / 2 && cy + level.height * projection / 2 <= h)
  const compact = width <= 680 || height <= 480
  const top = Math.min(height / 4, compact ? 72 : 120)
  const bottom = height - Math.min(height / 4, height * 0.05 + (compact ? 50 : 72))
  for (const b of level.buildings) {
    const x = Math.round(cx + b.x)
    const y = Math.round(cy + b.y * projection)
    assert.ok(x >= 72 && x + 72 <= w)
    assert.ok((y - 115 - 16) * height / h >= top)
    assert.ok((y + 37) * height / h <= bottom)
  }
  for (const t of level.towers) {
    const feet = Math.round(cy + t.y * projection)
    assert.ok(Math.abs(t.x) + 27 <= w / 2)
    assert.ok((feet - 88) * height / h >= top)
    assert.ok((feet + 16) * height / h <= bottom)
  }
  for (const { x, y, creature } of level.guards) {
    const feet = Math.round(cy + y * projection)
    const extent = creature.attacks[0].areaRadius
    assert.ok(cx + x >= extent && cx + x + extent <= w)
    assert.ok((feet - creature.appearance.height - 16) * height / h >= top)
    assert.ok((feet + extent * projection) * height / h <= bottom)
  }
}

test('open attack and spawn space, visible keeps, guards and bars on every screen', () => {
  for (const seed of seeds) {
    for (const number of [...Array.from({ length: 105 }, (_, i) => i + 1), 10001, Number.MAX_SAFE_INTEGER]) {
      const level = generateLevel(seed, number)
      checkLayout(level)
      for (const [width, height] of screens) checkScreen(level, width, height)
    }
  }
})

test('combined target HP rises, dips and reaches higher peaks until capped', () => {
  for (const seed of seeds) {
    let peak = 0
    const counts = new Set()
    const sizes = new Set()
    for (let first = 1; first <= 100; first += 5) {
      let previous = 0
      for (let n = first; n < first + 5; n++) {
        const level = generateLevel(seed, n)
        counts.add(level.buildings.length)
        sizes.add(level.width)
        const work = [...level.buildings, ...level.towers].reduce((sum, b) => sum + b.maxHp, 0)
          + level.guards.reduce((sum, g) => sum + g.creature.body.maxHp, 0)
        if (n === first && peak) assert.ok(work < 0.75 * peak)
        assert.ok(work > previous && work <= 4 * 1000 + 7 * 360 + 2 * bombard.maxHp)
        previous = work
      }
      if (first <= 21) assert.ok(previous > peak)
      peak = previous
    }
    assert.deepEqual(counts, new Set([1, 2, 3, 4]))
    assert.ok(sizes.size > 1)
  }
})
