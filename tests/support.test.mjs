import assert from 'node:assert/strict'
import test from 'node:test'
import { outposts } from '../src/content/buildings.ts'
import { faction, guard, resolveGuard, settlementUnit, troop } from '../src/content/creatures.ts'
import { unit } from '../src/content/units.ts'
import { barracksDoor, reserveTicks } from '../src/simulation/guards.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { healing, repairInterval, supportRange } from '../src/simulation/support.ts'
import { isVictory, recruitDoor } from '../src/world.ts'

const field = { seed: 1, version: 4, number: 8, width: 640, height: 440, buildings: [], towers: [], guards: [] }
const barracks = { kind: 'barracks', x: 0, y: 0, maxHp: 1 }
const reserve = { x: 90, y: 0, creature: resolveGuard(1, 100, 29), reserveFor: 0 }
const camp = { ...field, towers: [barracks], guards: [reserve] }

function advance(horde, ticks) {
  for (let t = 0; t < ticks; t++) horde.advance()
  return horde.snapshot()
}

test('only the bombard fires and it keeps its tower index among support sites', () => {
  const towers = [
    { ...barracks, x: -160 }, { x: -70, y: 0, maxHp: 40, kind: 'workshop' },
    { x: 70, y: 0, maxHp: 40 }, { x: 160, y: 0, maxHp: 40, kind: 'arsenal' },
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
  horde.spawn({ x: -36, y: 0 })
  const empty = advance(horde, 8)
  assert.equal(empty.tick, reserveTicks)
  assert.equal(empty.guards[0].spawnedAt, 0)
  assert.ok(isVictory(empty) && horde.cleared)

  const replay = createHorde(camp, 2)
  assert.equal(advance(replay, reserveTicks - 1).guards[0].hp, 0)
  const deployed = advance(replay, 1)
  assert.equal(deployed.guards[0].spawnedAt, reserveTicks)
  replay.spawn({ x: -36, y: 0 })
  const ruins = advance(replay, 8)
  assert.deepEqual(ruins.hp, [0])
  assert.equal(ruins.guards[0].hp, 1)
  assert.ok(!isVictory(ruins) && !replay.cleared)
  const end = advance(replay, 100)
  assert.ok(replay.cleared && isVictory(end))
  assert.equal(end.hits, 2)
  assert.equal(deployed.guards[0].hp, 1)
})

test('a crowded door holds the recruit inside', () => {
  const horde = createHorde({ ...camp, towers: [{ ...barracks, maxHp: 100 }] }, 3)
  advance(horde, reserveTicks - 1)
  horde.spawn(barracksDoor(barracks, guard.body.radius))
  assert.equal(advance(horde, 30).guards[0].hp, 0)
})

test('a mill holds one trained worker while its door is blocked and deploys as soon as it clears', () => {
  const mill = { x: 0, y: 0, kind: 'mill', maxHp: 1200 }
  const creature = settlementUnit('demons', unit.worker)
  const home = { x: 30, y: 75, creature, reserveFor: 0 }
  const horde = createHorde({ ...field, race: 'demons', towers: [mill], guards: [home] }, 1)
  const { ticks } = outposts.mill.recruit
  assert.deepEqual(horde.snapshot().training, [ticks])
  advance(horde, ticks - 1)
  const door = recruitDoor(mill, creature.body.radius)
  horde.spawn({ x: door.x, y: door.y + 2 })
  const waiting = advance(horde, 1)
  assert.equal(waiting.guards[0].hp, 0)
  assert.deepEqual(waiting.training, [-1])
  horde.erase(door)
  const deployed = advance(horde, 1)
  assert.deepEqual(deployed.training, [0])
  assert.equal(deployed.guards[0].spawnedAt, ticks + 1)
  assert.equal(deployed.guards[0].hp, creature.body.maxHp)
  assert.equal(advance(horde, 2 * ticks).guards[0].spawnedAt, ticks + 1)
})

test('a recruit marches from the barracks to its post, and a fallen one is trained again in the same slot', () => {
  const horde = createHorde({ ...camp, towers: [{ ...barracks, maxHp: 100 }] }, 3)
  const [first] = advance(horde, reserveTicks).guards
  const door = barracksDoor(barracks, guard.body.radius)
  assert.deepEqual([first.x, first.y, first.spawnedAt], [door.x, door.y, reserveTicks])
  const [posted] = advance(horde, 150).guards
  assert.deepEqual([posted.x, posted.y], [reserve.x, reserve.y])
  horde.spawn({ x: reserve.x + 19, y: reserve.y })
  let killed = horde.snapshot()
  for (let t = 0; t < 20 && killed.guards[0].hp; t++) killed = advance(horde, 1)
  assert.equal(killed.guards[0].hp, 0)
  assert.equal(advance(horde, reserveTicks - 1).guards[0].hp, 0)
  const next = advance(horde, 1)
  assert.deepEqual(next.guards, [{ ...first, spawnedAt: next.tick }])
})

test('simultaneous deployments respect guard footprints', () => {
  const towers = [barracks, { ...barracks, x: 20 }]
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
  const buildings = [{ x: -supportRange - 1, y: 0, material: 'wood', maxHp: 40 }, { x: 0, y: 130, material: 'wood', maxHp: 12 }]
  const towers = [
    { x: 0, y: 0, maxHp: 20, kind: 'workshop' },
    { x: supportRange, y: 0, material: 'wood', maxHp: 40, kind: 'arsenal' },
  ]
  const horde = createHorde({ ...field, buildings, towers }, 6)
  for (const x of [36, supportRange + 36, buildings[0].x - 49]) horde.spawn({ x, y: 0 })
  horde.spawn({ x: 0, y: buildings[1].y + 49 })
  const before = advance(horde, repairInterval - 1)
  assert.deepEqual(before.hp, [28, 0, 8, 28])
  const pulse = advance(horde, 1)
  assert.deepEqual(pulse.hp, [28, 0, 8, 32])
  assert.deepEqual(pulse.repairs, [{ workshop: 0, target: 3, tick: repairInterval }])
  const ruins = advance(horde, repairInterval)
  assert.equal(ruins.hp[2], 0)
  assert.deepEqual(ruins.repairs, [])
})

test('workshops extend a sustained siege until the keep exhausts its repair allowance', () => {
  const towers = [-1, 1].map(side => ({ kind: 'workshop', x: side * supportRange, y: 0, maxHp: 480 }))
  function siege(maxHp, workshops, firstRepair) {
    const buildings = [{ x: 0, y: 0, material: 'wood', maxHp }]
    const horde = createHorde({ ...field, buildings, towers: workshops }, 9)
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6
      horde.spawn({ x: 49 * Math.cos(angle), y: 49 * Math.sin(angle) })
    }
    let frame = advance(horde, repairInterval)
    assert.equal(frame.hp[0], maxHp - 4 * frame.hits + firstRepair)
    assert.equal(frame.repairs.length, workshops.length ? 1 : 0)
    while (frame.hp[0] && frame.tick < 3000) frame = advance(horde, 1)
    assert.equal(frame.hp[0], 0)
    assert.deepEqual(frame.repairs, [])
    return frame
  }
  const exposed = siege(2400, [], 0)
  const defended = siege(2400, towers, 72)
  assert.ok(defended.tick >= exposed.tick * 1.2)
  assert.equal(defended.hits, 750)
  assert.equal(siege(4000, towers, 80).hits, 1250)
})

