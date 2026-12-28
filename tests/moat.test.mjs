import assert from 'node:assert/strict'
import test from 'node:test'
import { guard, resolveGuard, troop } from '../src/content/creatures.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { crossesWater, enclose, extent, moatGeometry, outerBank, overlapsWater, span } from '../src/fort.ts'
import { baseRanks } from '../src/progression.ts'
import { passOffset } from '../src/rendering/soldier.ts'
import { reserveTicks } from '../src/simulation/guards.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { crossingTicks, radius, stride } from '../src/world.ts'

const keep = { x: 0, y: 0, maxHp: 1 }

function field(moat, gate) {
  return {
    width: 640, height: 600, buildings: [keep], towers: [], guards: [],
    fort: { ...enclose(keep, 0, gate, 4), moat },
  }
}

function checkGround(level, frame) {
  const moat = moatGeometry(level.fort, level.buildings[level.fort.keep])
  const { data } = frame
  for (let i = 0; i < data.length; i += stride) {
    const x = data[i], y = data[i + 1]
    assert.ok(!overlapsWater(moat, x, y, radius))
    if (data[i + 4] !== -1 - frame.tick) continue
    const distance = data[i + 3], angle = data[i + 2]
    for (let age = 0; age <= crossingTicks(distance); age += 0.25) {
      assert.ok(!overlapsWater(moat, x + passOffset(angle, distance, age, 0),
        y + passOffset(angle, distance, age, 1), radius))
    }
  }
  for (const [i, g] of frame.guards.entries()) {
    assert.ok(!overlapsWater(moat, g.x, g.y, level.guards[i].creature.body.radius))
  }
}

test('the bridge admits only whole footprints', () => {
  const center = { x: -145, y: 73, maxHp: 1 }
  const fort = { ...enclose(center, 0, -span, 1), moat: 'full' }
  const level = { ...field('full', -span), buildings: [center], fort }
  const horde = createHorde(level, 1)
  const { x, y } = fort.gate
  for (const sign of [-1, 1]) {
    const edge = x + sign * (span / 2 - radius)
    horde.spawn({ x: edge + sign * 0.25, y: y + 20 })
    horde.spawn({ x: edge + sign, y: center.y + outerBank + radius - 0.25 })
    horde.spawn({ x: center.x + sign * (outerBank + radius - 0.25), y: center.y })
    horde.spawn({ x: center.x + sign * outerBank, y: center.y - outerBank })
    assert.equal(horde.snapshot().count, sign === -1 ? 0 : 1)
    horde.spawn({ x: edge, y: y + 20 })
  }
  assert.equal(horde.snapshot().count, 2)
})

test('a diagonal step between dry endpoints must clear the bridge corner', () => {
  const moat = moatGeometry(field('full', span).fort, keep)
  const x = moat.bridge.right - radius, y = moat.bridge.bottom + radius
  assert.ok(!overlapsWater(moat, x + 1, y + 0.25, radius))
  assert.ok(!overlapsWater(moat, x - 0.25, y - 1, radius))
  assert.ok(crossesWater(moat, x + 1, y + 0.25, x - 0.25, y - 1, radius))
  assert.ok(!crossesWater(moat, x + 0.25, y + 1, x - 1, y - 0.25, radius))
})

test('infantry turn both bridge corners, enter and leave after collapse to reach the next keep', () => {
  for (const gate of [-span, span]) {
    const level = field('full', gate)
    level.buildings.push({ x: 0, y: -235, maxHp: 1 })
    const horde = createHorde({ ...level, upgrades: { ...baseRanks, march: 5 } }, 1)
    horde.spawn({ x: -Math.sign(gate) * 125, y: 0 })
    let entered = false, exited = false
    for (let t = 0; t < 450 && !horde.cleared; t++) {
      horde.advance()
      const frame = horde.snapshot()
      checkGround(level, frame)
      const [x, y] = frame.data
      if (frame.hp[0]) assert.ok(frame.wallHp.every(hp => hp === level.fort.maxHp))
      if (Math.abs(x) < outerBank && y > 100 && y < 116) {
        assert.ok(Math.abs(x - gate) <= span / 2 - radius)
        if (frame.hp[0]) entered = true
        else exited = true
      }
    }
    assert.ok(entered && exited && horde.cleared)
    assert.equal(horde.snapshot().hits, 2)
  }
})

