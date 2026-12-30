import assert from 'node:assert/strict'
import test from 'node:test'
import { bindHomeHint } from '../src/input/home-hint.ts'

test('Home hints require sustained reversals, stop on calm movement and have a cooldown and a time limit', t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'] })
  let view = { x: 0, y: 0, zoom: .01 }
  let visible = false
  let reminders = 0
  const hint = bindHomeHint(() => view, value => {
    visible = value
    if (value) reminders++
  })
  function move(x, zoom) {
    hint.start()
    view = { x, y: 0, zoom }
    t.mock.timers.tick(250)
  }

  for (let i = 0; i < 32; i++) move(i * 20000, .01)
  for (let i = 0; i < 32; i++) move(i % 2 * 1000, .01)
  assert.equal(reminders, 0)

  t.mock.timers.tick(1500)
  for (let i = 0; i < 11; i++) move(i % 2 * 20000, .01)
  assert.equal(visible, false)
  move(20000, .01)
  assert.equal(visible, true)
  for (let i = 1; i <= 4; i++) move(20000 + i * 100, .01)
  assert.equal(visible, false)

  const zoom = () => {
    for (let i = 0; i < 16; i++) move(0, i % 2 ? .01 : .02)
  }
  zoom()
  assert.equal(reminders, 1)
  t.mock.timers.tick(60_000)
  zoom()
  assert.equal(visible, true)
  zoom()
  assert.equal(visible, false)
  t.mock.timers.tick(60_000)
  zoom()
  assert.equal(visible, true)
  t.mock.timers.tick(1000)
  assert.equal(visible, false)
})
