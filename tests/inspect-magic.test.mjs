import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectMagic } from '../src/input/inspect-magic.ts'
import { schedule, visibleFields } from '../src/simulation/world-magic.ts'

test('inspection follows a bent ice wall, its overview emblem and the shared spell clock', () => {
  const start = { x: 120, y: -300 }, bend = { x: 180, y: -300 }, end = { x: 180, y: -240 }
  const spells = new Set(['iceWall'])
  const fields = visibleFields(schedule({ spells }, {}, 0, 'iceWall', start, end, [start, bend, end]), 10)
  const pick = (point, zoom, tick) => inspectMagic(point, fields, tick, { x: 170, y: -150, zoom }, 800, 600, false)
  assert.equal(pick(bend, 4, 10), 'iceWall')
  assert.equal(pick({ x: 120, y: -240 }, 4, 10), undefined)
  assert.equal(pick({ x: 120, y: -600 }, .1, 10), 'iceWall')
  assert.equal(pick(bend, 4, fields[0].until), undefined)
})
