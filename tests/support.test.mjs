import assert from 'node:assert/strict'
import test from 'node:test'
import { guard, resolveGuard, troop } from '../src/content/creatures.ts'
import { reserveTicks } from '../src/simulation/guards.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { repairInterval, supportRange } from '../src/simulation/support.ts'
import { isVictory, radius } from '../src/world.ts'

const field = { seed: 1, version: 4, number: 8, width: 640, height: 440, buildings: [], towers: [], guards: [] }
const barracks = { kind: 'barracks', x: 0, y: 0, maxHp: 1 }
const reserve = { x: 90, y: 0, creature: resolveGuard(1, 25, 29), reserveFor: 0 }
const camp = { ...field, towers: [barracks], guards: [reserve] }

function advance(horde, ticks) {
  for (let t = 0; t < ticks; t++) horde.advance()
  return horde.snapshot()
}

test('only the bombard fires and it keeps its tower index among support sites', () => {
  const towers = [
    { ...barracks, x: -160 }, { x: -70, y: 0, maxHp: 10, kind: 'workshop' },
    { x: 70, y: 0, maxHp: 10 }, { x: 160, y: 0, maxHp: 10, kind: 'arsenal' },
  ]
  const horde = createHorde({ ...camp, towers, guards: [{ ...reserve, x: -230 }] }, 1)
  for (const t of towers) horde.spawn({ x: t.x + 25, y: 0 })
  horde.spawn({ x: 0, y: 0 })
  const frame = advance(horde, 1)
  assert.equal(frame.count, 1)
  assert.deepEqual(frame.shells.map(shot => shot.tower), [2])
})

test('demolishing barracks on deployment tick cancels the reserve, but a deployed guard must fall', () => {
  const horde = createHorde(camp, 1)
  advance(horde, reserveTicks - 8)
  horde.spawn({ x: -27, y: 0 })
  const empty = advance(horde, 8)
  assert.equal(empty.tick, reserveTicks)
  assert.equal(empty.guards[0].spawnedAt, 0)
  assert.ok(isVictory(empty) && horde.cleared)

  const replay = createHorde(camp, 2)
  assert.equal(advance(replay, reserveTicks - 1).guards[0].hp, 0)
  const deployed = advance(replay, 1)
  assert.equal(deployed.guards[0].spawnedAt, reserveTicks)
  replay.spawn({ x: -27, y: 0 })
  const ruins = advance(replay, 8)
  assert.deepEqual(ruins.hp, [0])
  assert.equal(ruins.guards[0].hp, 1)
  assert.ok(!isVictory(ruins) && !replay.cleared)
  const end = advance(replay, 100)
  assert.ok(replay.cleared && isVictory(end))
  assert.equal(end.hits, 2)
  assert.equal(deployed.guards[0].hp, 1)
})

test('an occupied post delays deployment and a fallen guard reuses the same slot after training', () => {
  const horde = createHorde({ ...camp, towers: [{ ...barracks, maxHp: 100 }] }, 3)
  advance(horde, reserveTicks - 1)
  horde.spawn(reserve)
  const waiting = advance(horde, 1)
  assert.equal(waiting.count, 1)
  assert.equal(waiting.guards[0].hp, 0)
  const first = advance(horde, 7)
  const g = first.guards[0]
  assert.equal(g.spawnedAt, first.tick)
  assert.ok(Math.abs(g.x - first.data[0]) >= guard.body.radius + radius)
  let killed = first
  for (let t = 0; t < 20 && killed.guards[0].hp; t++) killed = advance(horde, 1)
  assert.equal(killed.guards[0].hp, 0)
  assert.equal(advance(horde, reserveTicks - 1).guards[0].hp, 0)
  const next = advance(horde, 1)
  assert.deepEqual(next.guards, [{ ...g, spawnedAt: next.tick }])
  assert.equal(advance(horde, reserveTicks * 2).guards.length, 1)
})

test('simultaneous deployments respect guard footprints', () => {
  const towers = [barracks, { ...barracks, x: 180 }]
  const guards = [reserve, { ...reserve, x: 110, reserveFor: 1 }]
  const horde = createHorde({ ...field, towers, guards }, 4)
  assert.deepEqual(advance(horde, reserveTicks).guards.map(g => g.hp), [1, 0])
})

test('each barracks needs exactly one reserve slot', () => {
  assert.throws(() => createHorde({ ...camp, guards: [reserve, reserve] }, 5), RangeError)
  assert.throws(() => createHorde({ ...camp, guards: [] }, 5), RangeError)
  assert.throws(() => createHorde({ ...camp, towers: [] }, 5), RangeError)
})

