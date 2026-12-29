import assert from 'node:assert/strict'
import { on } from 'node:events'
import test from 'node:test'
import { Worker } from 'node:worker_threads'
import { unit, unitCatalogs } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { firstBattle } from '../src/generation/opening-level.ts'
import { enoughEraserTargets } from '../src/lesson.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { isVictory, stride, troopSpacing } from '../src/world.ts'

test('a brush stroke replaces other troops but skips a whole placement if one ally matches', () => {
  const battle = createHorde({ ...firstBattle(42), playerRace: 'demons' }, 1)
  const stroke = createStroke(battle.spawn)
  const start = { x: 100, y: 0 }
  const end = { x: start.x + troopSpacing, y: 0 }
  battle.spawn(start)
  battle.spawn(end)
  battle.select(unit.infantry)
  stroke.sample({ type: 'down', ...start })
  stroke.sample({ type: 'move', ...end })
  stroke.sample({ type: 'up', ...end })
  const painted = battle.snapshot()
  assert.equal(painted.count, 2)
  assert.equal(painted.erasures.length, 2)
  for (const id of painted.troopIds) assert.equal(battle.inspect(id).tool, unit.infantry)

  battle.select(unit.worker)
  battle.spawn({ x: 92, y: 0 })
  const before = battle.snapshot()
  battle.select(unit.infantry)
  stroke.sample({ type: 'down', x: 96, y: 0 })
  assert.deepEqual(battle.snapshot().troopIds, before.troopIds)
  assert.equal(battle.snapshot().erasures.length, 2)
})

test('a large summon removes only overlapping allies and a blocked summon removes none', () => {
  const battle = createHorde({ ...firstBattle(42), playerRace: 'humans' }, 1)
  for (const x of [85, 100, 110, 117, 180, 375]) battle.spawn({ x, y: 0 })
  const before = battle.snapshot()
  assert.equal(before.count, 6)
  battle.select(unit.greatsword)
  battle.spawn({ x: 375, y: 0 })
  battle.spawn({ x: 100, y: 0 })
  battle.spawn({ x: 180, y: 0 })
  const after = battle.snapshot()
  assert.equal(after.count, 4)
  assert.equal(after.erasures.length, 3)
  assert.equal(after.casualties, 0)
  assert.equal(after.deaths.length, 0)
  for (const id of before.troopIds.slice(3)) assert.ok(after.troopIds.includes(id))
  assert.equal(battle.inspect(after.troopIds.at(-1)).tool, unit.greatsword)
})

test('a lone Imp attacks straight ahead and reinforcements spread around the hut', () => {
  const level = firstBattle(42)
  const hut = { ...level.buildings[0], garrison: undefined }
  const battle = createHorde({ ...level, playerRace: 'demons', buildings: [hut] }, 1)
  battle.spawn({ x: 60, y: 0 })
  for (let tick = 0; tick < 30; tick++) battle.advance()
  const first = battle.snapshot()
  assert.ok(first.hp[0] < hut.maxHp)
  assert.equal(first.data[1], 0)

  for (let i = 0; i < 24; i++) battle.spawn({ x: 60 + i * 8, y: 0 })
  for (let tick = 0; tick < 150; tick++) battle.advance()
  const crowd = battle.snapshot()
  assert.deepEqual(crowd.data.slice(0, 2), first.data.slice(0, 2))
  assert.ok(crowd.data.some((x, i) => i % stride === 0 && x < 0 && crowd.data[i + 4] >= 0))
})

