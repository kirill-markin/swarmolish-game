import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { ground } from '../src/content/ground.ts'
import { armySlot, unit, unitCatalogs } from '../src/content/units.ts'
import { createArmyHorde, createHorde } from '../src/simulation/horde.ts'
import { obstruction, tile } from '../src/terrain.ts'
import { stride, troopSpacing } from '../src/world.ts'

const slot = armySlot('humans', unit.infantry)
const bow = armySlot('humans', unit.archer)
const peasant = armySlot('humans', unit.worker)
const knight = armySlot('humans', unit.fast)
const { radius, speed } = unitCatalogs.humans.bySlot.get(unit.infantry).body
const hut = { x: 210, y: 0, kind: 'hut', maxHp: 1000 }

function field(cells) {
  return {
    seed: 42, version: 30, number: 8, width: 64 * tile, height: 32 * tile, race: 'humans',
    roster: [unit.worker, slot, bow, peasant, knight], buildings: [hut], towers: [], guards: [], roaming: true, terrain: { cells, trail: [] },
  }
}

function march(cells) {
  const level = field(cells)
  const battle = createArmyHorde(level, 1)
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

function assertRanks({ count, data }, files, spacing) {
  const troops = Array.from({ length: count }, (_, k) => ({ x: data[k * stride], y: data[k * stride + 1] }))
  troops.sort((a, b) => a.x - b.x)
  for (let i = 0; i < count; i += files) {
    const row = troops.slice(i, i + files)
    assert.ok(row.at(-1).x - row[0].x < radius)
    if (i) assert.ok(Math.abs(row[0].x - troops[i - files].x - spacing) < 2)
    row.sort((a, b) => a.y - b.y)
    for (let j = 1; j < files; j++) assert.ok(Math.abs(row[j].y - row[j - 1].y - spacing) < 2)
  }
}

test('Shieldbearers from two strokes catch up and march in two ranks in a mixed army', () => {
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
  assertRanks(frame, 5, 32)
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
  assertRanks(frame, 5, 32)
})

test('friendly and enemy garrisons keep Shieldbearer ranks across a reload while Crushers swarm', () => {
  const arena = field(Array(64 * 32).fill(ground.grass))
  const rival = createArmyHorde({ ...arena, guards: [{ x: -180, y: 0, creature: settlementUnit('demons', unit.worker) }] }, 1)
  const neighbors = [{ military: rival.military, x: 330, y: 0 }]
  for (const race of ['humans', 'demons']) for (const friendly of [true, false]) {
    const creature = settlementUnit(race, unit.infantry)
    const guards = [-24, -8, 8, 24].map(y => ({ x: -250, y, creature }))
    const level = { ...arena, race, guards, town: friendly ? { id: 1, race, level: 2 } : undefined }
    const battle = createArmyHorde(level, 1)
    if (friendly) battle.connectNeighbors(neighbors)
    else assert.ok(battle.spawn({ x: 150, y: 0 }))
    battle.military.alert()
    for (let tick = 0; tick < 49; tick++) battle.advance()
    const saved = structuredClone(battle.save())
    assert.equal(saved.guards.formations?.groups.length ?? 0, race === 'humans' ? 1 : 0)
    const resumed = createArmyHorde(level, 2)
    resumed.restore(saved)
    if (friendly) resumed.connectNeighbors(neighbors)
    for (let tick = 0; tick < 50; tick++) {
      battle.advance()
      resumed.advance()
    }
    const row = resumed.snapshot().guards
    assert.deepEqual(row, battle.snapshot().guards)
    assert.ok(row.every(g => g.x > -150))
    const ys = row.map(g => g.y).sort((a, b) => a - b)
    if (race === 'humans') {
      for (let i = 1; i < ys.length; i++) assert.ok(Math.abs(ys[i] - ys[i - 1] - 32) < 2)
    } else assert.ok(ys.at(-1) - ys[0] < 48)
  }
})

test('Peasants keep a loose stagger as they spread out', () => {
  const peasants = createArmyHorde(field(Array(64 * 32).fill(ground.grass)), 1)
  peasants.select(peasant)
  for (const x of [-270, -284]) for (const y of [-9, 0, 9]) assert.ok(peasants.spawn({ x, y }))
  for (let t = 0; t < 100; t++) peasants.advance()
  const group = peasants.snapshot()
  assertRanks(group, 3, 20)
  assert.ok(Math.abs(group.data[0] - group.data[stride]) > 2)
})

test('Knights open a wide line and split for the charge', () => {
  const level = field(Array(64 * 32).fill(ground.grass))
  const knights = createArmyHorde({ ...level, unitRanks: { [knight]: 2 } }, 1)
  knights.select(knight)
  for (let j = 0; j < 4; j++) assert.ok(knights.spawn({ x: -270, y: (j - 1.5) * 19 }))
  for (let t = 0; t < 100; t++) knights.advance()
  assertRanks(knights.snapshot(), 4, 40)
  for (let t = 0; t < 40; t++) knights.advance()
  const { data } = knights.snapshot()
  assert.ok(Math.abs(data[1] - data[3 * stride + 1]) < 80)
  for (let i = 0; i < data.length; i += stride) assert.equal(data[i + 4], -1)
})

test('Medics trail allies and siege crews spread on the march without waiting for a squad', () => {
  for (const [id, interval] of [[unit.medic, 24], [unit.engineer, 48], [unit.flier, 56]]) {
    const level = field(Array(64 * 32).fill(ground.grass))
    const battle = createHorde({ ...level, roster: [unit.worker, unit.infantry, id], unitRanks: { [id]: 5 } }, 1, unitCatalogs.humans)
    if (id === unit.medic) {
      battle.select(unit.infantry)
      assert.ok(battle.spawn({ x: -180, y: 0 }))
    }
    battle.select(id)
    const step = 2 * unitCatalogs.humans.bySlot.get(id).body.radius + 1
    for (const side of [-1, 0, 1]) assert.ok(battle.spawn({ x: -270, y: side * step }))
    for (let t = 0; t < 110; t++) battle.advance()
    const { data } = battle.snapshot()
    const first = data.length - 3 * stride
    for (let i = first; i < data.length; i += stride) {
      if (id === unit.medic) assert.ok(data[i] < data[0])
      if (i > first) assert.ok(data[i + 1] - data[i - stride + 1] >= interval * .8)
    }
  }
})

test('Catapults queue at a narrow bridge and spread out again before firing', () => {
  const cells = Array.from({ length: 64 * 32 }, (_, i) =>
    Math.abs(i % 64 - 20.5) < 3 && Math.abs(Math.floor(i / 64) - 15.5) >= 2 ? ground.water : ground.grass)
  const id = unit.flier
  const battle = createHorde({ ...field(cells), roster: [unit.worker, id],
    unitRanks: { [id]: 5 }, buildings: [{ ...hut, x: 260, maxHp: 3000 }] }, 1, unitCatalogs.humans)
  battle.select(id)
  for (const y of [-27, 0, 27]) assert.ok(battle.spawn({ x: -270, y }))
  for (let t = 0; t < 450; t++) battle.advance()
  const { data } = battle.snapshot()
  assert.ok(Math.abs(data[1] - data[2 * stride + 1]) > 80)
  for (let i = 0; i < data.length; i += stride) {
    assert.ok(data[i] > -8 * tile)
    assert.ok(data[i + 4] >= 0)
  }
})

test('neighboring squads spread out from a dense Shieldbearer brush', () => {
  const battle = createArmyHorde(field(Array(64 * 32).fill(ground.grass)), 1)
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
    if (nearest >= 24) spaced++
  }
  assert.ok(spaced > count / 2)
})

