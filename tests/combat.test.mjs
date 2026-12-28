import assert from 'node:assert/strict'
import { on } from 'node:events'
import test from 'node:test'
import { Worker } from 'node:worker_threads'
import { bombard } from '../src/content/bombard.ts'
import { faction, guard, infantry, resolveGuard, settlementUnit, troop } from '../src/content/creatures.ts'
import { unit, unitCatalogs } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { lastBlast } from '../src/content/battle-rules.ts'
import { reach } from '../src/rendering/bombard.ts'
import { infantryDeath, ring, ringRow } from '../src/rendering/effects.ts'
import { drawDamageNumbers } from '../src/rendering/numbers.ts'
import { airborneGuardOverhang, chargeBadgeOverhang, chargeSourceBadgeOffset, clearChargeSourceBadge, clearGuardBar, guardBarOffset } from '../src/rendering/guard-health.ts'
import { armor, headFrame } from '../src/rendering/guard.ts'
import { wallY } from '../src/rendering/rampart.ts'
import { guardBar, keepFrames, towerBar } from '../src/rendering/soldier.ts'
import { atlasWidth, badgeSize, damageY } from '../src/rendering/sheet.ts'
import { directions, tile } from '../src/rendering/troop.ts'
import { unitPageHeight, unitPageWidth } from '../src/rendering/unit-sheet.ts'
import { vanishFrames, vanishRow } from '../src/rendering/vanish.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import {
  damageTicks, deathPoseStride, deathStride, deathTicks, guardStrike, isVictory, keepOverhang, cameraFrame, maxDeaths, projection, radius, siteSpec, stride, swingTicks, towerRadius, vanishTicks,
} from '../src/world.ts'

const flat = { ...generateLevel(42, 1), terrain: undefined, buildings: [{ x: 0, y: 0, material: 'wood', maxHp: 2400 }] }
const pair = {
  ...flat,
  buildings: [{ x: -120, y: 20, material: 'wood', maxHp: 8 }, { x: 120, y: 20, material: 'wood', maxHp: 1 }],
}

function sweep(stroke, from, to) {
  stroke.sample({ type: 'down', ...from })
  stroke.sample({ type: 'up', ...to })
}

test('opposite sword hits stay separate through skipped ticks, camera motion and the victory reveal', () => {
  const horde = createHorde({ ...flat, buildings: [{ x: 0, y: 0, material: 'wood', maxHp: 12 }], abilities: new Set(['siegecraft']) }, 1)
  for (const x of [-49, 49]) horde.spawn({ x, y: 0 })
  for (let t = 0; t <= infantry.attacks[0].impactTick; t++) horde.advance()
  const frame = horde.snapshot()
  assert.ok(horde.cleared)
  assert.deepEqual(frame.damage.map(hit => [hit.x, hit.y, hit.amount]), [[towerRadius, 0, 6], [-towerRadius, 0, 6]])

  function digits(time, cx, reduced) {
    const positions = []
    drawDamageNumbers({ w: 360, h: 240, cx, cy: 120 }, frame.damage, frame.tick + time, reduced, (x, y) => positions.push([x, y]))
    return positions
  }
  const first = digits(0, 180, false)
  assert.equal(first.length, 2)
  assert.ok(first[0][0] > 180 && first[1][0] < 180)
  const raised = digits(10, 180, false)
  assert.ok(raised.every(([, y], i) => y < first[i][1]))
  assert.deepEqual(digits(10, 200, false), raised.map(([x, y]) => [x + 20, y]))
  assert.deepEqual(digits(0, 180, true), digits(10, 180, true))
  assert.deepEqual(digits(damageTicks, 180, false), [])
})

test('simultaneous hits overlap at contact and fan out on stable arcs as earlier hits expire', () => {
  const view = { w: 360, h: 240, cx: 180, cy: 120 }
  const burst = Array.from({ length: 12 }, () => ({ kind: 'melee', tick: 20, x: 7, y: 0, amount: 40 }))
  function centers(hits, age) {
    const digits = []
    drawDamageNumbers(view, hits, 20 + age, false, (x, y, u, v, w, h) => {
      digits.push([x + w - 1, y + h / 2])
    })
    assert.equal(digits.length, hits.length * 2)
    return digits.filter((_, i) => i % 2 === 0)
  }
  const start = centers(burst, 0)
  assert.ok(start.every(([x, y]) => x === view.cx + 7 && y === view.cy - 13))
  const middle = centers(burst, 8)
  const end = centers(burst, 16)
  assert.ok(middle.some(([x]) => x < start[0][0]) && middle.some(([x]) => x > start[0][0]))
  assert.ok(new Set(middle.map(([, y]) => y)).size > 1)
  assert.ok(middle.every(([, y], i) => start[i][1] - y > y - end[i][1] && y > end[i][1]))
  const earlier = { ...burst[0], tick: 9 }
  assert.deepEqual(centers([earlier, ...burst], 8).slice(1), middle)
})

