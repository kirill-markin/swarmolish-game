import assert from 'node:assert/strict'
import test from 'node:test'
import { createComposer } from '../src/music-score.ts'

test('voices change at phrase rests and sustained bass skips the next attack', () => {
  const compose = createComposer(42)
  let ties = 0
  for (let i = 0; i < 4; i++) {
    const piece = compose()
    let bar = piece.nextBar()
    assert.ok(bar.bassBars > 0)
    while (!bar.final) {
      const next = piece.nextBar()
      assert.equal(next.lead !== bar.lead, bar.rest > 0)
      assert.equal(next.bassBars === 0, bar.bassBars === 2)
      if (bar.bassBars === 2) {
        assert.equal(bar.rest, 0)
        assert.equal(bar.root, next.root)
        ties++
      }
      bar = next
    }
    assert.notEqual(bar.bassBars, 2)
  }
  assert.ok(ties > 0)
})

test('scores rotate at a phrase rest after 3–5 minutes and share the style cycle with manual regeneration', () => {
  const compose = createComposer(183)
  const replay = createComposer(183)
  const styles = new Set()
  let previous
  for (let i = 0; i < 8; i++) {
    const piece = compose()
    const repeat = replay()
    assert.notEqual(piece.style.lead, previous)
    previous = piece.style.lead
    styles.add(previous)
    const manual = i === 1
    const bars = []
    let seconds = 0
    while (!bars.at(-1)?.final) {
      const bar = piece.nextBar()
      bars.push(bar)
      seconds += (6 + bar.rest) * piece.pulse
      assert.ok(seconds <= 300)
      if (manual && bars.length === 19) break
    }
    if (!manual) {
      assert.ok(seconds >= 180)
      assert.equal(bars.length % 16, 0)
      assert.ok(bars.at(-1).rest > 0)
    }
    assert.deepEqual(bars, Array.from({ length: bars.length }, repeat.nextBar))
    assert.notDeepEqual(bars.slice(0, 8).map(bar => bar.root), bars.slice(8, 16).map(bar => bar.root))
    if (i % 4 === 3) {
      assert.equal(styles.size, 4)
      styles.clear()
    }
  }
})
