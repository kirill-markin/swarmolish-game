import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { unit } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { kingdomBonuses } from '../src/kingdom.ts'
import { battleRegion } from '../src/simulation/battle-region.ts'
import { createHorde } from '../src/simulation/horde.ts'

test('neighboring garrisons fight across ownership lines, resume mid-swing and keep their buildings', () => {
  const hut = { ...generateLevel(415, 1), terrain: undefined }
  const creature = settlementUnit('humans', unit.infantry)
  const town = { id: 1, race: 'humans', level: 2 }
  const west = { ...hut, town, bonuses: kingdomBonuses([town]), guards: [{ x: 160, y: 0, creature }] }
  const east = { ...hut, guards: [{ x: -160, y: 0, creature }] }
  const sites = [{ id: 1, x: 0, y: 0 }, { id: 2, x: 370, y: 0 }]
  function border(levels, saved) {
    const encounters = new Map()
    const region = battleRegion(encounters, ({ level, id }) => {
      const battle = createHorde(level, 1)
      if (saved) battle.restore(saved.get(id))
      return battle
    }, { tick: 0, changes: new Map(), ready: {} })
    const add = levels.map((level, i) => ({ id: sites[i].id, level, captured: !!level.town }))
    region.update({ sites, sessionId: 1, add })
    return {
      save: () => new Map([...encounters].map(([id, battle]) => [id, structuredClone(battle.save())])),
      advance(ticks) {
        for (let i = 0; i < ticks; i++) region.advance()
        return [...encounters.values()].map(battle => battle.snapshot())
      },
    }
  }

  const allies = border([west, { ...east, town: { ...west.town, id: 2 } }])
  assert.ok(allies.advance(60).every(frame => !frame.wartime && !frame.hits))
  const battle = border([west, east])
  const before = battle.advance(18)
  assert.ok(before.every(frame => frame.wartime && frame.guards[0].attackTick >= 0 && !frame.count))
  assert.ok(before[0].guards[0].hp > before[1].guards[0].hp)
  const resumed = border([west, east], battle.save())
  const after = resumed.advance(10)
  assert.deepEqual(after.map(frame => frame.guards), battle.advance(10).map(frame => frame.guards))
  for (const [i, frame] of after.entries()) {
    assert.ok(frame.guards[0].hp < before[i].guards[0].hp)
    assert.deepEqual(frame.hp, before[i].hp)
  }

  const bonuses = kingdomBonuses([town, { ...town, id: 3 }])
  const improved = border([{ ...west, bonuses }, east], resumed.save())
  const upgraded = improved.advance(1)[0]
  const max = frame => frame.unitSpecs.settlement[0].body.maxHp
  assert.ok(max(upgraded) > max(after[0]))
  assert.equal(upgraded.guards[0].hp, Math.ceil(after[0].guards[0].hp * max(upgraded) / max(after[0])))
  assert.equal(improved.save().get(1).healingBudget[0], max(upgraded))
})
