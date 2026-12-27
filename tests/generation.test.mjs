import assert from 'node:assert/strict'
import test from 'node:test'
import { bombard } from '../src/content/bombard.ts'
import { infantry } from '../src/content/creatures.ts'
import { moatGeometry } from '../src/fort.ts'
import { generateLevel } from '../src/generation/level.ts'
import { reserveTicks } from '../src/simulation/guards.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { supportingTower } from '../src/simulation/support.ts'
import { isVictory, levelViewport, projection, radius, towerRadius } from '../src/world.ts'

const seeds = [0, 1, 42, 0x12345678, 0xffffffff]
const screens = [[1440, 900], [1280, 720], [681, 481], [375, 812], [320, 568], [640, 320], [320, 180]]

test('the opening isolates each new defense before combining them at the peaks', () => {
  for (const seed of seeds) {
    const first = generateLevel(seed, 1)
    assert.deepEqual(first.buildings, [{ x: 0, y: 0, maxHp: 600 }])
    const levels = Array.from({ length: 10 }, (_, i) => generateLevel(seed, i + 1))
    assert.deepEqual(levels.slice(0, 6).map(l => [l.buildings.length, l.guards.length, !!l.fort]), [
      [1, 0, false], [1, 1, false], [1, 1, true], [2, 0, false], [3, 5, true], [2, 1, false],
    ])
    const kinds = levels.map(l => l.towers.map(t => t.kind ?? 'bombard'))
    assert.deepEqual(kinds.slice(0, 9), [[], [], [], ['bombard'], ['bombard'], [], [], ['barracks'], ['bombard', 'workshop']])
    assert.ok(levels.slice(0, 6).every(l => !l.fort?.moat))
    assert.ok(['left', 'right'].includes(levels[6].fort.moat))
    assert.equal(levels[9].fort.moat, 'full')
    assert.ok(kinds[9].includes('bombard') && kinds[9].includes('arsenal'))
    assert.ok(kinds[9].includes('barracks') || kinds[9].includes('workshop'))
  }
})

test('generated bridges and dry flanks accept infantry, and barracks can deploy on empty ground', () => {
  for (const seed of seeds) {
    for (const n of [7, 8, 10, 25]) {
      const level = generateLevel(seed, n)
      const battle = createHorde(level, n)
      const { fort } = level
      if (fort?.moat) {
        const keep = level.buildings[fort.keep]
        const { bridge } = moatGeometry(fort, keep)
        battle.spawn({ x: (bridge.left + bridge.right) / 2, y: (bridge.top + bridge.bottom) / 2 })
        assert.equal(battle.snapshot().count, 1)
        battle.spawn({ x: keep.x - 110, y: keep.y })
        assert.equal(battle.snapshot().count, fort.moat === 'left' ? 2 : 1)
        battle.spawn({ x: keep.x + 110, y: keep.y })
        assert.equal(battle.snapshot().count, fort.moat === 'full' ? 1 : 2)
      }
      if (!level.towers.some(t => t.kind === 'barracks')) continue
      const idle = createHorde(level, n)
      for (let t = 0; t < reserveTicks; t++) idle.advance()
      const frame = idle.snapshot()
      for (const [i, home] of level.guards.entries()) {
        if (home.reserveFor !== undefined) assert.equal(frame.guards[i].spawnedAt, reserveTicks)
      }
    }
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
  assert.equal(saved.version, 5)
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
  const { width, height, buildings, towers, guards } = level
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
  const hp = [...buildings, ...towers].map(b => b.maxHp)
  for (const [i, { kind }] of towers.entries()) {
    if (kind === 'barracks') assert.equal(guards.filter(g => g.reserveFor === i).length, 1)
    if (kind === 'workshop') assert.ok(buildings.some(b => supportingTower(level, hp, kind, b) === i))
    if (kind === 'arsenal') assert.ok(guards.some(g => g.reserveFor === undefined && supportingTower(level, hp, kind, g) === i))
  }
  assert.ok(guards.length <= 7 && guards.length <= 2 * buildings.length)
  for (const [i, { x, y, creature, reserveFor }] of guards.entries()) {
    const { body, behavior, attacks: [strike] } = creature
    assert.ok(Number.isSafeInteger(body.maxHp) && body.maxHp >= 280 && body.maxHp <= 360)
    assert.ok(strike.damage >= infantry.body.maxHp && strike.damage <= 30)
    assert.ok(2 * strike.areaRadius >= body.radius + radius + strike.trigger && strike.areaRadius <= 32)
    const distances = buildings.map(b => Math.hypot(b.x - x, b.y - y))
    const gate = level.fort?.gate
    const toGate = gate ? Math.hypot(x - gate.x, y - gate.y) : Infinity
    if (reserveFor === undefined) assert.ok(Math.min(...distances, toGate) <= behavior.aggro)
    else {
      const barracks = towers[reserveFor]
      assert.equal(barracks.kind, 'barracks')
      assert.ok(Math.hypot(x - barracks.x, y - barracks.y) <= behavior.aggro)
    }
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
    const extent = 2 * creature.attacks[0].areaRadius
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

test('target HP including one deployment rises, dips and reaches higher peaks until capped', () => {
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
        assert.ok(work > previous && work <= 4 * 1000 + 7 * 360 + 4 * bombard.maxHp)
        previous = work
      }
      if (first <= 21) assert.ok(previous > peak)
      peak = previous
    }
    assert.deepEqual(counts, new Set([1, 2, 3, 4]))
    assert.ok(sizes.size > 1)
  }
})

test('late maps vary moat coverage and support combinations at the same difficulty', () => {
  const moats = new Set(), combinations = new Set()
  for (let seed = 0; seed < 100; seed++) {
    const { fort, towers } = generateLevel(seed, 100)
    moats.add(fort?.moat)
    combinations.add(towers.filter(t => t.kind).map(t => t.kind).sort().join())
  }
  assert.deepEqual(moats, new Set([undefined, 'full', 'left', 'right']))
  assert.ok(combinations.size >= 3)
})