test('drawing a horde wins generated battles only after the structures and defenders fall', () => {
  for (const number of [2, 5]) {
    const level = generateLevel(42, number)
    const battle = createHorde(level, number)
    const stroke = createStroke(battle.spawn)
    const gateStroke = createStroke(battle.spawn)
    let frame = battle.snapshot()
    let defendersOutlastedStructures = false
    for (let tick = 0; tick < 6000 && !battle.cleared; tick++) {
      const x = (level.width / 2 - 20) * (1 - Math.abs(tick % 60 - 30) / 15)
      const side = number === 5 && tick >= 3400 ? -1 : 1
      const y = side * (level.height / 2 - 28 - 25 * Math.sin(tick / 23))
      stroke.sample({ type: tick ? 'move' : 'down', x, y })
      stroke.hold()
      if (level.fort && frame.hp[level.fort.keep] && tick % 8 === 0) {
        const { x, y } = level.fort.gate
        gateStroke.sample({ type: 'down', x: x - 13, y: y + 13 })
        gateStroke.sample({ type: 'up', x: x + 13, y: y + 13 })
      }
      battle.advance()
      frame = battle.snapshot(frame.data.buffer)
      if (frame.hp.every(hp => hp === 0) && frame.guards.some(guard => guard.hp > 0)) {
        defendersOutlastedStructures = true
        assert.equal(battle.cleared, false)
        assert.equal(isVictory(frame), false)
      }
    }
    assert.ok(battle.cleared, `The brush stalled at difficulty ${number}`)
    assert.ok(isVictory(frame))
    assert.ok(frame.hp.every(hp => hp === 0))
    assert.ok(frame.guards.every(guard => guard.hp === 0))
    assert.ok(frame.casualties > 0)
    if (number === 2) assert.ok(defendersOutlastedStructures)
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

test('the worker pauses a live stroke, resumes the same army, delivers victory and resets on replay', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.humans
  const roster = [catalog.opening.starter]
  const level = resolveBattleInput({ ...firstBattle(42), playerRace: catalog.race, roster }, catalog, roster)
  worker.postMessage({ type: 'load', sessionId: 7, level, paused: true })
  const initial = await next()
  const startingFrame = structuredClone(initial)
  worker.postMessage({ type: 'down', x: -180, y: 48 })
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'pause', request: 1 })
  const waiting = await next()
  assert.equal(waiting.pauseRequest, 1)
  assert.equal(waiting.tick, 0)
  assert.equal(waiting.count, 0)

  worker.postMessage({ type: 'resume' })
  worker.postMessage({ type: 'down', x: -180, y: 48 })
  const drawn = await next()
  assert.equal(drawn.count, 1)
  worker.postMessage({ type: 'move', x: -100, y: 48 })
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'pause' })
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'down', x: -250, y: 48 })
  worker.postMessage({ type: 'pause', request: 2 })
  worker.postMessage({ type: 'pause', request: 3 })
  recycle(initial)

  const paused = await next()
  assert.equal(paused.sessionId, 7)
  assert.equal(paused.pauseRequest, 3)
  assert.equal(paused.tick, 1)
  assert.ok(paused.count > 1)
  const army = [...paused.troopIds]
  for (let i = 0; i < paused.data.length; i += stride) assert.ok(paused.data[i] >= -180)

  recycle(waiting)
  recycle(drawn)
  worker.postMessage({ type: 'resume' })
  for (let tick = 0; tick < 8; tick++) {
    worker.postMessage({ type: 'tick' })
    const resumed = await next()
    assert.equal(resumed.sessionId, paused.sessionId)
    assert.equal(resumed.tick, paused.tick + tick + 1)
    assert.deepEqual([...resumed.troopIds], army)
    assert.notDeepEqual(resumed.data, paused.data)
    recycle(resumed)
  }
  recycle(paused)

  worker.postMessage({ type: 'down', x: -180, y: 70 })
  for (let tick = 0; tick < 1500; tick++) {
    if (tick % 20 === 0) worker.postMessage({ type: 'move', x: tick % 40 ? -180 : 180, y: 70 })
    worker.postMessage({ type: 'tick' })
  }
  const buffered = [await next(), await next(), await next()]
  assert.ok(buffered.every(frame => !isVictory(frame)))
  recycle(buffered[0])
  const victory = await next()
  assert.equal(victory.sessionId, 7)
  assert.ok(isVictory(victory), `Opening farm reached tick ${victory.tick} with ${victory.hp[0]} HP left`)

  worker.postMessage({ type: 'load', sessionId: 8, level, paused: true })
  recycle(buffered[1])
  assert.deepEqual(await next(), { ...startingFrame, sessionId: 8 })
})

