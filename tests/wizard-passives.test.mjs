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
import { territoryPath } from '../src/rendering/territory.ts'
import { spellInReach } from '../src/input/spell-geometry.ts'
import { schedule } from '../src/simulation/world-magic.ts'
import { wizardHealthLimit, wizardMaxHp, wizardRadius, wizardRecoveryHp } from '../src/wizard.ts'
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

test('roads follow the route between developed towns, while towers extend only common spells', () => {
  const a = { x: 5000, y: -70 }, b = { x: 12000, y: -70 }
  const route = { x: 8500, y: -1600 }
  const sites = new Map([[1, a], [2, b]])
  const towns = [1, 2].map(id => ({ id, level: 1, race: 'demons' }))
  const area = { roads: [{ a: 1, b: 2, points: Float32Array.of(a.x, a.y, route.x, route.y, b.x, b.y) }] }
  const skills = new Set(['royalRoads', 'arcaneTowers', 'greaterInfluence'])
  const base = townPresence(towns, sites)
  const field = townPresence(towns, sites, skills, area).field
  const state = wizard()
  const presence = state.presence = defenses.indexPresence(structuredClone(field))
  assert.equal(presence.covers(8500, -70), false)
  assert.equal(presence.covers(route.x, route.y), true)
  assert.equal(townPresence(towns.slice(0, 1), sites, skills, area).covers(route.x, route.y), false)
  assert.equal(presence.casts(route), false)
  const far = { x: a.x + base.field.centers[0].radius * 2, y: a.y }
  assert.equal(presence.casts(far, true), false)
  assert.equal(spellInReach(state.wizard, wizardRadius, [a, far], presence.casts), true)
  assert.equal(spellInReach(state.wizard, wizardRadius, [a, { ...far, x: far.x + 1 }], presence.casts), false)
  const level = resolveBattleInput({ ...generateLevel(42, 1), spells: new Set(['fireball']), terrain: undefined }, [unit.worker])
  const horde = createBattleHorde(level, 1, defenses, state, a)
  assert.ok(horde.cast('fireball', { x: 120, y: 0 }))
})

test('captured ruins sustain distant troops and the empire extends targeting across the same border', () => {
  const ruins = { x: 10000, y: -4000, id: 2 }
  const enemy = { x: 10900, y: -4000, id: 3 }
  const territory = territoryPath([ruins, enemy], new Set([2]))
  const state = wizard()
  const land = state.presence = townPresence([], new Map(), new Set(['borderlands']), territory)
  assert.equal(land.casts(ruins), false)
  const level = resolveBattleInput({ ...generateLevel(42, 1), terrain: undefined }, [unit.worker])
  const horde = createBattleHorde(level, 1, defenses, state, ruins)
  assert.ok(horde.spawn({ x: 120, y: 0 }))
  assert.equal(horde.dismissDistant(), false)
  assert.equal(defenses.dismissSaved(horde.save(), state.wizard, undefined, undefined, land), 0)
  const empire = townPresence([], new Map(), new Set(['borderlands', 'empireOfMagic']), territory)
  assert.equal(empire.casts(ruins), true)
  assert.equal(empire.casts(ruins, true), true)
  assert.equal(empire.casts(enemy, true), false)
  assert.equal(empire.covers(enemy.x, enemy.y), false)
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
  const healed = 1 + wizardMaxHp / 2
  assert.equal(wizardLife.hp, healed)
  assert.equal(spellStatus('fireball', true, castAt.fireball, 17).charges, 1)
  assert.equal(spellStatus('fireball', true, castAt.fireball, 17).fullAt, 240)
  assert.equal(spellStatus('healing', true, castAt.healing, 17).charges, 1)
  assert.equal(castAt.portal, 3)
  assert.equal(castAt.moonfall, 0)
  recoverWizard(wizardLife, abilities, 18)
  recoverWizard(wizardLife, abilities, 32)
  assert.equal(wizardLife.hp, healed + wizardRecoveryHp)
  recoverWizard(wizardLife, abilities, 33)
  assert.equal(wizardLife.hp, healed + 2 * wizardRecoveryHp)
  schedule(level, castAt, 460, 'healing', resumed.wizard)
  harvest(resumed, 464, 20, 30)
  assert.equal(flashes.length, 2)
  harvest(resumed, 465, 20, 30)
  assert.equal(spellStatus('healing', true, castAt.healing, 465).charges, 2)
  assert.equal(wizardLife.hp, healed + 2 * wizardRecoveryHp)
  harvest(resumed, 466, 0, 30)
  assert.equal(wizardLife.hp, wizardMaxHp)
})