test('a soldier hits the nearest keep on impact, crosses its ruins and starts a fresh swing', () => {
  const horde = createHorde(pair, 9)
  for (const b of pair.buildings) {
    horde.spawn(b)
    horde.spawn({ x: b.x, y: b.y - towerRadius - radius + 1 })
  }
  horde.spawn({ x: 169, y: 20 })
  horde.spawn({ x: 170, y: 20 })
  for (let t = 0; t < 7; t++) horde.advance()
  const before = horde.snapshot()
  assert.equal(before.count, 1)
  assert.equal(before.data[4], 6)
  assert.equal(before.hits, 0)
  horde.advance()
  const impact = horde.snapshot()
  assert.deepEqual(before.hp, [8, 1])
  assert.deepEqual(impact.hp, [8, 0])
  assert.equal(impact.data[4], 7)
  assert.equal(impact.hits, 1)
  assert.deepEqual(impact.damage.map(hit => hit.amount), [1])
  horde.advance()
  assert.equal(horde.snapshot().data[4], -1)
  for (let t = 0; t < 20; t++) horde.advance()
  assert.ok(Math.abs(horde.snapshot().data[0] - 120) < radius)
  for (let t = 0; t < 100 && horde.snapshot().hits < 2; t++) horde.advance()
  const second = horde.snapshot()
  assert.equal(second.hits, 2)
  assert.equal(second.data[4], 7)
  for (let t = 0; t < swingTicks; t++) horde.advance()
  const victory = horde.snapshot()
  assert.equal(victory.tick, second.tick + swingTicks)
  assert.deepEqual(victory.hp, [0, 0])
  assert.equal(victory.hits, 3)
  horde.spawn({ x: 0, y: 0 })
  horde.advance()
  assert.deepEqual(horde.snapshot(), victory)
})

test('simultaneous swings never overkill, and the brush can immediately spawn on ruins', () => {
  const horde = createHorde(pair, 10)
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6
    horde.spawn({ x: 120 + 49 * Math.cos(angle), y: 20 + 49 * Math.sin(angle) })
  }
  for (let t = 0; t < 3; t++) horde.advance()
  const hit = horde.snapshot()
  assert.equal(hit.count, 12)
  assert.equal(hit.hits, 1)
  assert.deepEqual(hit.hp, [8, 0])
  horde.spawn(pair.buildings[1])
  horde.advance()
  const moving = horde.snapshot(hit.data.buffer)
  assert.equal(moving.data.buffer, hit.data.buffer)
  assert.equal(moving.count, 13)
  for (let i = 4; i < moving.data.length; i += stride) assert.equal(moving.data[i], -1)
  for (let t = 0; t < 200 && !horde.cleared; t++) horde.advance()
  assert.equal(horde.snapshot().hits, 3)
})

test('erasing frees occupied ground without deaths, explosions or extra Reserves lanes', () => {
  const level = { ...pair, abilities: new Set(['lastBlast', 'reserves', 'shieldWall']) }
  const horde = createHorde(level, 11)
  const stroke = createStroke(horde.spawn, level)
  for (const x of [70, 50, 60, 0, 30, 20]) horde.spawn({ x, y: 20 })
  stroke.setEraser(horde.erase)
  stroke.sample({ type: 'down', x: 60, y: 20 })
  for (let t = 0; t < 35; t++) stroke.hold()
  const frame = horde.snapshot()
  assert.equal(frame.count, 2)
  assert.equal(frame.rosterRevision, 4)
  assert.deepEqual([frame.casualties, frame.deaths.length, frame.hits], [0, 0, 0])
  assert.deepEqual(frame.hp, [8, 1])
  stroke.sample({ type: 'up', x: -20, y: 20 })
  assert.equal(horde.snapshot().count, 0)
  stroke.setEraser(undefined)
  sweep(stroke, { x: 60, y: 20 }, { x: 60, y: 20 })
  assert.equal(horde.snapshot().count, 1)
})

test('vanishing troops retain their appearance across snapshots until the spell ends', () => {
  const horde = createHorde(pair, 12)
  horde.spawn({ x: 0, y: 20 })
  horde.select(troop.archer)
  horde.spawn({ x: 10, y: 20 })
  const before = horde.snapshot()
  horde.erase({ x: 5, y: 20 })
  const erased = horde.snapshot()
  assert.equal(erased.count, 0)
  assert.deepEqual(erased.erasures, [
    { x: 10, y: 20, facing: before.data[stride + 2], kind: troop.archer, tick: 0 },
    { x: 0, y: 20, facing: before.data[2], kind: troop.infantry, tick: 0 },
  ])
  horde.spawn({ x: 0, y: 20 })
  for (let i = 1; i < vanishTicks; i++) horde.advance()
  assert.equal(horde.snapshot().count, 1)
  assert.deepEqual(horde.snapshot().erasures, erased.erasures)
  horde.advance()
  assert.equal(horde.snapshot().erasures.length, 0)
  assert.equal(erased.erasures.length, 2)
})