test('only restored HP counts toward the allowance and a lone arbalist can finish the siege', () => {
  const buildings = [{ x: 0, y: 0, material: 'wood', maxHp: 160 }]
  const towers = [{ kind: 'workshop', x: supportRange, y: 0, maxHp: 8 }]
  const horde = createHorde({ ...field, buildings, towers }, 10)
  horde.select(unit.archerElite)
  horde.spawn({ x: 0, y: 80 })
  const first = advance(horde, repairInterval)
  assert.equal(first.hp[0], 160)
  assert.deepEqual(first.repairBudget, [38, 4])
  const exhausted = advance(horde, 24 * repairInterval)
  assert.equal(exhausted.hp[0], 200 - 2 * exhausted.hits)
  assert.deepEqual(exhausted.repairs, [])
  const end = advance(horde, 5500)
  assert.ok(isVictory(end))
  assert.equal(end.hits, 104)
})

test('overlapping workshops cannot stall one arbalist or revive a keep', () => {
  const buildings = [{ x: 0, y: 0, material: 'wood', maxHp: 12 }]
  const towers = [-1, 1].map(side => ({ kind: 'workshop', x: side * supportRange, y: 0, maxHp: 8 }))
  const horde = createHorde({ ...field, buildings, towers }, 7)
  horde.select(unit.archerElite)
  horde.spawn({ x: 0, y: 80 })
  const pulse = advance(horde, repairInterval)
  assert.equal(pulse.hp[0], 12)
  assert.equal(pulse.repairs.length, 1)
  let ruins = pulse
  while (ruins.hp[0] && ruins.tick < 500) ruins = advance(horde, 1)
  assert.deepEqual(ruins.hp, [0, 8, 8])
  assert.deepEqual(ruins.repairs, [])
  assert.ok(isVictory(advance(horde, 600)))
})

