import assert from 'node:assert/strict'
import test from 'node:test'
import { archer, guard, troop } from '../src/content/creatures.ts'
import { enclose, extent } from '../src/fort.ts'
import { generateLevel } from '../src/generation/level.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { crossingTicks, deathStride, eraserRadius, passOffset, passTicks, radius, stride, towerRadius } from '../src/world.ts'

const field = { ...generateLevel(42, 1), terrain: undefined, buildings: [{ x: 0, y: 0, material: 'wood', maxHp: 2400 }] }
const bow = archer.attacks[0]

test('changing the brush mid-stroke affects only new troops and archers stop behind infantry', () => {
  const horde = createHorde(field, 1)
  const stroke = createStroke(horde.spawn)
  stroke.sample({ type: 'down', x: -160, y: 0 })
  horde.select(troop.archer)
  stroke.sample({ type: 'move', x: -160, y: 10 })
  horde.select(troop.infantry)
  stroke.sample({ type: 'up', x: -160, y: 20 })
  for (let t = 0; t < 80; t++) horde.advance()
  const { count, data, hits } = horde.snapshot()
  assert.equal(count, 3)
  assert.deepEqual([data[5], data[stride + 5], data[2 * stride + 5]], [troop.infantry, troop.archer, troop.infantry])
  const distance = i => Math.hypot(data[i * stride], data[i * stride + 1]) - towerRadius - radius
  assert.ok(distance(1) <= bow.trigger && distance(1) > bow.trigger - archer.body.speed)
  assert.ok(distance(0) < 5 && distance(2) < 5)
  assert.ok(hits > 0)
})

test('a released arrow can win after its archer falls', () => {
  const towers = [{ x: 0, y: 0, material: 'wood', maxHp: 1 }]
  const horde = createHorde({ ...field, buildings: [], towers, abilities: new Set(['fireArrows']) }, 2)
  horde.select(troop.archer)
  horde.spawn({ x: 90, y: 0 })
  for (let t = 0; t <= bow.impactTick - bow.flightTicks; t++) horde.advance()
  const launch = horde.snapshot()
  assert.equal(launch.arrows.length, 1)
  assert.equal(launch.arrows[0].impact, launch.tick + bow.flightTicks)
  for (let t = 1; t < bow.flightTicks; t++) horde.advance()
  const before = horde.snapshot()
  assert.equal(before.count, 0)
  assert.equal(before.casualties, 1)
  assert.equal(before.hits, 0)
  horde.advance()
  assert.deepEqual(horde.snapshot().hp, [1])
  assert.deepEqual(horde.snapshot().burning, [60])
  assert.equal(horde.snapshot().arrows.length, 0)
  for (let t = 0; t < 10; t++) horde.advance()
  assert.ok(horde.cleared)
  assert.equal(horde.snapshot().hits, 1)
})

test('archers fire through the opening made by infantry', () => {
  const buildings = [{ x: 0, y: 0, material: 'wood', maxHp: 1 }]
  const fort = { ...enclose(buildings[0], 0, 0, 4), materials: { rampart: 'wood', gate: 'wood' } }
  const horde = createHorde({ ...field, buildings, fort, abilities: new Set(['fireArrows']) }, 3)
  for (const y of [-5, 5]) horde.spawn({ x: 101, y })
  horde.select(troop.archer)
  for (const y of [-10, 0, 10]) horde.spawn({ x: 110, y })
  for (let t = 0; t < 60 && !horde.snapshot().arrows.length; t++) horde.advance()
  const breached = horde.snapshot()
  assert.equal(breached.wallHp.filter(hp => !hp).length, 1)
  assert.equal(breached.hits, 4)
  assert.ok(breached.arrows.some(arrow => arrow.x > extent && arrow.target === 0))
  assert.deepEqual(breached.hp, [1])
  for (let t = 0; t < bow.ticks && !horde.cleared; t++) horde.advance()
  assert.ok(horde.cleared)
  assert.equal(horde.snapshot().hits, 5)
})

test('archers walk around intact walls until they can shoot through the gate', () => {
  const fort = enclose(field.buildings[0], 0, 0, 20)
  const horde = createHorde({ ...field, fort }, 4)
  horde.select(troop.archer)
  horde.spawn({ x: 110, y: 0 })
  let frame = horde.snapshot()
  for (let t = 0; t < 180 && !frame.arrows.length; t++) {
    horde.advance()
    frame = horde.snapshot()
  }
  assert.equal(frame.arrows.length, 1)
  assert.ok(frame.data[1] > 60)
  assert.ok(frame.wallHp.every(hp => hp === fort.maxHp))
})

