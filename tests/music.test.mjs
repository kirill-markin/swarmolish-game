import assert from 'node:assert/strict'
import test from 'node:test'
import { blockSeconds, createComposer, overlap } from '../src/music-score.ts'

test('automatic changes and skips share a shuffled cycle of six landscapes', () => {
  const compose = createComposer(183)
  let previous
  const mixes = new Set()
  const melodies = new Set()
  for (let cycle = 0; cycle < 12; cycle++) {
    const heard = new Set()
    for (let i = 0; i < 6; i++) {
      const piece = compose()
      assert.notEqual(piece.primary, previous)
      assert.notEqual(piece.primary, piece.companion)
      const seconds = piece.blocks * (blockSeconds - overlap) + overlap
      assert.ok(seconds >= 60 && seconds <= 180)
      heard.add(piece.primary)
      mixes.add(piece.primary + '/' + piece.companion)
      melodies.add(piece.motif.length > 0)
      previous = piece.primary
    }
    assert.equal(heard.size, 6)
  }
  assert.ok(mixes.size > 12)
  assert.equal(melodies.size, 2)
})
