import assert from 'node:assert/strict'
import test from 'node:test'
import { createMix } from '../src/audio.ts'
import { guard, troop } from '../src/content/creatures.ts'
import { generateLevel } from '../src/generation/level.ts'
import { renderImpact, variants } from '../src/impacts.ts'
import { createHorde } from '../src/simulation/horde.ts'

const field = generateLevel(42, 1)
const quiet = createHorde(field, 1).snapshot().impacts

test('coalesced snapshots preserve weapon and target even when fire also deals damage', () => {
  const horde = createHorde({
    ...field, buildings: [{ x: -110, y: 0, maxHp: 100, material: 'wood' }],
    guards: [{ x: 110, y: 0, creature: guard }], abilities: new Set(['fireArrows']),
  }, 1)
  for (const x of [-159, 130]) horde.spawn({ x, y: 0 })
  horde.select(troop.archer)
  for (const x of [-200, 190]) horde.spawn({ x, y: 0 })
  const before = horde.snapshot()
  for (let tick = 0; tick < 35; tick++) horde.advance()
  const after = horde.snapshot()
  assert.deepEqual(before.impacts, quiet)
  assert.deepEqual(after.impacts, { ...quiet, bladeStone: 2, bladeArmor: 1, arrowStone: 1, arrowArmor: 1, slam: 1 })
  assert.equal(after.hp[0], 84)
})

test('a volley makes one sound, heavy impacts interrupt, and collapse takes priority', () => {
  const mix = createMix()
  const volley = { ...quiet, arrowStone: 100, bladeArmor: 12 }
  assert.equal(mix(quiet, volley, 0).kind, 'arrowStone')
  assert.equal(mix(volley, { ...volley, arrowStone: 101 }, .1), undefined)
  assert.equal(mix(quiet, { ...volley, blast: 1 }, .12).kind, 'blast')
  assert.equal(mix(quiet, { ...volley, collapse: 1, breach: 1 }, .15).kind, 'collapse')
  assert.equal(mix(quiet, volley, .4), undefined)
  assert.equal(mix(volley, volley, 1), undefined)
})

test('each family shuffles complete sets without adjacent repeats and renders bounded audio', () => {
  const mix = createMix()
  let time = 0
  for (const kind of Object.keys(quiet)) {
    const current = { ...quiet, [kind]: 1 }
    let previous
    const sounds = new Set()
    for (let round = 0; round < 3; round++) {
      const seen = new Set()
      for (let i = 0; i < variants; i++) {
        const cue = mix(quiet, current, time++)
        assert.equal(cue.kind, kind)
        assert.notEqual(cue.variant, previous)
        previous = cue.variant
        seen.add(cue.variant)
        if (!round) {
          const samples = renderImpact(kind, cue.variant)
          assert.ok(samples.every(x => Math.abs(x) <= 1))
          assert.ok(samples.some(x => Math.abs(x) > .5))
          sounds.add(Buffer.from(samples.buffer).toString('base64'))
        }
      }
      assert.equal(seen.size, variants)
    }
    assert.equal(sounds.size, variants)
  }
})
