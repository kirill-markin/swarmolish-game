import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { unit } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { harvestDeaths, recoverWizard } from '../src/simulation/wizard-passives.ts'
import { townPresence } from '../src/town-presence.ts'
import { wizardHealthLimit, wizardRadius } from '../src/wizard.ts'
import { troopSpacing } from '../src/world-core.ts'

function wizard() {
  return { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: { moonfall: 0 },
    wizard: { x: 0, y: 0 }, wizardLife: { hp: 1, vulnerable: true, recoverAt: 0 } }
}

function battle(abilities, guards, state) {
  const town = generateLevel(42, 1)
  const level = resolveBattleInput({ ...town, buildings: [{ ...town.buildings[0], x: -250, garrison: undefined }],
    terrain: undefined, abilities, guards }, [unit.worker])
  return createBattleHorde(level, 1, defenses, state)
}

test('the wider brush draws three rows inside expanded wizard range and Recall pays no sacrifice', () => {
  const state = wizard()
  state.wizard.x = -wizardRadius - 40
  const abilities = new Set(['wideBrush', 'magicalPresence', 'bloodSacrifice'])
  const horde = battle(abilities, [], state)
  const stroke = createStroke(horde.spawn, horde.brushWidth)
  stroke.sample({ type: 'down', x: 0, y: 0 })
  stroke.sample({ type: 'up', x: 4 * troopSpacing, y: 0 })
  assert.equal(horde.count, 13)
  const saved = horde.save()
  assert.equal(defenses.dismissSaved(saved, state.wizard, undefined, abilities), 0)
  assert.equal(defenses.dismissSaved(saved, state.wizard), 13)
  horde.recallAll()
  horde.advance()
  assert.equal(state.wizardLife.hp, 1)
  assert.equal(state.wizardLife.harvest, undefined)
})

test('a remote town sustains the brush and sleeping soldiers without extending spell range', () => {
  const state = wizard()
  state.wizard.x = -10000
  const origin = { x: 3456, y: -8790 }
  const presence = townPresence([{ id: 1, level: 1, race: 'humans' }], new Map([[1, origin]]))
  state.presence = presence
  const level = resolveBattleInput({ ...generateLevel(42, 1), spells: new Set(['fireball']), terrain: undefined }, [unit.worker])
  const horde = createBattleHorde(level, 1, defenses, state, origin)
  const point = { x: 120, y: 0 }
  assert.ok(horde.spawn(point))
  assert.equal(horde.cast('fireball', point), false)
  assert.equal(horde.dismissDistant(), false)
  const saved = horde.save()
  assert.equal(defenses.dismissSaved(saved, state.wizard, undefined, undefined, presence), 0)
  assert.equal(defenses.dismissSaved(saved, state.wizard, undefined, undefined, townPresence([], new Map())), 1)
  assert.equal(horde.erase(point), true)
  assert.equal(horde.count, 0)
})

test('Phoenix kills nearby guards on a lethal blow and cannot rescue a resumed campaign twice', () => {
  const state = wizard()
  const abilities = new Set(['vitality', 'phoenix', 'soulHarvest'])
  const guards = [{ creature: settlementUnit('humans', unit.infantry), x: 24, y: 0 }]
  const first = battle(abilities, guards, state)
  for (; state.tick < 120 && !state.wizardLife.phoenixUsed; state.tick++) first.advance()
  assert.equal(state.wizardLife.hp, wizardHealthLimit)
  assert.equal(first.snapshot().guards[0].hp, 0)
  assert.equal(state.castAt.moonfall, -3)
  const saved = defenses.battleSaves(defenses, new Map([[1, first]]), state).save()
  const resumed = wizard()
  defenses.battleSaves(defenses, new Map(), resumed).restore(structuredClone(saved), [])
  assert.equal(resumed.wizardLife.phoenixUsed, true)
  const second = battle(abilities, guards, resumed)
  for (; resumed.tick < 900 && resumed.wizardLife.hp; resumed.tick++) second.advance()
  assert.equal(resumed.wizardLife.hp, 0)
})

test('simultaneous battles share limits on healing and cooldown refunds', () => {
  const { wizardLife, castAt } = wizard()
  const abilities = new Set(['regeneration', 'bloodSacrifice', 'soulHarvest'])
  const flashes = []
  const harvest = (count, tick) => harvestDeaths(wizardLife, tick, { abilities }, castAt, count, count, kind => flashes.push(kind))
  harvest(9, 0)
  assert.equal(wizardLife.hp, 1)
  harvest(1000, 0)
  harvest(1000, 1)
  assert.equal(wizardLife.hp, 5)
  assert.equal(castAt.moonfall, -60)
  assert.deepEqual(flashes, ['soulHarvest', 'bloodSacrifice', 'soulHarvest'])
  recoverWizard(wizardLife, abilities, 15)
  recoverWizard(wizardLife, abilities, 29)
  assert.equal(wizardLife.hp, 6)
  recoverWizard(wizardLife, abilities, 30)
  assert.equal(wizardLife.hp, 7)
  harvest(10, 150)
  assert.equal(wizardLife.hp, 8)
})
