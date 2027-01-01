import assert from 'node:assert/strict'
import test from 'node:test'
import { armySlot, unit } from '../src/content/units.ts'
import { firstBattle } from '../src/generation/opening-level.ts'
import { migrateFireball, migrateLive } from '../src/live-save.ts'
import { spellStatus } from '../src/content/spells.ts'
import { createArmyHorde } from '../src/simulation/horde.ts'

test('retiring the fastest Fireball recharge keeps stored shots and the next charge on time', () => {
  for (const [tick, available, remaining] of [[120, 0, 1], [150, 1, 5], [270, 1, 1], [300, 2, 0]]) {
    const simulation = { tick, castAt: { fireball: 0 } }
    migrateFireball({ simulation }, 3)
    const status = spellStatus('fireball', true, simulation.castAt.fireball, tick)
    assert.equal(status.charges, available)
    assert.equal(status.cooldown, remaining)
  }
})

test('legacy mixed armies keep their units, cooldowns and resurrection targets with either starter', () => {
  for (const race of ['humans', 'demons']) {
    const other = race === 'humans' ? 'demons' : 'humans'
    const roster = [armySlot(race, unit.worker), armySlot(other, unit.worker)]
    const level = { ...firstBattle(42, 4), terrain: undefined, roster, spells: new Set(['resurrection']) }
    const battle = createArmyHorde(level, 1)
    for (const [k, id] of roster.entries()) {
      battle.select(id)
      assert.ok(battle.spawn({ x: -180 + 80 * k, y: 48 }))
    }
    battle.advance()
    battle.magic.remember({ x: 1, y: 2 }, roster[0])
    const saved = battle.save()
    const old = [unit.worker, 0x10000 + unit.worker]
    const ready = { [old[0]]: 90, [old[1]]: 45 }
    saved.units[5] = old[0]
    saved.units[11] = old[1]
    saved.maxHp = { [old[0]]: saved.maxHp[roster[0]], [old[1]]: saved.maxHp[roster[1]] }
    saved.magic.corpses[0].slot = old[0]
    saved.local.ready = ready
    const legacy = { ...saved, starter: old[0], race }
    const live = migrateLive({
      country: new Float64Array([50, 20, old[1], 50, 20, 0]), erased: 0,
      simulation: { army: 2, tick: 1, castAt: {}, sites: [0], ready, encounters: new Map([[0, legacy]]) },
    }, { rewards: roster.map(troop => ({ kind: 'unit', troop })) })
    assert.equal(live.country[2], roster[1])
    assert.deepEqual(live.simulation.ready, { [roster[0]]: 90, [roster[1]]: 45 })
    const resumed = createArmyHorde(level, 2)
    resumed.restore(live.simulation.encounters.get(0))
    assert.deepEqual(resumed.snapshot().spawnReadyAt, live.simulation.ready)
    assert.deepEqual(resumed.save().magic, battle.save().magic)
    assert.deepEqual(resumed.save().units, battle.save().units)
    assert.deepEqual(resumed.save().health, battle.save().health)
  }
})
