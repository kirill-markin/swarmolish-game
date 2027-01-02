import assert from 'node:assert/strict'
import test from 'node:test'
import { unit, unitFor } from '../src/content/units.ts'
import { contextualDamageRows } from '../src/handbook-damage.ts'
import { health } from '../src/locale/en/handbook.ts'

function targets(race, id, ranks) {
  const rows = contextualDamageRows({ race, id, side: 'player', stats: unitFor(race, id) }, ranks)
  return rows.filter(row => row[4] === 'yes').map(row => row[0])
}

test('handbook distinguishes building hits, gate hits, wall hits and indirect damage', () => {
  const hound = unitFor('demons', unit.fast)
  const hits = contextualDamageRows({ race: 'demons', id: hound.slot, side: 'player', stats: hound }, {})
  assert.deepEqual(hits.filter(row => row[0] === 'wood').map(row => row[2]), [16, 8, 4, 3].map(health))
  assert.deepEqual(targets('humans', unit.archer, {}), ['ground', 'air', 'light', 'armor'])
  assert.deepEqual(targets('humans', unit.archer, { 'humans.archer.fireArrows': 1 }),
    ['ground', 'air', 'light', 'armor', 'wood', 'wood', 'fire'])
  assert.deepEqual(targets('humans', unit.flier, {}), ['wood', 'stone', 'wood', 'stone'])
  assert.deepEqual(targets('humans', unit.flier, { 'humans.flier.burningShots': 1 }), ['ground', 'wood', 'stone', 'wood', 'stone'])
  assert.deepEqual(targets('humans', unit.medic, {}), [])
})
