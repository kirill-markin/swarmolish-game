import assert from 'node:assert/strict'
import test from 'node:test'
import { legacyTotals, readTotals } from '../src/stat-content.ts'
import { buildingCatalogs } from '../src/content/buildings.ts'
import { unitCatalogs } from '../src/content/units.ts'
import { createGameMetrics } from '../src/game-metrics.ts'
import { createKingdomStats } from '../src/kingdom-stats.ts'

test('battle metrics count each delta once and exclude paused frames', () => {
  const events = [], playing = []
  const metrics = createGameMetrics((name, data) => events.push({ name, data }), active => playing.push(active))
  const stats = createKingdomStats(undefined, metrics.observe)
  metrics.ready(false)
  metrics.showLesson('draw')
  metrics.showLesson('draw')
  stats.summon(18792)
  stats.receive(new Map([['army', 50], ['summoned:18792', 49], ['destroyed:1723', 2]]))
  for (const { order } of Object.values(unitCatalogs)) for (const { contentId } of order) stats.summon(contentId)
  metrics.ready(false)
  for (let time = 0; time <= 30_000; time += 20) metrics.frame(time)
  metrics.frame(30_082.75)
  metrics.frame(30_132.75)
  metrics.frame(30_183)
  metrics.showLesson('erase')
  metrics.erase(10)
  metrics.erase(5)
  metrics.playing(false, 'menu')
  metrics.frame(90_000)
  metrics.playing(true)
  metrics.frame(95_000)
  metrics.frame(95_020)
  stats.receive(new Map([['destroyed:1723', 1]]))
  metrics.playing(false)

  const data = name => events.filter(event => event.name === name).map(event => event.data)
  assert.deepEqual(playing, [true, false, true, false])
  assert.equal(data('game_ready').length, 1)
  assert.deepEqual(data('lesson_started'), [{ lesson: 'draw' }, { lesson: 'erase' }])
  assert.deepEqual(data('troops_erased'), [{ count: 15 }])
  assert.equal(data('army_drawn').length, 1)
  assert.equal(data('building_destroyed').length, 1)
  assert.deepEqual(data('performance_sample'), [
    { frames: 1500, elapsedMs: 30_000, fps: 50, slowFrames: 0, maxFrameMs: 20 },
    { frames: 3, elapsedMs: 183, fps: 16, slowFrames: 2, maxFrameMs: 83 },
    { frames: 1, elapsedMs: 20, fps: 50, slowFrames: 0, maxFrameMs: 20 },
  ])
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
  metrics.observe('summoned:18792', 42)
  metrics.frame(0)
  metrics.frame(6500)
  metrics.showLesson('draw')
  metrics.erase(7)
  events.length = 0
  metrics.reset()
  metrics.observe('summoned:18792', 1)
  metrics.frame(7100)
  metrics.playing(false)
  assert.deepEqual(events, [['lesson_started', { lesson: 'draw' }], ['army_drawn', {}], ['combat_totals', { counts: { 'summoned:18792': 1 } }]])
})

test('legacy aliases preserve combat totals across all catalogs and mixed save formats', () => {
  const local = new Map([['hits:fire', 1], ['summoned:Imp:custom', 3]])
  for (const { order } of Object.values(unitCatalogs)) for (const spec of order) local.set('summoned:' + spec.contentId, 1)
  for (const { byId } of Object.values(buildingCatalogs)) for (const spec of byId.values()) local.set('destroyed:' + spec.contentId, 1)
  const wire = legacyTotals([...local, ['summoned:Imp', 2]])
  assert.equal(wire.get('summoned:Imp'), 3)
  assert.equal(wire.get('destroyed:Hut'), 1)
  local.set('summoned:18792', 3)
  assert.deepEqual(readTotals(wire), local)
})

test('completed strokes aggregate once per window and do not cross a change in sharing', () => {
  const events = []
  const metrics = createGameMetrics((name, data) => events.push([name, data]), () => {})
  const stroke = { durationMs: 260, summoned: 4, cap: true, range: false, cooldown: false }
  metrics.brush(stroke)
  const generation = metrics.generation
  metrics.reset()
  assert.notEqual(metrics.generation, generation)
  metrics.brush(stroke)
  metrics.brush({ ...stroke, summoned: 0, range: true })
  metrics.flush()
  metrics.flush()
  assert.deepEqual(events, [['brush_totals', { attempts: 2, durationMs: 520, summoned: 4, empty: 1, range: 1, cap: 2, cooldown: 0 }]])
})