test('a swept and held brush feeds a crowd without stacking or penetrating intact keeps', () => {
  const level = flat
  const horde = createHorde(level, 11)
  const stroke = createStroke(horde.spawn)
  sweep(stroke, { x: -300, y: 100 }, { x: 300, y: 100 })
  stroke.sample({ type: 'down', x: 0, y: level.height / 2 - 30 })
  const start = horde.snapshot()
  assert.equal(start.count, 66)
  for (let t = 0; t < 800 && !horde.cleared; t++) {
    if (t === 60) stroke.stop()
    stroke.hold()
    horde.advance()
    const { data, hp } = horde.snapshot(start.data.buffer)
    for (let i = 0; i < data.length; i += stride) {
      const x = data[i], y = data[i + 1]
      for (let k = 0; k < hp.length; k++) {
        const b = level.buildings[k]
        if (hp[k]) assert.ok(Math.hypot(x - b.x, y - b.y) >= towerRadius + radius)
      }
      for (let j = 0; j < i; j += stride) {
        const dx = x - data[j], dy = y - data[j + 1]
        assert.ok(dx * dx + dy * dy >= 4 * radius * radius)
      }
    }
  }
  const end = horde.snapshot()
  assert.ok(end.count > start.count)
  assert.ok(horde.cleared)
  assert.equal(end.hits, level.buildings.reduce((n, b) => n + b.maxHp, 0) / infantry.attacks[0].damage)
})

const post = {
  ...flat,
  buildings: [{ x: -160, y: 0, material: 'wood', maxHp: 8 }],
  guards: [{ x: 0, y: 0, creature: guard }],
}

function largestAttackGap(data, target) {
  const angles = []
  for (let i = 0; i < data.length; i += stride) {
    if (data[i + 4] >= 0) angles.push(Math.atan2(data[i + 1] - target.y, data[i] - target.x))
  }
  if (!angles.length) return 2 * Math.PI
  angles.sort((a, b) => a - b)
  let gap = angles[0] + 2 * Math.PI - angles.at(-1)
  for (let i = 1; i < angles.length; i++) gap = Math.max(gap, angles[i] - angles[i - 1])
  return gap
}

test('a crowd from one corner attacks all sides of the keep and settles', () => {
  const horde = createHorde(flat, 16)
  for (let x = 55; x <= 175; x += 10) {
    for (let y = 25; y <= 65; y += 10) horde.spawn({ x, y })
  }
  for (let t = 0; t < 180; t++) horde.advance()
  const ring = horde.snapshot()
  assert.equal(ring.count, 65)
  assert.ok(largestAttackGap(ring.data, flat.buildings[0]) < Math.PI / 4)
  for (let t = 0; t < swingTicks; t++) horde.advance()
  const next = horde.snapshot()
  assert.ok(next.hits > ring.hits)
  assert.deepEqual(next.data, ring.data)
})

test('reinforcements surround a pursuing guard after its area strike', () => {
  const horde = createHorde({ ...post, buildings: [] }, 17)
  for (let x = 65; x <= 225; x += 10) {
    for (let y = -40; y <= 40; y += 10) horde.spawn({ x, y })
  }
  for (let t = 0; t < 120; t++) {
    horde.advance()
    const { data, guards: [g], casualties } = horde.snapshot()
    if (casualties && g.x > 0 && largestAttackGap(data, g) < Math.PI / 2) return
  }
  assert.fail('The guard still had an open flank')
})

test('a guard locks its aim and hits the forward circle, sparing the rear and flanks', () => {
  for (const sign of [-1, 1]) {
    const horde = createHorde(post, 18)
    horde.spawn({ x: 0, y: sign * 29 })
    horde.advance()
    assert.equal(horde.snapshot().guards[0].y, sign)
    const [attack] = guard.attacks
    for (let t = 0; t < attack.impactTick; t++) horde.advance()
    const before = horde.snapshot()
    assert.equal(before.guards[0].attackTick, attack.impactTick - 1)
    assert.equal(before.casualties, 0)
    const r = attack.areaRadius
    for (const [x, y] of [[0, 2 * r], [r, r], [-r - 1, r], [0, -19], [19, 0]]) {
      horde.spawn({ x, y: sign * (1 + y) })
    }
    assert.equal(horde.snapshot().count, 6)
    horde.advance()
    const impact = horde.snapshot()
    assert.equal(impact.casualties, 3)
    const victims = []
    for (let i = 0; i < impact.deaths.length; i += deathStride) {
      victims.push([impact.deaths[i], impact.deaths[i + 1]])
    }
    assert.deepEqual(new Set(victims), new Set([
      [before.data[0], before.data[1]], [0, sign * (1 + 2 * r)], [r, sign * (1 + r)],
    ]))
  }
})

