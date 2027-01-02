import assert from 'node:assert/strict'
import test from 'node:test'
import { buildingCatalogs } from '../src/content/buildings.ts'
import { armyRaces, unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { contextualDamageRows } from '../src/handbook-damage.ts'
import { bestiaryTerms } from '../src/locale/en/bestiary-terms.ts'
import { buildingName, raceName, unitName } from '../src/locale/en/content.ts'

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

test('handbook distinguishes building hits, wall hits and indirect damage', () => {
  assert.deepEqual(targets('demons', unit.worker, {}), ['ground', 'light', 'armor', 'wood', 'wood'])
  assert.deepEqual(targets('humans', unit.archer, {}), ['ground', 'air', 'light', 'armor'])
  assert.deepEqual(targets('humans', unit.archer, { 'humans.archer.fireArrows': 1 }),
    ['ground', 'air', 'light', 'armor', 'wood', 'fire'])
  assert.deepEqual(targets('humans', unit.flier, {}), ['wood', 'stone'])
  assert.deepEqual(targets('humans', unit.flier, { 'humans.flier.burningShots': 1 }), ['ground', 'wood', 'stone'])
  assert.deepEqual(targets('humans', unit.medic, {}), [])
})