test('a peasant exits a captured fort to attack a keep beyond the fort flow field', () => {
  const level = { ...field('full', span), height: 720, playerRace: 'humans' }
  level.buildings.push({ x: 0, y: -300, maxHp: 1 })
  const horde = createHorde(level, 1)
  horde.select(unit.worker)
  horde.spawn({ x: span, y: 160 })
  const moat = moatGeometry(level.fort, keep)
  const size = unitFor('humans', unit.worker).body.radius
  let exited = false
  for (let t = 0; t < 450 && !horde.cleared; t++) {
    horde.advance()
    const frame = horde.snapshot()
    const [x, y] = frame.data
    assert.ok(!overlapsWater(moat, x, y, size))
    if (!frame.hp[0] && y > 100 && y < outerBank && Math.abs(x - span) < span / 2) exited = true
  }
  assert.ok(exited)
  assert.deepEqual(horde.snapshot().hp, [0, 0])
})

test('infantry automatically breach a dry flank while the opposite bank stays flooded', () => {
  for (const side of [-1, 1]) {
    const level = field(side < 0 ? 'left' : 'right', -side * span)
    level.buildings = [{ ...keep, maxHp: 20 }]
    const horde = createHorde(level, 1)
    horde.spawn({ x: side * 180, y: 0 })
    for (let t = 0; t < 12; t++) horde.advance()
    horde.spawn({ x: side * 101, y: 0 })
    horde.spawn({ x: -side * 101, y: 0 })
    assert.equal(horde.snapshot().count, 2)
    let diverted = false
    for (let t = 0; t < 200 && !horde.cleared; t++) {
      horde.advance()
      const frame = horde.snapshot()
      checkGround(level, frame)
      if (Math.abs(frame.data[0] - side * extent) < 2) {
        assert.ok(Math.abs(frame.data[1]) <= span / 2 - radius)
        assert.equal(frame.wallHp.filter(h => !h).length, 1)
        diverted = true
      }
    }
    assert.ok(diverted && horde.cleared)
  }
})

test('infantry approaching a flooded corner reach the keep without hitting wet walls', () => {
  for (const side of [-1, 1]) {
    const level = field(side < 0 ? 'left' : 'right', -side * span)
    const horde = createHorde(level, 1)
    horde.spawn({ x: side * 160, y: -125 })
    for (let t = 0; t < 300 && !horde.cleared; t++) {
      horde.advance()
      const frame = horde.snapshot()
      checkGround(level, frame)
      if (frame.hp[0]) level.fort.walls.forEach((wall, i) => {
        if (!wall.vertical || wall.x !== side * extent) assert.equal(frame.wallHp[i], level.fort.maxHp)
      })
    }
    assert.ok(horde.cleared)
  }
})

