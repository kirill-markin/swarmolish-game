import assert from 'node:assert/strict'
import test from 'node:test'
import { createComposer } from '../src/music-score.ts'

test('a score evolves on its own sequence and regeneration cycles through different styles', () => {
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
    const bars = Array.from({ length: 32 }, piece.nextBar)
    assert.deepEqual(bars, Array.from({ length: 32 }, repeat.nextBar))
    assert.notDeepEqual(bars.slice(0, 8).map(bar => bar.root), bars.slice(8, 16).map(bar => bar.root))
    if (i % 4 === 3) {
      assert.equal(styles.size, 4)
      styles.clear()
    }
  }
})