test('archers back along the map edge to regain range without leaving the field', () => {
  const keep = { x: field.width / 2 - 72, y: 0, material: 'wood', maxHp: 1 }
  const horde = createHorde({ ...field, buildings: [keep], abilities: new Set(['fireArrows']) }, 7)
  horde.select(troop.archer)
  horde.spawn({ x: keep.x + towerRadius + radius + 10, y: 0 })
  for (let t = 0; t < 240 && !horde.cleared; t++) {
    horde.advance()
    const { data } = horde.snapshot()
    assert.ok(data[0] <= field.width / 2 - radius)
    if (data[4] >= 0) assert.ok(Math.hypot(data[0] - keep.x, data[1]) >= towerRadius + radius + bow.resumeRange)
  }
  assert.ok(horde.cleared)
})

test('a closing guard repeatedly interrupts shooting until the archer recovers a safe gap', () => {
  const guards = [{ x: 0, y: 0, creature: guard }]
  const horde = createHorde({ ...field, buildings: [], guards }, 5)
  horde.select(troop.archer)
  horde.spawn({ x: 80, y: 0 })
  let retreats = 0, recoveries = 0
  let previous = horde.snapshot()
  for (let t = 0; t < 260; t++) {
    horde.advance()
    const frame = horde.snapshot()
    const gap = frame.data[0] - frame.guards[0].x - guard.body.radius - radius
    if (frame.data[0] > previous.data[0]) {
      if (previous.data[4] >= 0) retreats++
      assert.equal(frame.data[4], -1)
      assert.ok(frame.arrows.length <= previous.arrows.length)
      assert.ok(Math.cos(frame.data[2]) < 0)
    }
    if (frame.data[4] >= 0) {
      assert.ok(gap >= bow.minRange && gap <= bow.trigger)
      if (recoveries < retreats) {
        assert.ok(gap >= bow.resumeRange)
        recoveries++
      }
    }
    previous = frame
  }
  assert.ok(recoveries >= 2)
  assert.ok(previous.hits >= 2)
})

const front = [119, 109.75, 100.5]
const rear = front.length * stride
const rearY = 128.25

function spawnRanks(horde) {
  horde.select(troop.archer)
  for (const y of [...front, rearY]) horde.spawn({ x: 0, y })
}

test('a rear archer runs through three firing ranks without interrupting their volley', () => {
  const horde = createHorde(field, 8)
  spawnRanks(horde)
  horde.advance()
  const { data } = horde.snapshot()
  const angle = data[rear + 2], distance = data[rear + 3]
  const duration = crossingTicks(distance)
  assert.ok(distance < 0 && duration > 1)
  const y = data[rear + 1]
  assert.ok(y < front[2] && y - towerRadius - radius >= bow.resumeRange)
  assert.ok(Math.abs(y + passOffset(angle, distance, 0, 1) - 128.25) < 0.001)
  assert.equal(passOffset(angle, distance, duration, 1), 0)

  for (let t = 0; t <= duration; t++) {
    const frame = horde.snapshot()
    for (let k = 0; k < front.length; k++) {
      assert.equal(frame.data[k * stride + 1], front[k])
      assert.equal(frame.data[k * stride + 4], (k + t) % bow.ticks)
    }
    assert.equal(frame.data[rear + 1], y)
    assert.equal(frame.data[rear + 4] >= 0, t === duration)
    horde.advance()
  }
  for (let t = 0; t < bow.impactTick; t++) horde.advance()
  const landed = horde.snapshot()
  assert.equal(landed.impacts.arrowStone, 4)
  assert.equal(landed.hits, 0)
  assert.equal(landed.hp[0], field.buildings[0].maxHp)
})

test('erasing a lone passing archer uses its visible position and selects it by its reserved rank', () => {
  for (const atEnd of [false, true]) {
    const horde = createHorde(field, 8)
    spawnRanks(horde)
    horde.advance()
    const { data } = horde.snapshot()
    const reservedY = data[rear + 1]
    assert.ok(data[rear + 3] < 0 && data[rear + 4] < -1)
    if (atEnd) {
      for (let age = 0; age < crossingTicks(data[rear + 3]); age++) horde.advance()
      assert.ok(horde.snapshot().data[rear + 4] >= 0)
    }
    horde.erase({ x: 0, y: front[2] - eraserRadius - 1 })
    const { count, erasures } = horde.snapshot()
    assert.equal(count, front.length)
    assert.equal(erasures.length, 1)
    assert.ok(Math.abs(erasures[0].y - (atEnd ? reservedY : rearY)) < 0.001)
  }
})

