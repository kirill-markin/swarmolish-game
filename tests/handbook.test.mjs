import assert from 'node:assert/strict'
import test from 'node:test'
import { unit, unitFor } from '../src/content/units.ts'
import { contextualDamageRows } from '../src/handbook-damage.ts'

function targets(race, id, ranks) {
  const rows = contextualDamageRows({ race, id, side: 'player', stats: unitFor(race, id) }, ranks)
  return rows.filter(row => row[4] === 'yes').map(row => row[0])
}

test('handbook distinguishes building hits, wall hits and indirect damage', () => {
  assert.deepEqual(targets('demons', unit.worker, {}), ['ground', 'light', 'armor', 'wood', 'wood'])
  assert.deepEqual(targets('humans', unit.archer, {}), ['ground', 'air', 'light', 'armor'])
  assert.deepEqual(targets('humans', unit.archer, { 'humans.archer.fireArrows': 1 }),
    ['ground', 'air', 'light', 'armor', 'wood', 'fire'])
  assert.deepEqual(targets('humans', unit.flier, {}), ['wood', 'stone'])
  assert.deepEqual(targets('humans', unit.flier, { 'humans.flier.burningShots': 1 }), ['ground', 'wood', 'stone'])
  assert.deepEqual(targets('humans', unit.medic, {}), [])
})
