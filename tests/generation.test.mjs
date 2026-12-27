import assert from 'node:assert/strict'
import test from 'node:test'
import { generateLevel } from '../src/generation/level.ts'
import { levelViewport, projection, radius, towerRadius } from '../src/world.ts'

const seeds = [0, 1, 42, 0x12345678, 0xffffffff]
const screens = [[1440, 900], [1280, 720], [681, 481], [375, 812], [320, 568], [640, 320]]
const hits = level => level.buildings.reduce((total, b) => total + b.maxHp, 0)

test('a short opening stroke, then two targets', () => {
  for (const seed of seeds) {
    const first = generateLevel(seed, 1)
    assert.deepEqual(first.buildings, [{ x: 0, y: 0, maxHp: 12 }])
    const second = generateLevel(seed, 2)
    assert.equal(second.buildings.length, 2)
    assert.ok(hits(second) > hits(first))
  }
})

test('replay depends only on run seed and level, including after resizing', () => {
  const level = generateLevel(42, 25)
  const saved = JSON.parse(JSON.stringify(level))
  assert.equal(saved.seed, 42)
  assert.equal(saved.number, 25)
  assert.equal(saved.version, 1)
  for (const [w, h] of screens) levelViewport(w, h, level)
  assert.deepEqual(level, saved)
  assert.notDeepEqual(generateLevel(43, 25).buildings, saved.buildings)
  assert.notDeepEqual(generateLevel(42, 26).buildings, saved.buildings)
  assert.deepEqual(generateLevel(42, 25), saved)
  for (const n of [0, -1, 2.5, NaN, Infinity, 2 ** 53]) assert.throws(() => generateLevel(0, n), RangeError)
  for (const seed of [-1, 2 ** 32, 0.1, NaN]) assert.throws(() => generateLevel(seed, 1), RangeError)
})

function checkLayout(level) {
  const { width, height, buildings } = level
  assert.ok(buildings.length >= 1 && buildings.length <= 4)
  const clearance = towerRadius + 6 * radius
  for (const [i, b] of buildings.entries()) {
    assert.ok(Number.isSafeInteger(b.maxHp) && b.maxHp > 0)
    assert.ok(Math.abs(b.x) + clearance <= width / 2)
    assert.ok(Math.abs(b.y) + clearance <= height / 2)
    for (const other of buildings.slice(0, i)) {
      const dx = Math.abs(other.x - b.x)
      const dy = Math.abs(other.y - b.y)
      assert.ok(Math.hypot(dx, dy) >= 2 * clearance)
      assert.ok(dx >= 144 || dy * projection >= 152 + 16)
    }
  }
}

function checkScreen(level, width, height) {
  const { w, h, cx, cy } = levelViewport(width, height, level)
  assert.ok(cx >= level.width / 2 && cx + level.width / 2 <= w)
  assert.ok(cy >= level.height * projection / 2 && cy + level.height * projection / 2 <= h)
  const compact = width <= 680 || height <= 480
  for (const b of level.buildings) {
    const x = Math.round(cx + b.x)
    const y = Math.round(cy + b.y * projection)
    assert.ok(x >= 72 && x + 72 <= w)
    assert.ok((y - 115 - 16) * height / h >= (compact ? 72 : 120))
    assert.ok((y + 37) * height / h <= height * 0.95 - (compact ? 50 : 72))
  }
}

test('open attack and spawn space, visible keeps and bars on every screen', () => {
  for (const seed of seeds) {
    for (const number of [...Array.from({ length: 105 }, (_, i) => i + 1), 10001, Number.MAX_SAFE_INTEGER]) {
      const level = generateLevel(seed, number)
      checkLayout(level)
      for (const [width, height] of screens) checkScreen(level, width, height)
    }
  }
})

test('actual demolition work rises, dips and reaches higher peaks while staying bounded', () => {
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
        const work = hits(level)
        if (n === first && peak) assert.ok(work < peak)
        assert.ok(work > previous && work <= 180)
        previous = work
      }
      assert.ok(previous > peak)
      peak = previous
    }
    assert.deepEqual(counts, new Set([1, 2, 3, 4]))
    assert.ok(sizes.size > 1)
  }
})