test('guard heads fit their unit page and erasure frames clear bombard art', () => {
  const vanishLeft = atlasWidth - directions * tile
  assert.ok(reach.u + reach.size <= vanishLeft)
  assert.ok(armor.u + directions * armor.width <= unitPageWidth)
  assert.ok(Math.max(unitPageWidth, unitPageHeight) <= 4096)
  for (let d = 0; d < directions; d++) {
    const { u, v, size } = headFrame(2 * Math.PI * d / directions, 0, 0, directions)
    assert.ok(u >= armor.u && u + size <= unitPageWidth)
    assert.ok(v >= armor.frames * armor.height && v + size <= unitPageHeight)
  }
  let end = 0
  for (let frame = 0; frame < vanishFrames; frame++) {
    const top = vanishRow(frame)
    assert.ok(top >= end)
    end = top + tile
  }
  assert.ok(end <= damageY)
})

test('strike rings clear death frames, the alternate keep rows and walls', () => {
  const radii = [lastBlast.radius, guard.attacks[0].areaRadius, 30, 31, 32, bombard.blastRadius]
  let end = infantryDeath.v + infantryDeath.height
  for (const radius of radii) {
    assert.ok(ringRow(radius) >= end)
    end = ringRow(radius) + ring.height
  }
  assert.ok(end <= wallY)
  assert.ok(6 * ring.width <= keepFrames('brick').u)
  assert.ok(ring.width / 2 >= bombard.blastRadius + 2)
  assert.ok(ring.height / 2 >= Math.round(bombard.blastRadius * projection) + 2)
})

test('a guard pursues, winds up, wipes out a pair and goes home wounded before reinforcements arrive', () => {
  const horde = createHorde(post, 12)
  horde.spawn({ x: 0, y: 0 })
  horde.spawn({ x: 17, y: 0 })
  for (const y of [-5, 5]) horde.spawn({ x: 80, y })
  let frame = horde.snapshot()
  assert.equal(frame.count, 2)
  for (let t = 0; t < 40 && frame.guards[0].attackTick < 0; t++) {
    horde.advance()
    frame = horde.snapshot()
  }
  const start = frame.guards[0]
  assert.ok(start.x > 0 && Math.cos(start.facing) > 0)
  const [attack] = guard.attacks
  for (let t = 0; t < attack.ticks; t++) {
    const g = frame.guards[0]
    assert.equal(g.attackTick, t)
    assert.deepEqual([g.x, g.y, g.facing, g.runPhase], [start.x, start.y, start.facing, -1])
    const lost = t < attack.impactTick ? 0 : 2
    assert.deepEqual([frame.count, frame.casualties, frame.rosterRevision], [2 - lost, lost, lost])
    assert.equal(frame.deaths.length, t < attack.impactTick + deathTicks ? lost * deathStride : 0)
    if (t === attack.impactTick) {
      for (let i = 0; i < frame.deaths.length; i += deathStride) {
        const [x, y, side, tick] = frame.deaths.subarray(i, i + deathStride)
        const center = guardStrike(g, attack)
        assert.ok(Math.hypot(x - center.x, y - center.y) <= attack.areaRadius)
        assert.deepEqual([side, tick], [faction.player, frame.tick])
      }
    }
    horde.advance()
    frame = horde.snapshot()
  }
  for (let t = 0; t < 30; t++) horde.advance()
  const back = horde.snapshot().guards[0]
  assert.deepEqual([back.x, back.y, back.runPhase, back.attackTick], [0, 0, -1, -1])
  assert.equal(back.hp, guard.body.maxHp - 4)
  assert.ok(!horde.cleared)
  for (const y of [-5, 5]) horde.spawn({ x: 80, y })
  assert.equal(horde.snapshot().count, 2)
  assert.equal(horde.snapshot().rosterRevision, 2)
})

test('a strike swaps a distant attacker into a freed slot without resetting its swing or grid cell', () => {
  const horde = createHorde(post, 13)
  horde.spawn({ x: 19, y: 0 })
  const attacker = { x: -111, y: 0 }
  horde.spawn(attacker)
  for (let t = 0; t < guard.attacks[0].impactTick; t++) horde.advance()
  const before = horde.snapshot()
  assert.equal(before.count, 2)
  horde.advance()
  const after = horde.snapshot()
  assert.equal(after.count, 1)
  assert.equal(after.data[0], attacker.x)
  assert.equal(after.data[4], before.data[stride + 4] + 1)
  horde.spawn(attacker)
  assert.equal(horde.snapshot().count, 1)
  horde.spawn({ x: 19, y: 0 })
  assert.equal(horde.snapshot().count, 2)
  assert.notEqual(horde.snapshot().rosterRevision, before.rosterRevision)
  for (let t = 0; t < 11; t++) horde.advance()
  assert.deepEqual(horde.snapshot().hp, [0])
  assert.ok(!horde.cleared)
})

