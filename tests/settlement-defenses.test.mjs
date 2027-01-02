import assert from 'node:assert/strict'
import test from 'node:test'
import { citySectionAt } from '../src/city-wall.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { resolveDamage, resolveGarrisonDamage } from '../src/content/matchups.ts'
import { unit, unitCatalogs } from '../src/content/units.ts'
import { materialId } from '../src/content/materials.ts'
import { fireballFlightTicks } from '../src/fireball.ts'
import { createDisasterFrame, createImpactFrame } from '../src/rendering/disaster-frame.ts'
import { projectSites } from '../src/rendering/site-art.ts'
import { drawSupport } from '../src/rendering/support.ts'
import { createHorde } from '../src/simulation/horde.ts'

const town = { seed: 54, width: 1200, height: 800, race: 'humans',
  number: 12, buildings: [], guards: [], towers: [], spells: new Set(['fireball', 'giantsFist']) }

function advance(battle, ticks) {
  for (let i = 0; i < ticks; i++) battle.advance()
  return battle.snapshot()
}

function resume(level, battle) {
  const restored = createHorde(level, 2, unitCatalogs.humans)
  restored.restore(structuredClone(battle.save()))
  return restored
}

test('reinforced shields stop frontal arrows and spines but leave the rear and tower bolts dangerous', () => {
  const armor = settlementUnit('humans', unit.infantry).body.armor
  const tower = { x: 150, y: 0, maxHp: 1800, garrison: { range: 220, shots: 1, reloadTicks: 30 } }
  function damage(rank, guards) {
    const upgrades = { 'humans.infantry.shieldDurability': rank }
    const buildings = guards.length ? [] : [tower]
    const battle = createHorde({ ...town, guards, buildings, upgrades }, 1, unitCatalogs.humans)
    battle.select(unit.infantry)
    assert.ok(battle.spawn({ x: 0, y: 0 }))
    const id = battle.snapshot().troopIds[0]
    const hp = battle.inspect(id).hp
    advance(battle, 29)
    return hp - battle.inspect(id).hp
  }
  for (const race of ['humans', 'demons']) {
    const front = { x: 60, y: 0, creature: settlementUnit(race, unit.archer) }
    const arrow = resolveDamage(front.creature.powers[0], armor)
    assert.equal(damage(0, [front]), Math.ceil(arrow / 2))
    assert.equal(damage(1, [front]), 0)
    assert.equal(damage(1, [front, { ...front, x: -65 }]), arrow)
  }
  const bolt = resolveGarrisonDamage(armor)
  assert.equal(damage(0, []), Math.ceil(bolt / 2))
  assert.equal(damage(1, []), Math.ceil(bolt / 4))
})

test('a friendly settlement accepts summons inside its walls and fires only on the neighboring enemy patrol', () => {
  const creature = settlementUnit('humans', unit.infantry)
  const cityWall = { center: { x: 0, y: 0 }, columns: 10, rows: 10, profile: 3, gates: [35], posts: [],
    material: materialId.stone, maxHp: 12, gateMaxHp: 2 }
  const site = { ...town, town: { id: 8, race: 'humans', level: 32 }, cityWall,
    towers: [{ buildingId: 2411, x: 0, y: 0, maxHp: 500 }], guards: [{ creature, x: -40, y: 0 }] }
  const battle = createHorde(site, 1)
  battle.select(unit.infantry)
  assert.ok(battle.spawn({ x: 40, y: 0 }))
  const peace = advance(battle, 80)
  assert.equal(peace.wartime, false)
  assert.ok(peace.civilians.length)
  assert.deepEqual(peace.hp, [500])
  assert.equal(peace.guards[0].hp, creature.body.maxHp)
  assert.equal(peace.count, 1)
  assert.equal(peace.bolts.length, 0)
  assert.equal(battle.targetGap(0, 0), Infinity)
  const rival = createHorde({ ...town, guards: [{ x: 0, y: 0, creature }] }, 2)
  battle.connectNeighbors([{ military: rival.military, x: 300, y: 0 }])
  const war = advance(battle, 32)
  assert.ok(war.wartime && rival.wartime)
  assert.ok(rival.snapshot().guards[0].hp < creature.body.maxHp)
  assert.equal(war.count, 1)
  assert.equal(war.guards[0].hp, creature.body.maxHp)
})

