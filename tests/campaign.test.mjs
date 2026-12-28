import assert from 'node:assert/strict'
import test from 'node:test'
import { troop } from '../src/content/creatures.ts'
import { locations } from '../src/generation/campaign.ts'
import { generateLevel } from '../src/generation/level.ts'
import { armyFor, plans, prepareArmy, victoryPoints } from '../src/progression.ts'

test('both roads lead to distinct, reproducible battles at the next difficulty', () => {
  for (const run of [0, 42, 0xffffffff]) {
    assert.equal(locations(run, 1).length, 1)
    for (const number of [2, 3, 8, 12, 31, Number.MAX_SAFE_INTEGER]) {
      const pair = locations(run, number)
      assert.deepEqual(pair, locations(run, number))
      assert.equal(pair.length, 2)
      assert.notEqual(pair[0].name, pair[1].name)
      assert.ok(pair[1].x - pair[0].x >= 40)
      const [west, east] = pair.map(site => {
        const battle = generateLevel(site.seed, site.number)
        assert.equal(battle.number, number)
        assert.equal(battle.race, site.race)
        assert.equal(battle.biome, site.biome)
        return battle
      })
      assert.notDeepEqual(west.terrain, east.terrain)
      if (number === 2) assert.ok(west.guards[0].x * east.guards[0].x < 0)
      if (number === 3) assert.ok(west.fort.gate.x * east.fort.gate.x < 0)
    }
  }
})

test('only Archers are required, then saved victories can fund a whole branch without paying twice', () => {
  for (const plan of Object.values(plans)) {
    const initial = new Map()
    const first = victoryPoints(1, initial, [])
    const opening = prepareArmy(plan, initial, first, [])
    assert.equal(opening.ready, false)
    const recruited = prepareArmy(plan, initial, first, [opening.tree.reward])
    assert.equal(recruited.ready, true)
    assert.deepEqual(armyFor(plan, recruited.draft).roster, [troop.infantry, troop.archer])
    assert.equal(initial.size, 0)

    const second = victoryPoints(2, recruited.draft, recruited.remaining)
    const skipped = prepareArmy(plan, recruited.draft, second, [])
    assert.equal(skipped.ready, true)
    assert.deepEqual(victoryPoints(2, skipped.draft, skipped.remaining), [2])
    const third = victoryPoints(3, skipped.draft, skipped.remaining)
    const spell = skipped.tree.children[3]
    const learned = prepareArmy(plan, skipped.draft, third, [spell.reward])
    assert.ok(learned.tree.children[3].children[0].available)
    const both = prepareArmy(plan, skipped.draft, third, [spell.reward, spell.children[0].reward])
    assert.equal(armyFor(plan, both.draft).spells.size, 2)
    assert.deepEqual(victoryPoints(2, both.draft, both.remaining), [])
    assert.deepEqual(victoryPoints(3, both.draft, both.remaining), [])
  }
})