test('simultaneous area strikes count every death but only retain the latest effects', () => {
  const creature = resolveGuard(1120, 120, 32)
  const guards = Array.from({ length: 7 }, (_, i) => ({ x: (i - 3) * 90, y: 0, creature }))
  const horde = createHorde({ ...flat, guards, buildings: [] }, 15)
  for (const g of guards) horde.spawn({ x: g.x, y: 20 })
  for (let t = 0; t < creature.attacks[0].impactTick; t++) horde.advance()
  // Fill the marked areas just before impact so the crowd cannot fan out first.
  for (const g of guards) {
    for (let x = -18; x <= 18; x += 9) {
      for (let y = 20; y <= 56; y += 9) horde.spawn({ x: g.x + x, y })
    }
  }
  horde.advance()
  const frame = horde.snapshot()
  assert.equal(frame.count, 0)
  assert.equal(frame.casualties, 7 * 25)
  const incoming = frame.damage.filter(hit => hit.kind === 'incoming')
  assert.equal(incoming.length, frame.casualties)
  assert.ok(incoming.every(hit => hit.amount === infantry.body.maxHp))
  assert.equal(frame.deaths.length, maxDeaths * deathStride)
  assert.equal(frame.deathPoses.length, maxDeaths * deathPoseStride)
  assert.ok(frame.deathPoses.every((value, i) => i % deathPoseStride === 0 ? Number.isFinite(value) : value === 0))
  assert.ok(frame.deaths.at(-deathStride) > 240)
  assert.ok(new Float32Array(frame.data.buffer).every(value => value === 0))
})

test('a guard pursuing a stroke at the edge remains visible when panned to the top', () => {
  const home = { x: 0, y: 106 - post.height / 2, creature: guard }
  const level = { ...post, buildings: [], guards: [home] }
  const horde = createHorde(level, 14)
  horde.spawn({ x: home.x, y: -level.height / 2 + radius })
  assert.equal(horde.snapshot().count, 1)
  for (let t = 0; t < 65; t++) {
    horde.advance()
    const g = horde.snapshot().guards[0]
    assert.ok(Math.hypot(g.x - home.x, g.y - home.y) <= guard.behavior.leash)
    assert.ok(g.runPhase === -1 || (g.runPhase >= 0 && g.runPhase < 12))
    assert.ok(g.y < home.y)
    assert.ok((g.y + level.height / 2) * projection + keepOverhang >= guard.appearance.height + 16)
    for (const [width, height] of [[320, 180], [360, 800], [1400, 900]]) {
      const view = cameraFrame(width, height, level).viewAt(0, -level.height)
      assert.ok(view.cy + g.y * projection - guard.appearance.height - 16 >= 0)
      assert.ok(Math.abs(g.x) + guard.body.radius < view.w / 2)
    }
  }
  assert.equal(horde.snapshot().casualties, 1)
})

test('aligned defenders have room for a charge badge in either placement order', () => {
  const north = { x: 100, barTop: 100 }
  const south = { x: 100, barTop: 120, charged: true }
  const barHeight = guardBar.height + 2 * guardBar.border
  const chargedFirst = clearGuardBar(north, north.barTop, south, guardBar)
  assert.ok(chargedFirst + barHeight <= south.barTop - chargeBadgeOverhang)
  const chargedSecond = clearGuardBar(south, south.barTop, north, guardBar)
  assert.ok(chargedSecond + barHeight <= north.barTop)
  assert.equal(clearGuardBar({ ...south, charged: false }, south.barTop, north, guardBar), south.barTop)
  assert.equal(clearGuardBar({ ...south, x: 160 }, south.barTop, north, guardBar), south.barTop)
})

test('the Arsenal source badge clears a charged guard lifted above its site bar', () => {
  const arsenal = { x: 100, barTop: 100 }
  const guard = { x: 100, barTop: 135, charged: true }
  const badgeTop = arsenal.barTop - chargeSourceBadgeOffset - badgeSize / 2
  const raised = clearGuardBar(guard, guard.barTop, arsenal, towerBar)
  assert.equal(raised, 85)
  assert.ok(raised + guardBar.border < badgeTop + badgeSize)

  const clear = clearChargeSourceBadge(guard, raised, arsenal)
  assert.ok(clear + guardBar.height + 2 * guardBar.border <= badgeTop)
  assert.equal(clearChargeSourceBadge(guard, clear, arsenal), clear)
  assert.equal(clearChargeSourceBadge({ ...guard, x: 145 }, raised, arsenal), raised)
})

test('northern panning shows an airborne Hookwing bar without shifting the opening or south view', () => {
  const creature = settlementUnit('demons', unit.flier)
  const home = { x: 0, y: -404, creature }
  const level = { ...flat, race: 'demons', height: 840, guards: [home] }
  const old = cameraFrame(390, 844, level)
  const camera = cameraFrame(390, 844, level, airborneGuardOverhang(level))
  const north = camera.viewAt(0, -Infinity)
  assert.ok(Math.round(north.cy + home.y * projection) - guardBarOffset(creature, true) >= 0)
  assert.deepEqual(camera.viewAt(0, 0), old.viewAt(0, 0))
  assert.deepEqual(camera.viewAt(Infinity, Infinity), old.viewAt(Infinity, Infinity))

  const dry = { ...level, guards: [{ ...home, creature: guard }] }
  assert.deepEqual(cameraFrame(390, 844, dry, airborneGuardOverhang(dry)).viewAt(0, -Infinity),
    cameraFrame(390, 844, dry).viewAt(0, -Infinity))
  const opening = cameraFrame(1400, 900, flat, airborneGuardOverhang(flat))
  assert.deepEqual([opening.limitX, opening.limitY, opening.limitNorth], [0, 0, 0])
})

