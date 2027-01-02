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

function card(race, id, ranks) {
  return contextualDamageRows({ race, id, side: 'player', stats: unitFor(race, id) }, ranks)
}

function targets(race, id, ranks) {
  return card(race, id, ranks).hits.filter(row => row[4] === 'yes').map(row => row[0])
}

test('handbook shows one hit per material and explains armor in separate examples', () => {
  const { hits, examples } = card('demons', unit.fast, {})
  assert.deepEqual(hits.map(row => row[0]), ['ground', 'air', 'wood', 'stone', 'wall'])
  assert.equal(hits[2][2], health(16))
  assert.deepEqual(examples.filter(row => row[0] === 'wood').map(row => row[2]), [16, 8, 4, 3].map(health))
  assert.equal(examples.filter(row => row[0] === 'stone').length, 1)
  assert.ok(examples.every(row => row[3]))
  assert.deepEqual(targets('demons', unit.flier, {}), ['ground', 'wood'])
  const ram = card('humans', unit.engineer, { 'humans.engineer.breachDamage': 1 })
  assert.deepEqual(ram.examples.filter(row => row[0] === 'wood').map(row => row[2]), [150, 150, 600].map(health))
})

test('handbook keeps indirect hits distinct from direct damage and omits attacks for healers', () => {
  assert.deepEqual(targets('humans', unit.archer, {}), ['ground', 'air'])
  assert.deepEqual(targets('humans', unit.archer, { 'humans.archer.fireArrows': 1 }), ['ground', 'air', 'wood', 'fire'])
  assert.deepEqual(targets('humans', unit.flier, {}), ['wood', 'stone'])
  assert.deepEqual(targets('humans', unit.flier, { 'humans.flier.burningShots': 1 }), ['ground', 'wood', 'stone'])
  assert.deepEqual(card('humans', unit.medic, {}), { hits: [], examples: [] })
})