test('a bombard hit kills a passing archer at its visible position and damages its reserved position', () => {
  const bait = { x: 0, y: 70 }
  const towers = [{ x: 150, y: bait.y, maxHp: 1000 }]
  const horde = createHorde({ ...field, towers }, 8)
  horde.select(troop.archer)
  horde.spawn(bait)
  horde.advance()
  const [{ impact }] = horde.snapshot().shells
  horde.erase(bait)
  while (horde.snapshot().tick < impact - 3) horde.advance()
  spawnRanks(horde)
  horde.advance()
  horde.advance()
  const { data, tick } = horde.snapshot()
  const reservedY = data[rear + 1], distance = data[rear + 3]
  assert.equal(tick, impact - 1)
  assert.ok(distance < 0 && data[rear + 4] < -1)
  const age = impact + data[rear + 4] + 1
  const visibleY = rearY + (reservedY - rearY) * age / crossingTicks(distance)

  horde.advance()
  const after = horde.snapshot()
  assert.equal(after.casualties, 2)
  assert.deepEqual(after.damage.map(({ y }) => y), [reservedY, front[2]])
  assert.ok(Math.abs(after.deaths[1] - visibleY) < 0.001)
  assert.equal(after.deaths[deathStride + 1], front[2])
})

test('an archer waits for infantry in the middle of the ranks to clear the way', () => {
  const horde = createHorde(field, 9)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 119 })
  horde.select(troop.infantry)
  horde.spawn({ x: 0, y: 109.75 })
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 100.5 })
  horde.spawn({ x: 0, y: 128.25 })
  horde.advance()
  const { data } = horde.snapshot()
  assert.ok(data[3 * stride + 1] > data[1])
  assert.equal(data[3 * stride + 4], -1)
  for (let t = 0; t < 45; t++) horde.advance()
  const end = horde.snapshot()
  assert.ok(end.data[3 * stride + 4] >= 0)
  assert.ok(end.data[stride + 4] >= 0)
})

function spawnGateRush() {
  const fort = enclose(field.buildings[0], 0, 36, 100)
  const horde = createHorde({ ...field, fort }, 6)
  horde.select(troop.archer)
  for (const y of [103, 112.25]) {
    for (const x of [26.75, 36, 45.25]) horde.spawn({ x, y })
  }
  horde.select(troop.infantry)
  const stroke = createStroke(horde.spawn)
  stroke.sample({ type: 'down', x: -1, y: 150 })
  stroke.sample({ type: 'up', x: 73, y: 150 })
  return horde
}

test('erasing a passing pair starts both effects on their semicircles', () => {
  const horde = spawnGateRush()
  let started
  for (let t = 0; t < 300 && !started; t++) {
    horde.advance()
    const { data, tick } = horde.snapshot()
    if (data.some((value, i) => i % stride === 4 && value < -1)) started = tick
  }
  assert.ok(started !== undefined)
  horde.advance()
  horde.advance()
  const { data } = horde.snapshot()
  const pair = []
  for (let i = 0; i < data.length; i += stride) {
    if (data[i + 4] === -1 - started) pair.push(i)
  }
  assert.equal(pair.length, 2)
  horde.erase({ x: data[pair[0]], y: data[pair[0] + 1] })
  const { erasures } = horde.snapshot()
  for (const i of pair) {
    const { x, y } = erasures.find(({ facing }) => facing === data[i + 2])
    const expectedX = data[i] + passOffset(data[i + 2], data[i + 3], 2, 0)
    const expectedY = data[i + 1] + passOffset(data[i + 2], data[i + 3], 2, 1)
    assert.ok(Math.hypot(x - expectedX, y - expectedY) < 0.001)
  }
})

test('infantry pass two ranks of archers at a narrow gate without fighting during the exchange', () => {
  const horde = spawnGateRush()
  let firstPass, melee = false
  for (let t = 0; t < 300; t++) {
    horde.advance()
    const { data, tick, count } = horde.snapshot()
    assert.equal(count, 15)
    for (let i = 0; i < data.length; i += stride) {
      if (data[i + 5] === troop.infantry && data[i + 4] >= 0) melee = true
      for (let j = 0; j < i; j += stride) {
        assert.ok(Math.hypot(data[i] - data[j], data[i + 1] - data[j + 1]) >= 2 * radius)
      }
      if (!firstPass && data[i + 4] < -1) {
        const startX = data[i] + passOffset(data[i + 2], data[i + 3], 0, 0)
        const startY = data[i + 1] + passOffset(data[i + 2], data[i + 3], 0, 1)
        const partner = data.findIndex((v, k) => k % stride === 0 && Math.hypot(v - startX, data[k + 1] - startY) < 0.001)
        assert.ok(partner >= 0)
        assert.notEqual(data[i + 5], data[partner + 5])
        firstPass = { tick, pair: [i, partner] }
        for (const age of [0, passTicks / 2, passTicks]) {
          const points = firstPass.pair.map(k => [0, 1].map(axis =>
            data[k + axis] + passOffset(data[k + 2], data[k + 3], age, axis)))
          assert.ok(Math.hypot(points[0][0] - points[1][0], points[0][1] - points[1][1]) >= 2 * radius - 0.001)
        }
      }
    }
    if (firstPass && tick < firstPass.tick + passTicks) {
      for (const k of firstPass.pair) assert.ok(data[k + 4] < -1)
    }
  }
  assert.ok(firstPass)
  assert.ok(melee)
})