test('successive flank attacks leave room to surround a guard at the field edge', () => {
  const home = { x: post.width / 2 - 56, y: 0, creature: guard }
  const level = { ...post, buildings: [], guards: [home] }
  const horde = createHorde(level, 15)
  const portrait = cameraFrame(360, 800, level).viewAt(level.width, 0)
  let frame = horde.snapshot()
  for (let wave = 0; wave < 4; wave++) {
    horde.spawn({ x: level.width / 2 - radius, y: 0 })
    for (let t = 0; t < 100; t++) {
      horde.advance()
      frame = horde.snapshot(frame.data.buffer)
      const g = frame.guards[0]
      assert.ok(g.x + guard.body.radius + 2 * radius <= post.width / 2)
      const right = Math.round(portrait.cx + g.x) + Math.max(armor.width / 2, 2 * guard.attacks[0].areaRadius)
      assert.ok(right <= portrait.w)
      if (g.attackTick === guard.attacks[0].ticks - 1) break
    }
    assert.equal(frame.casualties, wave + 1)
  }
  assert.ok(frame.guards[0].x > home.x)
})

test('continuous sweeps overwhelm guards and destroy every keep on generated battlefields', () => {
  for (const n of [2, 5]) {
    const level = generateLevel(42, n)
    const horde = createHorde(level, n)
    const stroke = createStroke(horde.spawn)
    const gateStroke = createStroke(horde.spawn)
    let frame = horde.snapshot()
    let wallHits = 0
    let guardOutlastedStructures = false
    for (let t = 0; t < 6000 && !horde.cleared; t++) {
      const x = (level.width / 2 - 20) * (1 - Math.abs(t % 60 - 30) / 15)
      const side = n === 5 && t >= 3400 ? -1 : 1
      const y = side * (level.height / 2 - 28 - 25 * Math.sin(t / 23))
      stroke.sample({ type: t ? 'move' : 'down', x, y })
      stroke.hold()
      if (level.fort && frame.hp[level.fort.keep] && t % 8 === 0) {
        const { x, y } = level.fort.gate
        sweep(gateStroke, { x: x - 13, y: y + 13 }, { x: x + 13, y: y + 13 })
      }
      horde.advance()
      const previous = frame
      frame = horde.snapshot(previous.data.buffer)
      assert.equal(horde.cleared, isVictory(frame))
      assert.ok(frame.damage.every(hit => Number.isSafeInteger(hit.amount) && hit.amount >= 1))
      if (level.fort && frame.hp[level.fort.keep]) {
        wallHits = frame.wallHp.reduce((sum, hp) => sum + (level.fort.maxHp - hp) / infantry.attacks[0].wallDamage, 0)
      } else if (level.fort && previous.hp[level.fort.keep]) {
        // Collapse clears wall HP even if infantry hit a section earlier in this tick.
        const stoneHits = frame.impacts.bladeStone - previous.impacts.bladeStone
        const buildingHits = previous.hp.reduce((sum, hp, i) => sum + hp - frame.hp[i], 0) / infantry.attacks[0].damage
        wallHits += stoneHits - buildingHits
      }
      assert.ok(frame.deaths.length <= maxDeaths * deathStride)
      if (frame.guards.some(g => g.hp) && frame.hp.every(hp => !hp)) guardOutlastedStructures = true
      for (let k = 0; k < frame.guards.length; k++) {
        const g = frame.guards[k], home = level.guards[k]
        if (!g.hp) continue
        assert.ok(Math.hypot(g.x - home.x, g.y - home.y) <= home.creature.behavior.leash)
        for (let j = 0; j < level.buildings.length; j++) {
          const b = level.buildings[j]
          if (frame.hp[j]) assert.ok(Math.hypot(g.x - b.x, g.y - b.y) >= siteSpec(level, j).radius + home.creature.body.radius)
        }
        for (let j = 0; j < k; j++) {
          const other = frame.guards[j]
          if (other.hp) assert.ok(Math.hypot(g.x - other.x, g.y - other.y) >= 2 * guard.body.radius)
        }
        for (let i = 0; i < frame.data.length; i += stride) {
          const dx = g.x - frame.data[i], dy = g.y - frame.data[i + 1]
          assert.ok(dx * dx + dy * dy >= (radius + guard.body.radius) ** 2)
        }
      }
    }
    assert.ok(frame.casualties > 0 && frame.count > 0)
    assert.ok(horde.cleared, 'Stalled on level ' + n)
    if (n === 2) assert.ok(guardOutlastedStructures)
    const structureHp = [...level.buildings, ...level.towers].reduce((n, b) => n + b.maxHp, 0)
    const armorHp = level.guards.reduce((n, g) => n + g.creature.body.maxHp, 0)
    assert.equal(frame.hits, wallHits + structureHp / 4 + armorHp / 2)
  }
})

