import assert from 'node:assert/strict'
import test from 'node:test'
import { createWarmUp } from '../src/warm-up.ts'

function setup(overrides) {
  const log = [], failures = [], pauses = []
  const step = name => async () => { log.push(name) }
  const warmUp = createWarmUp({
    currentArt: step('humans'), laterScreens: [step('map'), step('upgrades')], victoryMap: step('victory'),
    nextBattle: step('next'), laterArt: step('demons'), extras: [step('sounds'), step('menu')], ...overrides,
  }, paused => pauses.push(paused), reason => failures.push(reason.message))
  let time = 0
  async function play(frames, interval, focused) {
    for (let i = 0; i < frames; i++) {
      warmUp.frame(time += interval, focused)
      await new Promise(setImmediate)
    }
  }
  return { warmUp, log, failures, pauses, play }
}

const order = ['humans', 'map', 'upgrades', 'victory', 'next', 'demons', 'sounds', 'menu']

test('steps run in order, one at a time, and a failure does not stop the rest', async () => {
  let finish
  const { warmUp, log, failures, play } = setup({
    currentArt: () => new Promise(resolve => { finish = resolve }),
    victoryMap: async () => { throw new Error('offline') },
  })
  warmUp.restart(undefined)
  await play(100, 16, true)
  assert.deepEqual(log, [])
  finish()
  await play(20, 16, true)
  assert.deepEqual(log, order.filter(name => name !== 'humans' && name !== 'victory'))
  assert.deepEqual(failures, ['offline'])
})

test('nothing starts while frames run slow or the window is blurred', async () => {
  for (const [interval, focused] of [[40, true], [16, false]]) {
    const { warmUp, log, pauses, play } = setup({})
    await play(60, 16, true)
    warmUp.restart(undefined)
    await play(10, interval, focused)
    const started = log.length
    await play(60, interval, focused)
    assert.equal(log.length, started)
    assert.ok(started < order.length)
    assert.equal(pauses.at(-1), true)
    await play(60, 16, true)
    assert.deepEqual(log, order)
    assert.equal(pauses.at(-1), false)
  }
})

test('a display capped at 30 frames per second still warms up', async () => {
  const { warmUp, log, play } = setup({})
  warmUp.restart(undefined)
  await play(60, 1000 / 30, true)
  assert.deepEqual(log, order)
})

test('a chosen battle goes first and ends the earlier pass', async () => {
  const { warmUp, log, play } = setup({
    currentArt: async calm => {
      log.push('humans')
      await calm()
      log.push('slice')
    },
  })
  warmUp.restart(undefined)
  await play(60, 16, false)
  while (!log.length) await play(1, 16, true)
  warmUp.restart(async () => { log.push('chosen') })
  await play(60, 16, true)
  assert.deepEqual(log, ['humans', 'chosen', 'humans', 'slice', 'map', 'upgrades', 'demons', 'sounds', 'menu'])
})