test('a longbow shoots across water through the gate, only dry ground unlocks when the keep falls', () => {
  const level = field('full', span)
  level.buildings.push({ x: 245, y: 0, maxHp: 16 })
  const horde = createHorde({ ...level, upgrades: { ...baseRanks, longbows: 3 } }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: 60, y: 126 })
  let fired = false
  for (let t = 0; t < 120 && horde.snapshot().hp[0]; t++) {
    horde.advance()
    const frame = horde.snapshot()
    if (!frame.hp[0]) break
    assert.deepEqual([...frame.data.slice(0, 2)], [60, 126])
    assert.ok(frame.wallHp.every(hp => hp === level.fort.maxHp))
    if (frame.arrows.length) {
      const { x, y, toX, toY, target } = frame.arrows[0]
      assert.equal(target, 0)
      assert.ok(crossesWater(moatGeometry(level.fort, keep), x, y, toX, toY, 0))
      fired = true
      horde.spawn({ x: -68, y: 0 })
      horde.spawn({ x: -106, y: 0 })
      assert.equal(horde.snapshot().count, 1)
    }
  }
  assert.ok(fired)
  assert.equal(horde.snapshot().hp[0], 0)
  horde.spawn({ x: -106, y: 0 })
  assert.equal(horde.snapshot().count, 1)
  horde.spawn({ x: -68, y: 0 })
  horde.spawn({ x: 0, y: 0 })
  assert.equal(horde.snapshot().count, 3)
  for (let t = 0; t < 500 && !horde.cleared; t++) {
    horde.advance()
    checkGround(level, horde.snapshot())
  }
  assert.ok(horde.cleared)
})

test('an archer backed against the moat retreats along the bank to regain bow range', () => {
  const level = field('full', span)
  level.buildings.push({ x: 195, y: 91, maxHp: 1 })
  const horde = createHorde(level, 1)
  horde.select(troop.archer)
  horde.spawn({ x: outerBank + radius, y: 91 })
  for (let t = 0; t < 180 && horde.snapshot().hp[1]; t++) {
    horde.advance()
    checkGround(level, horde.snapshot())
  }
  assert.deepEqual(horde.snapshot().hp, [1, 0])
})

test('guards need a dry post and cannot cut across water while pursuing troops', () => {
  const level = field('full', span)
  level.guards.push({ x: 64, y: 116, creature: guard })
  assert.throws(() => createHorde(level, 1), /Guard 0.*moat/)
  level.guards[0] = { x: 64, y: 134, creature: resolveGuard(1, 1, 29) }
  const horde = createHorde(level, 1)
  horde.spawn({ x: span, y: 100 })
  let moved = false
  for (let t = 0; t < 300 && !horde.cleared; t++) {
    horde.advance()
    const frame = horde.snapshot()
    checkGround(level, frame)
    if (frame.guards[0].x < 60) moved = true
  }
  assert.ok(moved && horde.cleared)
})

test('a recruit marches around the moat to its post by the bridge', () => {
  const level = field('full', span)
  level.towers.push({ x: -160, y: 150, maxHp: 100, kind: 'barracks' })
  const post = { x: 64, y: 134, creature: resolveGuard(1, 1, 29), reserveFor: 0 }
  level.guards.push(post)
  const horde = createHorde(level, 1)
  for (let t = 0; t < reserveTicks + 400; t++) {
    horde.advance()
    const { x, y } = horde.snapshot().guards[0]
    assert.ok(!overlapsWater(moatGeometry(level.fort, keep), x, y, guard.body.radius))
  }
  const [posted] = horde.snapshot().guards
  assert.deepEqual([posted.x, posted.y], [post.x, post.y])
})

test('swapping through packed archer ranks keeps both semicircles on the bridge', () => {
  const level = field('full', -span)
  level.buildings = [{ ...keep, maxHp: 100 }]
  const horde = createHorde(level, 1)
  horde.select(troop.archer)
  for (const y of [103, 112.25]) {
    for (const dx of [-9.25, 0, 9.25]) horde.spawn({ x: -span + dx, y })
  }
  horde.select(troop.infantry)
  for (let dx = -37; dx <= 37; dx += 9.25) horde.spawn({ x: -span + dx, y: 150 })
  let swap = false, melee = false
  for (let t = 0; t < 250; t++) {
    horde.advance()
    const frame = horde.snapshot()
    checkGround(level, frame)
    for (let i = 6 * stride; i < frame.data.length; i += stride) {
      if (frame.data[i + 4] < -1) swap = true
      if (frame.data[i + 4] >= 0) melee = true
    }
  }
  assert.ok(swap && melee)
})