function simulationWorker(t) {
  const url = new URL('../src/simulation/worker.ts', import.meta.url)
  const bridge = `
    import { parentPort } from 'node:worker_threads'
    globalThis.self = globalThis
    globalThis.postMessage = (message, options) => parentPort.postMessage(message, options?.transfer)
    let tick
    globalThis.setInterval = callback => { tick = callback }
    await import('${url}')
    parentPort.on('message', data => {
      if (data.type === 'tick') tick()
      else self.onmessage({ data })
    })
  `
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(bridge)))
  t.after(() => worker.terminate())
  const messages = on(worker, 'message')
  const next = async () => (await messages.next()).value[0]
  function recycle({ data: { buffer } }) {
    worker.postMessage({ type: 'recycle', buffer }, [buffer])
    assert.equal(buffer.byteLength, 0)
  }
  return { worker, next, recycle }
}

test('the worker delivers victory, a paused reset and a mixed impact with all three buffers in flight', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const level = {
    ...post, buildings: [{ x: 0, y: 0, material: 'wood', maxHp: 1 }],
    guards: [{ x: -160, y: 0, creature: resolveGuard(1, 100, 26) }],
  }
  const catalog = unitCatalogs.humans
  const slots = [catalog.opening.frontline]
  const input = resolveBattleInput(level, catalog, slots)
  worker.postMessage({ type: 'prepare-defenses' })
  assert.deepEqual(await next(), { type: 'defenses-ready' })
  worker.postMessage({ type: 'down', x: 100, y: 0 })
  worker.postMessage({ type: 'load', sessionId: 7, level: input, paused: false })
  worker.postMessage({ type: 'down', x: 49, y: 0 })
  worker.postMessage({ type: 'stop' })
  worker.postMessage({ type: 'tick' })
  const first = await next(), second = await next(), third = await next()
  assert.equal(first.sessionId, 7)
  assert.equal(first.count, 0)
  for (let i = 0; i < 120; i++) worker.postMessage({ type: 'tick' })
  recycle(first)
  const win = await next()
  assert.equal(win.sessionId, 7)
  assert.equal(win.count, 1)
  assert.deepEqual(win.hp, [0])
  assert.equal(win.hits, 2)
  assert.ok(isVictory(win))
  assert.equal(win.guards[0].hp, 0)
  assert.deepEqual(Array.from(win.deaths), [win.guards[0].x, win.guards[0].y, faction.enemy, win.tick, 0])
  assert.deepEqual([...win.deathPoses], [Math.fround(win.guards[0].facing), 0])

  worker.postMessage({ type: 'load', sessionId: 8, level: input, paused: true })
  worker.postMessage({ type: 'down', x: 49, y: 0 })
  worker.postMessage({ type: 'tick' })
  recycle(second)
  const reset = await next()
  assert.equal(reset.sessionId, 8)
  assert.deepEqual(reset.hp, [1])
  assert.equal(reset.guards[0].hp, 1)
  assert.deepEqual([reset.casualties, reset.rosterRevision, reset.deaths.length], [0, 0, 0])
  assert.deepEqual([reset.count, reset.hits, reset.tick, reset.data.length], [0, 0, 0, 0])
  recycle(third)
  recycle(win)
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'resume' })
  worker.postMessage({ type: 'tick' })
  const resumed = await next()
  assert.equal(resumed.sessionId, 8)
  assert.equal(resumed.tick, 1)
  assert.equal(resumed.count, 0)
  assert.ok(new Float32Array(resumed.data.buffer).every(value => value === 0))

  recycle(reset)
  recycle(resumed)
  const mixed = {
    ...settlementUnit('humans', unit.greatsword),
    body: { ...guard.body, speed: 0 },
    powers: [
      { ...guard.attacks[0], damage: 1, impactTick: 2 },
      { ...infantry.attacks[0], trigger: 24 },
    ],
  }
  const mixedInput = resolveBattleInput({
    ...level, buildings: [{ x: -220, y: 0, maxHp: 120 }], guards: [{ x: 0, y: 0, creature: mixed }],
  }, catalog, slots)
  worker.postMessage({ type: 'load', sessionId: 9, level: mixedInput, paused: false })
  worker.postMessage({ type: 'down', x: 19, y: 0 })
  worker.postMessage({ type: 'stop' })
  worker.postMessage({ type: 'tick' })
  const load = await next(), spawn = await next(), windup = await next()
  assert.equal(windup.guards[0].attackTick, 0)
  assert.equal(windup.powerImpacts, undefined)
  for (let i = 0; i < 4; i++) worker.postMessage({ type: 'tick' })
  recycle(load)
  const switched = await next()
  assert.equal(switched.tick, 5)
  assert.equal(switched.guards[0].powerIndex, 1)
  assert.deepEqual(switched.powerImpacts.map(({ kind, faction, tick }) => [kind, faction, tick]), [
    ['forwardCircle', faction.enemy, 3],
  ])
  recycle(spawn)
  recycle(windup)
  recycle(switched)
})

