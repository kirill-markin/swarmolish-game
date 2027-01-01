import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { unit, unitCatalogs } from '../src/content/units.ts'
import { firstBattle } from '../src/generation/opening-level.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { analyticsTotals } from '../src/stat-content.ts'

test('strikes attribute HP removed and kills, keeping spells and saved kingdom stats separate', () => {
  const imp = settlementUnit('demons', unit.worker)
  const creature = { ...imp, body: { ...imp.body, maxHp: 1 } }
  for (const [slot, x] of [[unit.infantry, 14], [unit.archer, 90], [unit.worker, null]]) {
    const level = resolveBattleInput({
      ...firstBattle(42, 4), number: 2, terrain: undefined, playerRace: 'humans', roster: [slot],
      guards: [{ creature, x: 0, y: 0 }], spells: new Set(['fireball']),
    }, unitCatalogs.humans, [slot])
    const summons = { tick: 0, changes: new Map(), output: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} }
    const battle = createBattleHorde(level, 1, defenses, summons)
    if (x === null) assert.ok(battle.cast('fireball', { x: 0, y: 0 }))
    else assert.ok(battle.spawn({ x, y: 0 }))
    for (let i = 0; i < 180 && !battle.cleared; i++) battle.advance()
    const name = x === null ? 'other' : unitCatalogs.humans.bySlot.get(slot).name
    assert.deepEqual(Object.fromEntries(analyticsTotals(summons.output)), {
      ['damage:' + name]: creature.body.maxHp, ['kills:' + name]: 1,
    })
    assert.equal(summons.changes.get('killed:' + creature.contentId), 1)
    assert.ok(![...summons.changes.keys()].some(key => /^(damage|kills):/.test(key)))
  }
})
