import assert from 'node:assert/strict'
import test from 'node:test'
import { biomeId } from '../src/content/biomes.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { materialId } from '../src/content/materials.ts'
import { armySlot, unit } from '../src/content/units.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'

function arena(slot, guards, material, biomeAt) {
  const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {}, biomeAt }
  const input = resolveBattleInput({
    seed: 52, version: 30, number: 2, width: 768, height: 528, race: 'humans', biome: biomeId.grassland,
    buildings: [{ kind: 'hut', maxHp: 1200, x: 100, y: 0, material }], towers: [], guards,
  }, [slot])
  return createBattleHorde(input, 1, defenses, summons, { x: 1000, y: 0 })
}

test('small native hits carry across a save without letting claws damage stone', () => {
  const attack = material => arena(armySlot('demons', unit.worker), [], material, () => biomeId.inferno)
  const wood = attack(materialId.wood)
  assert.ok(wood.spawn({ x: 60, y: 0 }))
  for (let n = 0; n < 180; n++) wood.advance()
  const saved = wood.save()
  const resumed = attack(materialId.wood)
  resumed.restore(structuredClone(saved))
  for (let n = 0; n < 100; n++) resumed.advance()
  const { hp, hits } = resumed.snapshot()
  assert.equal(hits, 10)
  assert.equal(hp[0], 1200 - 21)
  const stone = attack(materialId.stone)
  assert.ok(stone.spawn({ x: 60, y: 0 }))
  for (let n = 0; n < 280; n++) stone.advance()
  assert.equal(stone.snapshot().hp[0], 1200)
})

test('shots remember native ground at release and use the defender’s ground on impact', () => {
  function shot(attackerHome, defenderHome) {
    const creature = settlementUnit('demons', unit.medic)
    let fired = false
    const battle = arena(armySlot('humans', unit.archer), [{ x: 0, y: 0, creature }], materialId.wood, x => {
      // Switch the archer's ground in flight and move the defender onto Inferno only at impact.
      if (x < 970) return attackerHome !== fired ? biomeId.grassland : biomeId.inferno
      return fired && defenderHome ? biomeId.inferno : biomeId.grassland
    })
    assert.ok(battle.spawn({ x: -72, y: 0 }))
    for (let n = 0; n < 40; n++) {
      battle.advance()
      const frame = battle.snapshot()
      if (frame.arrows.length) fired = true
      if (frame.guards[0].hp < creature.body.maxHp) {
        assert.ok(fired)
        assert.equal(frame.guards[0].onHomeland, defenderHome)
        return creature.body.maxHp - frame.guards[0].hp
      }
    }
    assert.fail('No arrow impact')
  }
  assert.equal(shot(false, false), 18)
  assert.equal(shot(true, false), 19)
  assert.equal(shot(false, true), 17)
  assert.equal(shot(true, true), 18)
})