test('a handbook pause finds the same wounded airborne troop after its packed slot moves', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const medic = settlementUnit('humans', unit.medic)
  const level = {
    ...flat, playerRace: 'humans', roster: [unit.worker, unit.greatswordElite],
    buildings: [{ x: 100, y: 70, kind: 'hut', maxHp: 1000, garrison: { range: 200, reloadTicks: 3, shots: 1 } }],
    guards: [{ x: 40, y: 0, creature: { ...medic, body: { ...medic.body, maxHp: 350 },
      behavior: { ...medic.behavior, aggro: 0, leash: 0 },
    } }],
  }
  async function brush(tool, x, y) {
    worker.postMessage({ type: 'select', tool })
    worker.postMessage({ type: 'down', x, y })
    worker.postMessage({ type: 'stop' })
    return next()
  }
  worker.postMessage({ type: 'prepare-defenses' })
  assert.deepEqual(await next(), { type: 'defenses-ready' })
  const input = resolveBattleInput(level, unitCatalogs.humans, level.roster)
  worker.postMessage({ type: 'load', sessionId: 9, level: input, paused: false })
  recycle(await next())
  recycle(await brush(unit.worker, -210, 110))
  const visible = await brush(unit.greatswordElite, 0, 0)
  const [removed, angel] = visible.troopIds
  assert.equal(visible.troopIds.buffer, visible.data.buffer)
  recycle(visible)

  recycle(await brush('eraser', -210, 110))
  const replacement = await brush(unit.worker, -210, 110)
  assert.equal(replacement.troopIds[0], angel)
  assert.notEqual(replacement.troopIds[1], removed)
  recycle(replacement)

  for (let t = 0; t < 16; t++) worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'pause', request: 1, troop: angel })
  worker.postMessage({ type: 'tick' })
  for (let t = 0; t < 3; t++) recycle(await next())
  const paused = await next()
  assert.equal(paused.pauseRequest, 1)
  assert.equal(paused.tick, 16)
  assert.deepEqual(paused.airborne, [0])
  assert.deepEqual(paused.inspectedTroop, { tool: unit.greatswordElite, hp: 712, airborne: true })
  const swing = paused.data[4]
  recycle(paused)

  worker.postMessage({ type: 'pause', request: 2, troop: removed })
  const missing = await next()
  assert.equal(missing.pauseRequest, 2)
  assert.equal(missing.tick, 16)
  assert.equal(missing.inspectedTroop, undefined)
  recycle(missing)

  worker.postMessage({ type: 'resume' })
  worker.postMessage({ type: 'tick' })
  const resumed = await next()
  assert.equal(resumed.tick, 17)
  assert.equal(resumed.data[4], swing + 1)
  assert.deepEqual(resumed.airborne, [0])
  assert.equal(resumed.inspectedTroop, undefined)
})

test('handbook pauses confirm the latest requested frame with queued ticks and a preceding cast', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const level = {
    ...post,
    spells: new Set(['haste']),
    buildings: [{ x: 0, y: 0, material: 'wood', maxHp: 100 }],
    towers: [{ x: 160, y: 120, kind: 'barracks', maxHp: 100 }],
    guards: [{ x: 160, y: 120, creature: guard, reserveFor: 0 }],
  }
  worker.postMessage({ type: 'prepare-defenses' })
  assert.deepEqual(await next(), { type: 'defenses-ready' })
  const input = resolveBattleInput(level, unitCatalogs.humans, [troop.infantry])
  worker.postMessage({ type: 'load', sessionId: 9, level: input, paused: true })
  const initial = await next()

  worker.postMessage({ type: 'pause' })
  worker.postMessage({ type: 'pause', request: 1 })
  const fromArmy = await next()
  assert.equal(fromArmy.pauseRequest, 1)
  assert.equal(fromArmy.tick, initial.tick)
  assert.deepEqual(fromArmy.training, initial.training)

  worker.postMessage({ type: 'resume' })
  worker.postMessage({ type: 'down', x: 49, y: 0 })
  worker.postMessage({ type: 'stop' })
  const beforeCast = await next()
  assert.equal(beforeCast.count, 1)
  assert.equal(beforeCast.castAt.haste, undefined)

  const ticks = 1 + infantry.attacks[0].impactTick
  for (let i = 0; i < ticks; i++) worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'cast', spell: 'haste' })
  worker.postMessage({ type: 'pause', request: 2 })
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'pause', request: 3 })
  recycle(initial)

  const paused = await next()
  assert.equal(paused.sessionId, 9)
  assert.equal(paused.pauseRequest, 3)
  assert.equal(paused.tick, ticks)
  assert.equal(paused.castAt.haste, ticks)
  assert.equal(paused.training[0], fromArmy.training[0] - ticks)
  assert.equal(paused.hp[0], beforeCast.hp[0] - infantry.attacks[0].damage)

  recycle(fromArmy)
  recycle(beforeCast)
  worker.postMessage({ type: 'pause' })
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'pause', request: 4 })
  const reopened = await next()
  assert.equal(reopened.pauseRequest, 4)
  assert.equal(reopened.tick, paused.tick)
  assert.deepEqual(reopened.castAt, paused.castAt)
})
