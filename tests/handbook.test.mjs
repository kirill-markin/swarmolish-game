import assert from 'node:assert/strict'
import test from 'node:test'
import { buildingCatalogs } from '../src/content/buildings.ts'
import { armyRaces, unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { contextualDamageRows } from '../src/handbook-damage.ts'
import { bestiaryTerms } from '../src/locale/en/bestiary-terms.ts'
import { buildingName, raceName, unitName } from '../src/locale/en/content.ts'
import { health } from '../src/locale/en/handbook.ts'

test('faction and recruitment names link to the correct Bestiary entries', () => {
  const terms = bestiaryTerms()
  for (const race of armyRaces) {
    assert.equal(terms.get(raceName(race)), `faction:${race}`)
    for (const troop of unitCatalogs[race].order) {
      assert.equal(terms.get(unitName(troop)), `unit:${troop.contentId}`)
    }
    for (const spec of buildingCatalogs[race].byId.values()) {
      if (spec.recruit) assert.equal(terms.get(buildingName(spec)), `building:${spec.contentId}`)
    }
  }
})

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
