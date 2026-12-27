import assert from 'node:assert/strict'
import { on } from 'node:events'
import test from 'node:test'
import { Worker } from 'node:worker_threads'
import { generateLevel } from '../src/generation/level.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { radius, stride, swingTicks, towerRadius } from '../src/world.ts'

const pair = {
  ...generateLevel(42, 2),
  buildings: [{ x: -120, y: 20, maxHp: 2 }, { x: 120, y: 20, maxHp: 1 }],
}

function sweep(stroke, from, to) {
  stroke.sample({ type: 'down', ...from })
  stroke.sample({ type: 'up', ...to })
}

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
  assert.deepEqual(before.hp, [2, 1])
  assert.deepEqual(impact.hp, [2, 0])
  assert.equal(impact.data[4], 7)
  assert.equal(impact.hits, 1)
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
  assert.deepEqual(hit.hp, [2, 0])
  horde.spawn(pair.buildings[1])
  horde.advance()
  const moving = horde.snapshot(hit.data.buffer)
  assert.equal(moving.data.buffer, hit.data.buffer)
  assert.equal(moving.count, 13)
  for (let i = 4; i < moving.data.length; i += stride) assert.equal(moving.data[i], -1)
  for (let t = 0; t < 200 && !horde.cleared; t++) horde.advance()
  assert.equal(horde.snapshot().hits, 3)
})

test('a swept and held brush feeds a crowd without stacking or penetrating intact keeps', () => {
  const level = generateLevel(123, 100)
  const horde = createHorde(level, 11)
  const stroke = createStroke(horde.spawn)
  sweep(stroke, { x: -300, y: 0 }, { x: 300, y: 0 })
  stroke.sample({ type: 'down', x: 0, y: level.height / 2 + 30 })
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
  assert.equal(end.hits, level.buildings.reduce((n, b) => n + b.maxHp, 0))
})

test('one tap clears each of 100 consecutive generated levels without further input', () => {
  for (let n = 1; n <= 100; n++) {
    const level = generateLevel(42, n)
    const horde = createHorde(level, n)
    const point = { x: 0, y: level.height / 2 - 10 }
    sweep(createStroke(horde.spawn), point, point)
    for (let t = 0; t < 6000 && !horde.cleared; t++) horde.advance()
    const final = horde.snapshot()
    assert.equal(final.count, 1)
    assert.ok(horde.cleared, `Stalled on level ${n}`)
    assert.deepEqual(final.hp, level.buildings.map(() => 0))
    assert.equal(final.hits, level.buildings.reduce((sum, b) => sum + b.maxHp, 0))
  }
})

test('the worker delivers victory and reset with all three buffers in flight', { timeout: 5000 }, async t => {
  const url = new URL('../src/simulation/worker.ts', import.meta.url)
  const bridge = `
    import { parentPort } from 'node:worker_threads'
    globalThis.self = globalThis
    globalThis.postMessage = (snapshot, options) => parentPort.postMessage(snapshot, options.transfer)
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

  const level = { ...generateLevel(42, 1), buildings: [{ x: 0, y: 0, maxHp: 1 }] }
  worker.postMessage({ type: 'down', x: 100, y: 0 })
  worker.postMessage({ type: 'load', sessionId: 7, level })
  worker.postMessage({ type: 'down', x: 49, y: 0 })
  worker.postMessage({ type: 'tick' })
  const first = await next(), second = await next(), third = await next()
  assert.equal(first.sessionId, 7)
  assert.equal(first.count, 0)
  for (let i = 0; i < 7; i++) worker.postMessage({ type: 'tick' })
  recycle(first)
  const win = await next()
  assert.equal(win.sessionId, 7)
  assert.equal(win.count, 1)
  assert.deepEqual(win.hp, [0])
  assert.equal(win.hits, 1)

  worker.postMessage({ type: 'load', sessionId: 8, level })
  recycle(second)
  const reset = await next()
  assert.equal(reset.sessionId, 8)
  assert.deepEqual(reset.hp, [1])
  assert.deepEqual([reset.count, reset.hits, reset.tick, reset.data.length], [0, 0, 0, 0])
  recycle(third)
  recycle(win)
  worker.postMessage({ type: 'tick' })
  const resumed = await next()
  assert.equal(resumed.sessionId, 8)
  assert.ok(resumed.tick > 0)
  assert.equal(resumed.count, 0)
  assert.ok(new Float32Array(resumed.data.buffer).every(value => value === 0))
})
