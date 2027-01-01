import assert from 'node:assert/strict'
import test from 'node:test'
import { unit, unitCatalogs } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { hitBy } from '../src/generation/scars.ts'
import { worldGrid } from '../src/generation/world-grid.ts'
import { createStrays } from '../src/rendering/strays.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'

test('Moonfall resolves live, sleeping and open-country troops at world positions in one paused tick', () => {
  const impact = { spell: 'moonfall', x: 1000, y: 220, radius: 2500 }
  const slot = unit.archer
  const roster = [slot]
  const level = { ...generateLevel(41, 1), terrain: undefined, guards: [], playerRace: 'demons', roster }
  const input = resolveBattleInput(level, unitCatalogs.demons, roster)
  const sites = [3430, 3440, 3570, 800].map((x, id) => ({ id, x, y: 220 }))
  const hit = sites.filter(s => hitBy(impact, s.x, s.y)).map(s => s.id)
  const state = () => ({ tick: 20, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {},
    wizardLife: { hp: 7, vulnerable: true, recoverAt: 50 } })
  const first = state()
  const armies = new Map()
  for (const site of sites) {
    const battle = createBattleHorde(input, 1, defenses, first, site)
    armies.set(site.id, battle)
    assert.ok(battle.spawn({ x: -115, y: 0 }))
    assert.ok(battle.spawn({ x: 115, y: 0 }))
  }
  const saved = defenses.battleSaves(defenses, armies, first).save()
  const summons = state()
  const live = new Map()
  const saves = defenses.battleSaves(defenses, live, summons)
  saves.restore(saved, [])
  for (const id of [0, 3]) {
    const battle = createBattleHorde(input, 2, defenses, summons, sites[id])
    saves.resume(id, battle)
    live.set(id, battle)
  }
  const result = saves.catastrophe(impact, [...hit, 4])
  assert.deepEqual(saves.attempts, [{ site: 4, outcome: 'started' }])
  assert.equal(summons.wizardLife.hp, 7)
  assert.equal(summons.deployed[slot], 1)
  assert.equal(result.losses.get(slot), 5)
  const after = saves.save()
  assert.deepEqual(after.sites, [2])
  assert.equal(after.castAt.moonfall, 20)
  assert.equal(after.army, 1)
  const back = createBattleHorde(input, 3, defenses, summons, sites[2])
  saves.resume(2, back)
  assert.equal(back.count, 1)
  assert.equal(back.snapshot().data[0], 115)
  const country = createStrays(assert.fail, () => false, () => {}, assert.fail, worldGrid(41, 5))
  country.equip('demons')
  country.restore(new Float64Array([3500, 220, slot, 3500, 220, 0, 3600, 220, slot, 3600, 220, 1,
    3510, 220, slot, 3510, 220, 1]))
  assert.equal(country.catastrophe(impact).get(slot), 1)
  assert.deepEqual(country.troops.map(t => t.room), [true, false])
  country.resettle(result.survivors)
  assert.deepEqual(country.troops.map(t => t.x).sort(), [3510, 3545, 3555, 3600])
})