test('an arsenal shortens only recovery and must still stand within range when the guard recovers', () => {
  const [attack] = guard.attacks
  for (const [x, demolish, bonus] of [[supportRange, false, 10], [supportRange + 1, false, 0], [supportRange, true, 0]]) {
    const towers = [{ kind: 'arsenal', x, y: 0, material: 'wood', maxHp: 1 }]
    const guards = [{ x: 0, y: 0, creature: guard }]
    const horde = createHorde({ ...field, towers, guards, abilities: new Set(['shieldWall']) }, 8)
    horde.spawn({ x: -19, y: 0 })
    assert.equal(advance(horde, attack.impactTick + 1).guards[0].attackTick, attack.impactTick)
    if (demolish) horde.spawn({ x: x + 36, y: 0 })
    const next = advance(horde, attack.ticks - attack.impactTick - bonus)
    assert.equal(next.guards[0].attackTick, 0)
    assert.equal(next.hp[0], demolish ? 0 : 1)
    assert.equal(advance(horde, attack.impactTick - 1).casualties, 0)
    assert.equal(advance(horde, 1).casualties, 1)
  }
})

test('a barracks boosts nearby defenders at impact while it is standing', () => {
  const creature = settlementUnit('humans', unit.infantry)
  const { impactTick, damage } = creature.powers[0]
  for (const falls of [false, true]) {
    const tower = { ...barracks, x: supportRange }
    const guards = [{ x: 0, y: 0, creature }, { ...reserve, x: supportRange, y: 80 }]
    const horde = createHorde({ ...field, race: 'humans', towers: [tower], guards }, 1)
    if (falls) horde.spawn({ x: tower.x + 36, y: 0 })
    horde.advance()
    horde.spawn({ x: -10, y: 0 })
    const frame = advance(horde, impactTick + 1)
    assert.equal(frame.hp[0], falls ? 0 : tower.maxHp)
    assert.equal(frame.damage.find(hit => hit.kind === 'incoming').amount, falls ? damage : Math.round(damage * 1.25))
  }
})

test('a deployed hospital medic can reach and heal an ally after the hospital falls', () => {
  const hospital = { x: 0, y: 0, kind: 'hospital', maxHp: 4 }
  const medic = settlementUnit('humans', unit.medic)
  const ally = settlementUnit('humans', unit.greatsword)
  const guards = [{ x: 104, y: 60, creature: ally }, { x: 0, y: 60, creature: medic, reserveFor: 0 }]
  const horde = createHorde({ ...field, race: 'humans', towers: [hospital], guards }, 1)
  const deployed = advance(horde, outposts.hospital.recruit.ticks)
  assert.equal(deployed.guards[1].hp, medic.body.maxHp)
  horde.spawn({ x: -36, y: 0 })
  horde.select(troop.archer)
  horde.spawn({ x: 170, y: 60 })
  const ruins = advance(horde, 8)
  assert.equal(ruins.hp[0], 0)
  assert.ok(ruins.guards[1].x > deployed.guards[1].x)
  let state = ruins
  for (let i = 0; i < 150 && !state.unitHeals.length; i++) state = advance(horde, 1)
  assert.ok(state.unitHeals.some(heal => heal.faction === faction.enemy && heal.amount > 0))
  assert.equal(state.training[1], 0)
  assert.equal(state.heals.length, 0)
  assert.ok(!isVictory(state))
})

test('a hospital heals wounded guards within range until it falls', () => {
  const creature = resolveGuard(400, 100, 29)
  const heal = x => {
    const towers = [{ kind: 'hospital', x, y: 0, maxHp: 1 }]
    const horde = createHorde({ ...field, towers, guards: [{ x: 0, y: 0, creature }] }, 11)
    horde.select(troop.archer)
    for (const y of [-80, 80]) horde.spawn({ x: 0, y })
    const before = advance(horde, repairInterval - 1)
    const after = advance(horde, 1)
    assert.ok(before.guards[0].hp < 400)
    return [before.guards[0].hp, after.guards[0].hp, after.heals.length, after.hits - before.hits]
  }
  const [hurt, healed, pulses, hits] = heal(150)
  assert.equal(pulses, 1)
  assert.equal(healed, Math.min(400, hurt - hits + healing))
  const [wounded, untreated, none, more] = heal(300)
  assert.equal(none, 0)
  assert.equal(untreated, wounded - more)
})

test('a lone archer can exhaust hospital healing and finish the siege', () => {
  const base = resolveGuard(28, 100, 29)
  const creature = { ...base, behavior: { ...base.behavior, aggro: 0 } }
  const level = { ...field, towers: [{ kind: 'hospital', x: 120, y: 0, maxHp: 4 }], guards: [{ x: 0, y: 0, creature }] }
  const horde = createHorde({ ...level, abilities: new Set(['fireArrows']) }, 1)
  horde.select(troop.archer)
  horde.spawn({ x: -75, y: 0 })
  const end = advance(horde, 2700)
  assert.ok(isVictory(end))
  assert.equal(end.hits, 2 * creature.body.maxHp + 1)
})
