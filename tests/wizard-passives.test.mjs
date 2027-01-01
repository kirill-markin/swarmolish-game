import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { spellStatus } from '../src/content/spells.ts'
import { unit } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { harvestDeaths, recoverWizard } from '../src/simulation/wizard-passives.ts'
import { townPresence } from '../src/town-presence.ts'
import { schedule } from '../src/simulation/world-magic.ts'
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

test('a moving brush can switch widths within its unlocked ranks while taps and Recall stay precise', () => {
  for (const [rank, max] of [['wideBrush', 3], ['wideBrushII', 7], ['wideBrushIII', 15]]) {
    const horde = battle(new Set([rank]), [], wizard())
    const stroke = createStroke(horde.spawn, horde.brushWidth)
    stroke.sample({ type: 'down', x: 0, y: 0, rows: 15 })
    assert.equal(horde.count, 1)
    stroke.sample({ type: 'move', x: troopSpacing, y: 0, rows: 15 })
    assert.equal(horde.count, 1 + max)
    stroke.sample({ type: 'up', x: 2 * troopSpacing, y: 0, rows: 1 })
    assert.equal(horde.count, 2 + max)
    const recalled = []
    stroke.setEraser(point => recalled.push(point))
    stroke.sample({ type: 'down', x: 0, y: 0, rows: 15 })
    stroke.sample({ type: 'up', x: 2 * troopSpacing, y: 0, rows: 15 })
    assert.equal(recalled.every(point => point.y === 0), true)
    assert.equal(horde.count, 2 + max)
  }
})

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
  assert.equal(state.wizardLife.harvest.kills, 1)
  assert.equal(state.castAt.moonfall, 0)
  const saved = defenses.battleSaves(defenses, new Map([[1, first]]), state).save()
  const resumed = wizard()
  defenses.battleSaves(defenses, new Map(), resumed).restore(structuredClone(saved), [])
  assert.equal(resumed.wizardLife.phoenixUsed, true)
  const second = battle(abilities, guards, resumed)
  for (; resumed.tick < 900 && resumed.wizardLife.hp; resumed.tick++) second.advance()
  assert.equal(resumed.wizardLife.hp, 0)
})

test('simultaneous battles share independent sacrifice and harvest cooldowns across reload', () => {
  const state = wizard()
  const abilities = new Set(['regeneration', 'bloodSacrifice', 'soulHarvest', 'magicReserve', 'spellEcho'])
  const level = { abilities, spells: new Set(['fireball', 'healing', 'portal']) }
  const cast = (id, tick) => schedule(level, state.castAt, tick, id, state.wizard)
  cast('fireball', 0)
  cast('healing', 1)
  cast('fireball', 2)
  cast('portal', 3)
  const flashes = []
  const harvest = (s, tick, kills, losses) => {
    s.tick = tick
    harvestDeaths(s.wizardLife, tick, level, s.castAt, kills, losses, kind => flashes.push(kind))
  }
  harvest(state, 10, 19, 29)
  assert.deepEqual(flashes, [])
  harvest(state, 15, 1, 0)
  assert.deepEqual(flashes, ['soulHarvest'])
  assert.equal(state.wizardLife.hp, 1)
  const saved = defenses.battleSaves(defenses, new Map(), state).save()
  const resumed = wizard()
  defenses.battleSaves(defenses, new Map(), resumed).restore(structuredClone(saved), [])
  const { wizardLife, castAt } = resumed
  harvest(resumed, 16, 1000, 1)
  harvest(resumed, 17, 1000, 1000)
  assert.deepEqual(flashes, ['soulHarvest', 'bloodSacrifice'])
  assert.equal(wizardLife.hp, 9)
  assert.equal(spellStatus('fireball', true, castAt.fireball, 17).charges, 1)
  assert.equal(spellStatus('fireball', true, castAt.fireball, 17).fullAt, 240)
  assert.equal(spellStatus('healing', true, castAt.healing, 17).charges, 1)
  assert.equal(castAt.portal, 3)
  assert.equal(castAt.moonfall, 0)
  recoverWizard(wizardLife, abilities, 18)
  recoverWizard(wizardLife, abilities, 32)
  assert.equal(wizardLife.hp, 10)
  recoverWizard(wizardLife, abilities, 33)
  assert.equal(wizardLife.hp, 11)
  schedule(level, castAt, 460, 'healing', resumed.wizard)
  harvest(resumed, 464, 20, 30)
  assert.equal(flashes.length, 2)
  harvest(resumed, 465, 20, 30)
  assert.equal(spellStatus('healing', true, castAt.healing, 465).charges, 2)
  assert.equal(wizardLife.hp, 11)
  harvest(resumed, 466, 0, 30)
  assert.equal(wizardLife.hp, 16)
})
