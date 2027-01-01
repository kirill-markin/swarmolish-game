import assert from 'node:assert/strict'
import test from 'node:test'
import { unitCatalogs } from '../src/content/units.ts'
import { createGameMetrics } from '../src/game-metrics.ts'
import { createKingdomStats } from '../src/kingdom-stats.ts'

test('battle metrics count each delta once and exclude paused frames', () => {
  const events = [], playing = []
  const metrics = createGameMetrics((name, data) => events.push({ name, data }), active => playing.push(active))
  const stats = createKingdomStats(undefined, metrics.observe)
  metrics.ready(false)
  stats.summon('Imp')
  stats.receive(new Map([['army', 50], ['summoned:Imp', 49], ['destroyed:Hut', 2]]))
  for (const { order } of Object.values(unitCatalogs)) for (const { name } of order) stats.summon(name)
  metrics.ready(false)
  for (let time = 0; time <= 30_000; time += 20) metrics.frame(time)
  metrics.playing(false)
  metrics.frame(90_000)
  metrics.playing(true)
  stats.receive(new Map([['destroyed:Hut', 1]]))
  metrics.playing(false)

  const data = name => events.filter(event => event.name === name).map(event => event.data)
  assert.deepEqual(playing, [true, false, true, false])
  assert.equal(data('game_ready').length, 1)
  assert.equal(data('army_drawn').length, 1)
  assert.equal(data('building_destroyed').length, 1)
  assert.deepEqual(data('performance_sample'), [{ frames: 1500, elapsedMs: 30_000, fps: 50 }])
  const totals = new Map()
  for (const { counts } of data('combat_totals')) {
    assert.ok(Object.keys(counts).length <= 12)
    for (const [key, count] of Object.entries(counts)) totals.set(key, (totals.get(key) ?? 0) + count)
  }
  assert.deepEqual(totals, stats.totals())
})

test('opting in starts a clean window during a running battle', () => {
  const events = []
  const metrics = createGameMetrics((name, data) => events.push([name, data]), () => {})
  metrics.ready(false)
  metrics.observe('summoned:Imp', 42)
  metrics.frame(0)
  metrics.frame(6500)
  events.length = 0
  metrics.reset()
  metrics.observe('summoned:Imp', 1)
  metrics.frame(7100)
  metrics.playing(false)
  assert.deepEqual(events, [['army_drawn', {}], ['combat_totals', { counts: { 'summoned:Imp': 1 } }]])
})