test('a gate guard resumes watching the approach after pursuing an attacker inside the walls', () => {
  const cityWall = { center: { x: 0, y: 0 }, columns: 10, rows: 10, profile: 3, gates: [35], posts: [],
    material: materialId.stone, maxHp: 12, gateMaxHp: 2 }
  const gate = citySectionAt(cityWall, 35)
  const home = { x: gate.x + 20, y: gate.y + 45, creature: settlementUnit('humans', unit.infantry) }
  const battle = createHorde({ ...town, cityWall, guards: [home] }, 1, unitCatalogs.humans)
  battle.barriers.damage(gate.index, cityWall.gateMaxHp, undefined, assert.fail)
  battle.select(unit.infantry)
  assert.ok(battle.spawn({ x: home.x + 62, y: home.y + 4 }))
  const pursuing = advance(battle, 7).guards[0]
  assert.ok(pursuing.x > home.x && Math.cos(pursuing.facing) > 0)
  battle.recallAll()
  const guard = advance(battle, 30).guards[0]
  assert.deepEqual([guard.x, guard.y, guard.facing], [home.x, home.y, -3 * Math.PI / 4])
})

test('a patrol responds far from its starting post and resumes the same leg after a reload', () => {
  const patrol = [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 230, y: 0 }, { x: 400, y: 0 },
    { x: 400, y: 160 }, { x: 230, y: 160 }, { x: 60, y: 160 }, { x: 0, y: 160 }]
  const creature = settlementUnit('humans', unit.infantry)
  const level = { ...town, guards: [{ ...patrol[0], creature, patrol }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  function reach(battle, point) {
    for (let i = 0; i < 180; i++) {
      const guard = advance(battle, 1).guards[0]
      if (Math.hypot(point.x - guard.x, point.y - guard.y) < .01) return
    }
    assert.fail(`Patrol missed ${point.x}, ${point.y}`)
  }
  for (const point of patrol.slice(1, 4)) reach(battle, point)
  battle.select(unit.infantry)
  assert.ok(battle.spawn({ x: 500, y: 0 }))
  assert.ok(advance(battle, 5).guards[0].x > 400)
  const restored = resume(level, battle)
  restored.recallAll()
  for (const point of [...patrol.slice(4), patrol[0]]) reach(restored, point)
})

test('fire crosses neighboring wooden roofs in steps, stops at stone and does not cycle after a reload', () => {
  const buildings = [0, 70, 140, 210, 280].map(x => ({ buildingId: 1723, x, y: 0, maxHp: 512 }))
  buildings[3].material = materialId.stone
  const level = { ...town, buildings }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  assert.ok(battle.cast('fireball', { x: -20, y: 0 }))
  assert.deepEqual(advance(battle, fireballFlightTicks).burning.map(Boolean), [true, false, false, false, false])
  assert.deepEqual(advance(battle, 12).burning.map(Boolean), [true, true, false, false, false])
  const restored = resume(level, battle)
  assert.deepEqual(advance(restored, 12).burning.map(Boolean), [true, true, true, false, false])
  const after = advance(restored, 65)
  assert.ok(!after.burning.some(Boolean))
  assert.ok(after.hp[0] < after.hp[1] && after.hp[1] < 512)
  assert.deepEqual(after.hp.slice(1), [after.hp[1], after.hp[1], 512, 512])
})

test('powder stores explode once each after a warning and ignite neighboring roofs', () => {
  const towers = [0, 80].map(x => ({ buildingId: 3511, x, y: 0, maxHp: 400 }))
  const level = { ...town, towers, buildings: [{ buildingId: 1723, x: 150, y: 0, maxHp: 960 }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  assert.ok(battle.cast('giantsFist', { x: 0, y: 0 }))
  const warning = advance(battle, 1).siteEffects[0]
  assert.equal(warning.kind, 'explosion')
  assert.deepEqual(advance(battle, warning.until - battle.snapshot().tick - 1).hp, [960, 0, 400])
  const restored = resume(level, battle)
  const frame = advance(restored, 1)
  assert.deepEqual(frame.hp, [960, 0, 0])
  assert.equal(frame.siteEffects[0].site, 2)
  const end = advance(restored, frame.siteEffects[0].until - frame.tick)
  assert.ok(end.burning[0] > 0 && end.hp[0] < 960)
  assert.deepEqual(end.siteEffects, [])
})

test('both factions fire at the edge of tower range and hold fire one unit beyond it', () => {
  for (const [race, buildingId, range, shots] of [
    ['humans', 2411, 370, 'bolts'], ['demons', 3191, 370, 'siteEffects'],
    ['humans', 3511, 392, 'shells'], ['demons', 4441, 392, 'shells'],
  ]) {
    const level = { ...town, race, towers: [{ buildingId, x: 0, y: 0, maxHp: 1800 }] }
    for (const x of [range, range + 1]) {
      const battle = createHorde(level, 1, unitCatalogs.humans)
      assert.ok(battle.spawn({ x, y: 0 }))
      assert.equal(advance(battle, 1)[shots].length, x === range ? 1 : 0, `Tower ${buildingId} at ${x}`)
    }
  }
})

test('a toppling Watchtower warns both armies, then crushes troops under the fall', () => {
  const level = { ...town, towers: [{ buildingId: 2411, x: 0, y: 0, maxHp: 400 }],
    guards: [{ creature: settlementUnit('humans', unit.infantry), x: 50, y: 10 }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  battle.select(unit.infantry)
  assert.ok(battle.spawn({ x: 48, y: -10 }))
  assert.ok(battle.cast('giantsFist', { x: 1, y: 0 }))
  const warning = advance(battle, 1).siteEffects[0]
  assert.equal(warning.kind, 'fall')
  assert.ok(warning.point.x > 0)
  const before = advance(battle, warning.until - battle.snapshot().tick - 1)
  assert.ok(before.data.length && before.guards[0].hp)
  const after = advance(resume(level, battle), 1)
  assert.equal(after.data.length, 0)
  assert.equal(after.guards[0].hp, 0)
  assert.deepEqual(after.siteEffects, [])
})

test('an Evil Eye intensifies on a tracked target, then resets on replacement', () => {
  const level = { ...town, race: 'demons', towers: [{ buildingId: 3191, x: 0, y: 0, maxHp: 3000 }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  battle.select(unit.engineer)
  assert.ok(battle.spawn({ x: 110, y: 0 }))
  assert.equal(advance(battle, 1).siteEffects[0].radius, 1)
  assert.equal(advance(battle, 5).siteEffects[0].radius, 2)
  const restored = resume(level, battle)
  assert.equal(advance(restored, 5).siteEffects[0].radius, 3)
  restored.recallAll()
  assert.ok(restored.spawn({ x: 100, y: 0 }))
  assert.equal(advance(restored, 5).siteEffects[0].radius, 1)
})

test('a Magma Cannon strikes at its base and leaves damaging lava through a reload', () => {
  const level = { ...town, race: 'demons', towers: [{ buildingId: 4441, x: 0, y: 0, maxHp: 3000 }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  battle.select(unit.engineer)
  const target = { x: 38, y: 0 }
  assert.ok(battle.spawn(target))
  const { shells: [shell], tick } = advance(battle, 1)
  assert.equal(shell.x, target.x)
  assert.equal(shell.impact - tick, 18)
  const hit = advance(battle, shell.impact - tick)
  assert.equal(hit.siteEffects[0].kind, 'lava')
  const restored = resume(level, battle)
  assert.ok(advance(restored, 10).damage.some(d => d.tick > hit.tick && d.kind === 'incoming'))
})

test('a paused disaster hides training bars only as each producer falls', () => {
  const creature = settlementUnit('demons', unit.worker)
  const level = { ...town, race: 'demons', buildings: [{ buildingId: 8231, x: 0, y: 0, maxHp: 140 }],
    towers: [{ buildingId: 9067, x: 240, y: 0, maxHp: 960 }],
    guards: [{ creature, x: 0, y: 100, reserveFor: 1 }, { creature, x: 240, y: 100, reserveFor: 0 }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  assert.ok(battle.spawn({ x: 110, y: 0 }))
  battle.recallAll()
  const frame = advance(battle, 10)
  const view = { cx: 400, cy: 300, w: 800, h: 600 }
  const sites = projectSites(level, view)
  function meters(now) {
    const bars = []
    drawSupport(level, now, sites, sites.slice(1), [], false, () => {}, () => {}, bars, view, now, 0, () => {})
    return bars.map(bar => bar.x)
  }
  const site = { id: 1, x: 0, y: 0 }
  const field = { districts: new Map() }
  const hit = { x: 0, y: 0, radius: 400, destroyed: [1] }
  const wave = createDisasterFrame({ ...hit, spell: 'cataclysm' }, frame, site, level, field, [])
  const meteor = createImpactFrame(frame, site, level, field, [])
  assert.deepEqual(meters(wave(.25).frame), [sites[1].x])
  assert.deepEqual(meters(meteor([{ ...hit, spell: 'armageddon' }]).frame), [])
  assert.deepEqual(meters(frame), sites.map(site => site.x))
})

test('a Hell Portal trains Imps through the stronghold slot until destroyed', () => {
  const level = { ...town, race: 'demons', buildings: [{ buildingId: 8231, x: 0, y: 0, maxHp: 140 }],
    towers: [{ buildingId: 3491, x: 240, y: 0, maxHp: 960 }],
    guards: [{ creature: settlementUnit('demons', unit.worker), x: 0, y: 100, reserveFor: 1 }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  assert.ok(battle.spawn({ x: 110, y: 0 }))
  battle.recallAll()
  const ticks = battle.snapshot().training[0]
  assert.ok(advance(battle, ticks).guards[0].hp > 0)
  assert.ok(battle.cast('giantsFist', { x: 0, y: 0 }))
  assert.equal(advance(battle, ticks).training[0], 0)
  assert.equal(battle.snapshot().guards.length, 1)
})
