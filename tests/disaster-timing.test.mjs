import assert from 'node:assert/strict'
import test from 'node:test'
import { spellStats } from '../src/content/spells.ts'
import { disasterProgress, meteorImpact } from '../src/rendering/disaster-timing.ts'

test('Moonfall leaves the world intact until the moon hits at 1.61 seconds', () => {
  const { duration } = spellStats('moonfall')
  const progress = ms => disasterProgress('moonfall', ms / (duration * 1000), 0)
  assert.equal(progress(0), 0)
  assert.equal(progress(1609), 0)
  assert.equal(progress(1610), 1)
  assert.equal(progress(7000), 1)
})

test('Armageddon counts each strike on its painted contact frame and catches up after skipped frames', () => {
  const { count } = spellStats('armageddon')
  const progress = t => disasterProgress('armageddon', t, count)
  for (let i = 0; i < count; i++) {
    const hit = meteorImpact(i, count)
    assert.equal(progress(hit - Number.EPSILON), i / count)
    assert.equal(progress(hit), (i + 1) / count)
  }
  assert.deepEqual([0, .14, .5, 1].map(progress), [0, 1 / count, .5, 1])
})
