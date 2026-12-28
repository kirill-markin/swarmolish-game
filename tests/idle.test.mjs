import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas } from '@napi-rs/canvas'
import { guard, settlementUnit, troop } from '../src/content/creatures.ts'
import { unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { guardFrame } from '../src/rendering/guard.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { directions, movementFrame } from '../src/rendering/troop.ts'
import { hellguard } from '../src/rendering/unit-elites.ts'
import { model } from '../src/rendering/unit-projection.ts'
import { unitAnimationFrame, unitAtlas, unitParts } from '../src/rendering/unit-sheet.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { stride } from '../src/world.ts'

test('each waiting soldier gets short gestures on an independent schedule', () => {
  const counts = new Uint16Array(1800)
  const poses = new Set()
  for (let n = 0; n < 1000; n++) {
    let last = 0, length = 0
    for (let age = 0; age < counts.length; age++) {
      const frame = movementFrame(n % 40 * 9, Math.floor(n / 40) * 9, -42, 42 + age)
      if (frame === 0) {
        if (length) assert.equal(length, 15)
        length = 0
        continue
      }
      if (!length) {
        assert.ok(age >= 18)
        if (last) assert.ok(age - last >= 180 && age - last <= 420)
        last = age
      }
      poses.add(frame)
      counts[age]++
      length++
    }
    assert.ok(last > counts.length - 421)
  }
  assert.deepEqual(poses, new Set([8, 9, 10, 11]))
  assert.ok(Math.max(...counts) < 100)
  const mean = counts.reduce((a, b) => a + b) / counts.length
  assert.ok(mean > 45 && mean < 55)
})

test('queued troops settle and resume walking when a keep falls, while a resting guard reacts immediately', () => {
  const level = {
    seed: 1, version: 2, number: 1, width: 900, height: 900, towers: [],
    buildings: [{ x: 0, y: 0, material: 'wood', maxHp: 1600 }, { x: 300, y: 0, maxHp: 40000 }],
    guards: [{ x: 0, y: 300, creature: guard }],
  }
  const horde = createHorde(level, 1)
  for (let x = 55; x <= 145; x += 9) {
    for (let y = -45; y <= 45; y += 9) horde.spawn({ x, y })
  }
  const waiting = new Set()
  let resumed = false, guardGestured = false
  for (let t = 0; t < 900; t++) {
    horde.advance()
    const { tick, data, hp, guards: [g] } = horde.snapshot()
    if (guardFrame(g, guard.attacks[0], tick) >= 14) guardGestured = true
    for (let i = 0; i < data.length; i += stride) {
      const phase = data[i + 3]
      if (data[i + 4] >= 0) {
        assert.ok(phase >= 0)
        continue
      }
      const frame = movementFrame(data[i], data[i + 1], phase, tick)
      if (hp[0] && frame >= 8) waiting.add(i)
      if (!hp[0] && waiting.has(i) && frame > 0 && frame < 4) resumed = true
    }
  }
  assert.ok(resumed && guardGestured)
  horde.select(troop.archer)
  horde.spawn({ x: 20, y: 300 })
  horde.advance()
  const { guards: [g], tick } = horde.snapshot()
  assert.equal(g.idleTicks, 0)
  assert.equal(guardFrame(g, guard.attacks[0], tick), 6)
})

test('legacy elite snapshots select attack frames from the current sprite layout', () => {
  for (const race of ['humans', 'demons']) {
    for (const id of [unit.greatsword, unit.greatswordVeteran, unit.greatswordElite]) {
      const { art, powers: [power] } = settlementUnit(race, id)
      const recorded = { id, appearance: { kind: 'armoredGuard' }, x: 0, y: 0,
        attackTick: power.impactTick, runPhase: -1, idleTicks: 0 }
      const frame = unitAnimationFrame(art, recorded, power, 20)
      assert.equal(frame, id === unit.greatsword ? 12 : 6)
      const [body, head] = unitParts(art, 3, frame)
      assert.ok(body)
      assert.equal(!!head, id === unit.greatsword)
    }
  }
})

test('the Hellguard full strike fits its packed frame at every angle', () => {
  Object.assign(globalThis, { OffscreenCanvas: Canvas })
  const atlas = unitAtlas(unitCatalogs.demons)
  const frame = 6, pad = 12
  for (let d = 0; d < directions; d++) {
    const [{ u, v, width, height, left, feet }] = unitParts(unitFor('demons', unit.greatswordVeteran).art, d, frame)
    const uncut = pixels(width + pad * 2, height + pad * 2)
    const packed = pixels(uncut.canvas.width, uncut.canvas.height)
    uncut.ctx.translate(left + pad, feet + pad)
    hellguard(model(uncut, d * 2 * Math.PI / directions), frame)
    packed.ctx.drawImage(atlas, u, v, width, height, pad, pad, width, height)
    const read = ({ canvas, ctx }) => Buffer.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
    assert.ok(read(packed).equals(read(uncut)), 'Hellguard strike clipped at direction ' + d)
  }
})