test('workshops repair other live structures within range and stop when destroyed', () => {
  const buildings = [{ x: -supportRange - 1, y: 0, maxHp: 10 }, { x: 0, y: 130, maxHp: 3 }]
  const towers = [
    { x: 0, y: 0, maxHp: 5, kind: 'workshop' },
    { x: supportRange, y: 0, maxHp: 10, kind: 'arsenal' },
  ]
  const horde = createHorde({ ...field, buildings, towers }, 6)
  for (const x of [27, supportRange + 27, buildings[0].x - 49]) horde.spawn({ x, y: 0 })
  horde.spawn({ x: 0, y: buildings[1].y + 49 })
  const before = advance(horde, repairInterval - 1)
  assert.deepEqual(before.hp, [7, 0, 2, 7])
  const pulse = advance(horde, 1)
  assert.deepEqual(pulse.hp, [7, 0, 2, 8])
  assert.deepEqual(pulse.repairs, [{ workshop: 0, target: 3, tick: repairInterval }])
  const ruins = advance(horde, repairInterval)
  assert.equal(ruins.hp[2], 0)
  assert.deepEqual(ruins.repairs, [])
})

test('workshops extend a sustained siege until the keep exhausts its repair allowance', () => {
  const towers = [-1, 1].map(side => ({ kind: 'workshop', x: side * supportRange, y: 0, maxHp: 120 }))
  function siege(maxHp, workshops, firstRepair) {
    const buildings = [{ x: 0, y: 0, maxHp }]
    const horde = createHorde({ ...field, buildings, towers: workshops }, 9)
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6
      horde.spawn({ x: 49 * Math.cos(angle), y: 49 * Math.sin(angle) })
    }
    let frame = advance(horde, repairInterval)
    assert.equal(frame.hp[0], maxHp - frame.hits + firstRepair)
    assert.equal(frame.repairs.length, workshops.length ? 1 : 0)
    while (frame.hp[0] && frame.tick < 3000) frame = advance(horde, 1)
    assert.equal(frame.hp[0], 0)
    assert.deepEqual(frame.repairs, [])
    return frame
  }
  const exposed = siege(600, [], 0)
  const defended = siege(600, towers, 18)
  assert.ok(defended.tick >= exposed.tick * 1.2)
  assert.equal(defended.hits, 750)
  assert.equal(siege(1000, towers, 20).hits, 1250)
})

test('only restored HP counts toward the allowance and a lone archer can finish the siege', () => {
  const buildings = [{ x: 0, y: 0, maxHp: 120 }]
  const towers = [{ kind: 'workshop', x: supportRange, y: 0, maxHp: 2 }]
  const horde = createHorde({ ...field, buildings, towers }, 10)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 80 })
  const first = advance(horde, repairInterval)
  assert.equal(first.hp[0], 120)
  const exhausted = advance(horde, 24 * repairInterval)
  assert.equal(exhausted.hp[0], 150 - exhausted.hits)
  assert.deepEqual(exhausted.repairs, [])
  const end = advance(horde, 5500)
  assert.ok(isVictory(end))
  assert.equal(end.hits, 152)
})

test('overlapping workshops cannot stall one archer or revive a keep', () => {
  const buildings = [{ x: 0, y: 0, maxHp: 3 }]
  const towers = [-1, 1].map(side => ({ kind: 'workshop', x: side * supportRange, y: 0, maxHp: 2 }))
  const horde = createHorde({ ...field, buildings, towers }, 7)
  horde.select(troop.archer)
  horde.spawn({ x: 0, y: 80 })
  const pulse = advance(horde, repairInterval)
  assert.equal(pulse.hp[0], 3)
  assert.equal(pulse.repairs.length, 1)
  const ruins = advance(horde, 2 * repairInterval)
  assert.deepEqual(ruins.hp, [0, 2, 2])
  assert.deepEqual(ruins.repairs, [])
  assert.ok(isVictory(advance(horde, 400)))
})

test('an arsenal shortens only recovery and must still stand within range when the guard recovers', () => {
  const [attack] = guard.attacks
  for (const [x, demolish, bonus] of [[supportRange, false, 10], [supportRange + 1, false, 0], [supportRange, true, 0]]) {
    const towers = [{ kind: 'arsenal', x, y: 0, maxHp: 1 }]
    const guards = [{ x: 0, y: 0, creature: guard }]
    const horde = createHorde({ ...field, towers, guards, abilities: new Set(['shieldWall']) }, 8)
    horde.spawn({ x: -19, y: 0 })
    assert.equal(advance(horde, attack.impactTick + 1).guards[0].attackTick, attack.impactTick)
    if (demolish) horde.spawn({ x: x + 27, y: 0 })
    const next = advance(horde, attack.ticks - attack.impactTick - bonus)
    assert.equal(next.guards[0].attackTick, 0)
    assert.equal(next.hp[0], demolish ? 0 : 1)
    assert.equal(advance(horde, attack.impactTick - 1).casualties, 0)
    assert.equal(advance(horde, 1).casualties, 1)
  }
})
