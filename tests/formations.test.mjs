import assert from 'node:assert/strict'
import test from 'node:test'
import { ground } from '../src/content/ground.ts'
import { armySlot, unit, unitCatalogs } from '../src/content/units.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { obstruction, tile } from '../src/terrain.ts'
import { stride, troopSpacing } from '../src/world.ts'

const slot = armySlot('demons', 'humans', unit.infantry)
const bow = armySlot('demons', 'humans', unit.archer)
const { radius, speed } = unitCatalogs.humans.bySlot.get(unit.infantry).body
const hut = { x: 210, y: 0, kind: 'hut', maxHp: 1000 }

function field(cells) {
  return {
    seed: 42, version: 30, number: 8, width: 64 * tile, height: 32 * tile, race: 'humans', playerRace: 'demons',
    roster: [unit.worker, slot, bow], buildings: [hut], towers: [], guards: [], roaming: true, terrain: { cells, trail: [] },
  }
}

function march(cells) {
  const level = field(cells)
  const battle = createHorde(level, 1)
  battle.select(slot)
  for (let j = -2; j <= 2; j++) assert.ok(battle.spawn({ x: -270, y: 13 * j }))
  for (let t = 0; t < 8; t++) battle.advance()
  for (let j = -2; j <= 2; j++) assert.ok(battle.spawn({ x: -284, y: 13 * j }))

  function step() {
    battle.advance()
    const frame = battle.snapshot()
    assert.equal(frame.count, 10)
    const { data } = frame
    for (let i = 0; i < frame.count * stride; i += stride) {
      const x = data[i], y = data[i + 1]
      assert.equal(obstruction(level, x, y, radius), undefined)
      for (let j = 0; j < i; j += stride) {
        assert.ok(Math.hypot(x - data[j], y - data[j + 1]) >= radius * 2 - 0.001)
      }
    }
    return frame
  }
  return { battle, level, step }
}

function assertShieldRanks(frame) {
  const xs = Array.from({ length: frame.count }, (_, i) => frame.data[i * stride]).sort((a, b) => a - b)
  assert.ok(xs[4] - xs[0] < radius && xs[9] - xs[5] < radius)
  assert.ok(xs[5] - xs[4] > 13 && xs[9] - xs[0] < radius * 4.5)
}

test('Shieldbearers from two strokes catch up and march in two ranks in a demon army', () => {
  const { step } = march(Array(64 * 32).fill(ground.grass))
  let frame = step(), fastest = 0
  while (frame.tick < 80) {
    const previous = frame.data
    frame = step()
    for (let i = 5 * stride; i < frame.count * stride; i += stride) {
      fastest = Math.max(fastest, Math.hypot(frame.data[i] - previous[i], frame.data[i + 1] - previous[i + 1]))
    }
  }
  assert.ok(fastest > speed * 1.03 && fastest <= speed * 1.18 + 0.001)
  assertShieldRanks(frame)
  const poses = new Set()
  while (frame.tick < 100) {
    frame = step()
    const pose = Math.floor(frame.data[3] / 3)
    assert.ok(pose >= 0)
    for (let i = 0; i < frame.data.length; i += stride) assert.equal(Math.floor(frame.data[i + 3] / 3), pose)
    poses.add(pose)
  }
  assert.equal(poses.size, 4)
  while (frame.tick < 290) frame = step()
  assert.ok(hut.x - frame.data[0] < 80)
  assertShieldRanks(frame)
})

test('neighboring squads spread out from a dense Shieldbearer brush', () => {
  const battle = createHorde(field(Array(64 * 32).fill(ground.grass)), 1)
  battle.select(slot)
  for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) {
    assert.ok(battle.spawn({ x: -270 - i * troopSpacing, y: (j - 3.5) * troopSpacing }))
  }
  for (let tick = 0; tick < 120; tick++) battle.advance()
  const { data, count } = battle.snapshot()
  let spaced = 0
  for (let i = 0; i < data.length; i += stride) {
    let nearest = Infinity
    for (let j = 0; j < data.length; j += stride) {
      if (j !== i) nearest = Math.min(nearest, Math.hypot(data[i] - data[j], data[i + 1] - data[j + 1]))
    }
    if (nearest >= 13) spaced++
  }
  assert.ok(spaced > count / 2)
})