test('both Archer ranks hold separate firing positions across a reload', () => {
  const level = field(Array(64 * 32).fill(ground.grass))
  const battle = createArmyHorde(level, 1)
  battle.select(bow)
  for (const x of [-270, -284]) {
    for (let j = 0; j < 4; j++) assert.ok(battle.spawn({ x, y: (j - 1.5) * 12 }))
    for (let tick = 0; tick < 6; tick++) battle.advance()
  }
  for (let tick = 0; tick < 100; tick++) battle.advance()
  assertRanks(battle.snapshot(), 4, 24)
  for (let tick = 0; tick < 140; tick++) battle.advance()
  const resumed = createArmyHorde(level, 2)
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
  assert.ok(xs[4] - xs[3] > 20)
})

test('packed Archer squads fan out so the rear squads can fire at the same building', () => {
  const level = field(Array(64 * 32).fill(ground.grass))
  const battle = createArmyHorde({ ...level, unitRanks: { [bow]: 5 } }, 1)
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
  while (frame.tick < 480 && width() < 64) frame = step()
  assert.ok(width() >= 64)
  for (let i = 0; i < frame.data.length; i += stride) assert.equal(frame.data[i + 4], -1)
  while (frame.tick < 480) frame = step()
  for (let i = 0; i < frame.count * stride; i += stride) assert.ok(frame.data[i] > 4 * tile + radius)
  assert.ok(frame.hp[0] < hut.maxHp)
})

test('a mid-march checkpoint preserves ranks through a recall and slot reuse', () => {
  const { battle, level, step } = march(Array(64 * 32).fill(ground.grass))
  let frame = step()
  while (frame.tick < 49) frame = step()
  const resumed = createArmyHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  for (const army of [battle, resumed]) {
    army.advance()
    const { data } = army.snapshot()
    const position = { x: data[0], y: data[1] }
    assert.ok(army.erase(position))
    assert.ok(army.count > 4 && army.count < 10)
    army.select(slot)
    assert.ok(army.spawn(position))
    for (let t = 0; t < 40; t++) army.advance()
  }
  assert.deepEqual(resumed.save(), battle.save())
})