test('roaming retains a damaged settlement, pauses movement and erases only distant summons', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.demons
  const roster = [catalog.opening.starter]
  const level = { ...resolveBattleInput({ ...firstBattle(42), playerRace: catalog.race, roster }, catalog, roster), roaming: true }
  async function frame(command) {
    worker.postMessage(command)
    const snapshot = await next()
    const result = structuredClone(snapshot)
    recycle(snapshot)
    return result
  }
  const load = { type: 'load', site: 0, sessionId: 1, level, paused: false }
  const opening = await frame(load)
  const far = await frame({ type: 'down', x: -370, y: 145 })
  assert.equal(far.count, 1)
  worker.postMessage({ type: 'expand', field: { width: 3000, height: 3000, terrain: undefined } })
  const limit = 1200 + level.sites[0].radius
  const outside = await frame({ type: 'down', x: limit + 1, y: 0 })
  assert.equal(outside.count, 2)
  await frame({ type: 'down', x: -limit, y: 0 })
  for (let x = 45; x <= 95; x += 10) await frame({ type: 'down', x, y: 0 })
  worker.postMessage({ type: 'stop' })
  let damaged
  for (let i = 0; i < 80; i++) {
    damaged = await frame({ type: 'tick' })
    if (damaged.hp[0] < opening.hp[0]) break
  }
  assert.ok(damaged.hp[0] < opening.hp[0])
  assert.ok(Math.hypot(...damaged.data.slice(0, 2)) < Math.hypot(-370, 145))
  assert.deepEqual([...damaged.data.slice(stride, stride + 2)], [limit + 1, 0])
  assert.ok(damaged.data[2 * stride] > -limit)
  worker.postMessage({ type: 'pause' })
  worker.postMessage({ type: 'tick' })
  const zoomed = await frame({ type: 'zoom-out' })
  assert.equal(zoomed.tick, damaged.tick)
  assert.equal(zoomed.count, damaged.count - 1)
  assert.equal(zoomed.erasures.length, 1)
  assert.equal(zoomed.erasures[0].x, limit + 1)
  assert.equal(zoomed.casualties, damaged.casualties)
  const other = await frame({ ...load, site: 34, sessionId: 2 })
  assert.deepEqual(other.hp, opening.hp)
  const restored = await frame({ ...load, sessionId: 3 })
  assert.deepEqual(restored.hp, damaged.hp)
  assert.equal(restored.tick, damaged.tick)
  assert.deepEqual(restored.data, zoomed.data)
  assert.equal(restored.sessionId, 3)
  const humans = unitCatalogs.humans
  const recruits = [humans.opening.starter, humans.opening.frontline]
  const equipped = resolveBattleInput({ ...firstBattle(42), playerRace: humans.race, roster: recruits }, humans, recruits)
  const switched = await frame({ ...load, sessionId: 4, level: { ...equipped, roaming: true } })
  assert.equal(switched.count, restored.count)
  assert.deepEqual(switched.hp, restored.hp)
  worker.postMessage({ type: 'select', tool: humans.opening.frontline })
  const reinforced = await frame({ type: 'down', x: -1100, y: 0 })
  assert.equal(reinforced.count, switched.count + 1)
})

test('the Eraser lesson freezes a reachable group through menus and counts only a real hit', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.demons
  const roster = [catalog.opening.starter]
  const level = resolveBattleInput({ ...firstBattle(42), playerRace: catalog.race, roster }, catalog, roster)
  const send = command => worker.postMessage(command)
  send({ type: 'load', sessionId: 1, level, paused: false })
  recycle(await next())
  send({ type: 'down', x: -220, y: 48 })
  recycle(await next())
  send({ type: 'move', x: -60, y: 48 })
  send({ type: 'eraser-lesson', active: true })
  const frozen = await next()
  assert.equal(frozen.eraserLesson, 'ready')
  const view = { cx: 300, cy: 200, w: 600, h: 400 }
  const area = { left: 10, right: 520, top: 80, bottom: 270 }
  const origin = { x: 1000, y: 900 }
  assert.ok(enoughEraserTargets(frozen, view, origin, [], area))
  const shifted = { ...view, cy: 260 }
  assert.ok(!enoughEraserTargets(frozen, shifted, origin, [], area))
  const outside = Array.from({ length: 10 }, (_, i) => ({ x: origin.x + i * 10, y: origin.y - 100 }))
  assert.ok(enoughEraserTargets(frozen, shifted, origin, outside, area))
  outside[0].erased = 1
  assert.ok(!enoughEraserTargets(frozen, shifted, origin, outside, area))
  const count = frozen.count
  recycle(frozen)
  send({ type: 'tick' })
  send({ type: 'down', x: 200, y: 48 })
  send({ type: 'select', tool: 'eraser' })
  send({ type: 'pause' })
  send({ type: 'down', x: -160, y: 48 })
  send({ type: 'resume' })
  send({ type: 'tick' })
  send({ type: 'down', x: -160, y: 150 })
  const miss = await next()
  assert.equal(miss.tick, 0)
  assert.equal(miss.count, count)
  assert.equal(miss.eraserLesson, 'ready')
  recycle(miss)
  send({ type: 'move', x: -160, y: 48 })
  const hit = await next()
  assert.equal(hit.eraserLesson, 'erased')
  assert.equal(hit.tick, 0)
  assert.ok(hit.count < count)
  assert.equal(hit.casualties, 0)
  recycle(hit)
  send({ type: 'eraser-lesson', active: false })
  const released = await next()
  assert.equal(released.eraserLesson, undefined)
  recycle(released)
  send({ type: 'tick' })
  assert.equal((await next()).tick, 1)
})