test('both Archer ranks hold separate firing positions across a reload', () => {
  const level = field(Array(64 * 32).fill(ground.grass))
  const battle = createHorde(level, 1)
  battle.select(bow)
  for (const x of [-270, -284]) {
    for (let j = 0; j < 4; j++) assert.ok(battle.spawn({ x, y: (j - 1.5) * 12 }))
    for (let tick = 0; tick < 6; tick++) battle.advance()
  }
  for (let tick = 0; tick < 240; tick++) battle.advance()
  const resumed = createHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  const positions = new Map()
  for (let tick = 0; tick < 80; tick++) {
    battle.advance()
    resumed.advance()
    for (const { x, y } of resumed.snapshot().arrows) positions.set(`${x},${y}`, x)
  }
  assert.deepEqual(resumed.save(), battle.save())
  const xs = [...positions.values()].sort((a, b) => a - b)
  assert.equal(xs.length, 8)
  assert.ok(xs[3] - xs[0] < radius && xs[7] - xs[4] < radius)
  assert.ok(xs[4] - xs[3] > 12)
})

test('packed Archer squads fan out so the rear squads can fire at the same building', () => {
  const level = field(Array(64 * 32).fill(ground.grass))
  const battle = createHorde({ ...level, unitRanks: { [bow]: 5 } }, 1)
  battle.select(bow)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) {
    assert.ok(battle.spawn({ x: -270 - i * troopSpacing, y: (j - 3.5) * troopSpacing }))
  }
  for (let tick = 0; tick < 500; tick++) battle.advance()
  const { data } = battle.snapshot()
  const firing = []
  for (let i = 0; i < data.length; i += stride) if (data[i + 4] >= 0) firing.push(data[i + 1])
  assert.ok(firing.length >= 30)
  assert.ok(Math.max(...firing) - Math.min(...firing) > 16 * troopSpacing)
})

test('Shieldbearers narrow into two files, widen after the bridge and attack the hut', () => {
  const cells = Array.from({ length: 64 * 32 }, (_, i) =>
    Math.abs(i % 64 - 31.5) < 4 && Math.abs(Math.floor(i / 64) - 15.5) >= 1 ? ground.water : ground.grass)
  const { step } = march(cells)
  let frame = step()
  const width = () => {
    const ys = Array.from({ length: frame.count }, (_, k) => frame.data[k * stride + 1])
    return Math.max(...ys) - Math.min(...ys)
  }
  while (frame.tick < 190) frame = step()
  assert.ok(width() >= 2 * radius && width() <= 2 * tile - 2 * radius)
  while (frame.tick < 284) frame = step()
  assert.ok(width() > 4 * radius * 2)
  while (frame.tick < 480) frame = step()
  for (let i = 0; i < frame.count * stride; i += stride) assert.ok(frame.data[i] > 4 * tile + radius)
  assert.ok(frame.hp[0] < hut.maxHp)
})

test('a mid-march checkpoint preserves ranks through a recall and slot reuse', () => {
  const { battle, level, step } = march(Array(64 * 32).fill(ground.grass))
  let frame = step()
  while (frame.tick < 49) frame = step()
  const resumed = createHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  for (const army of [battle, resumed]) {
    army.advance()
    const { data } = army.snapshot()
    assert.ok(army.erase({ x: data[0] + 30, y: data[1] }))
    assert.ok(army.count > 4 && army.count < 10)
    army.select(slot)
    assert.ok(army.spawn({ x: data[0] - 33, y: data[1] }))
    for (let t = 0; t < 40; t++) army.advance()
  }
  assert.deepEqual(resumed.save(), battle.save())
})
