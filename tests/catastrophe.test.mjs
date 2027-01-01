import assert from 'node:assert/strict'
import test from 'node:test'
import { armySlot, unit } from '../src/content/units.ts'
import { biomeId } from '../src/content/biomes.ts'
import { impactTerrain } from '../src/generation/impact-terrain.ts'
import { buildingCatalogs } from '../src/content/buildings.ts'
import { generateLevel } from '../src/generation/level.ts'
import { hitBy } from '../src/generation/scars.ts'
import { meteorShower } from '../src/meteor-shower.ts'
import { worldGrid } from '../src/generation/world-grid.ts'
import { createStrays } from '../src/rendering/strays.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'

test('native ground follows the map across a district and remembers a newly scorched patch', () => {
  const state = () => ({ tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} })
  const summons = state()
  const live = new Map()
  const saves = defenses.battleSaves(defenses, live, summons, { seed: 71, footprints: [] })
  const level = { ...generateLevel(41, 1), terrain: undefined }
  const input = resolveBattleInput(level, [armySlot('demons', unit.worker)])
  const battle = createBattleHorde(input, 1, defenses, summons, { x: 5725, y: -400 })
  live.set(1, battle)
  for (const x of [-115, 115]) assert.ok(battle.spawn({ x, y: 0 }))
  const [west, east] = battle.snapshot().troopIds
  assert.equal(battle.inspect(west).onHomeland, false)
  assert.equal(battle.inspect(east).onHomeland, true)
  const impacts = [{ spell: 'armageddon', x: 5610, y: -400, radius: 48, destroyed: [] }]
  saves.catastrophe(impacts, [])
  assert.equal(summons.biomeAt(5610, -400), biomeId.inferno)
  const resumed = state()
  const footprints = impactTerrain([], impacts).footprints
  defenses.battleSaves(defenses, new Map(), resumed, { seed: 71, footprints })
    .restore(structuredClone(saves.save()), [], impacts)
  assert.equal(resumed.biomeAt(5610, -400), biomeId.inferno)
})

test('Moonfall resolves live, sleeping and open-country troops at world positions in one paused tick', () => {
  const impact = { spell: 'moonfall', x: 1000, y: 220, radius: 2500 }
  const slot = unit.archer
  const roster = [slot]
  const level = { ...generateLevel(41, 1), terrain: undefined, guards: [], roster }
  const input = resolveBattleInput(level, roster)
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
  const result = saves.catastrophe([impact], [...hit, 4])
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
  country.equip(unit.worker)
  country.restore(new Float64Array([3500, 220, slot, 3500, 220, 0, 3600, 220, slot, 3600, 220, 1,
    3510, 220, slot, 3510, 220, 1]))
  assert.equal(country.catastrophe([impact]).get(slot), 1)
  assert.deepEqual(country.troops.map(t => t.room), [true, false])
  country.resettle(result.survivors)
  assert.deepEqual(country.troops.map(t => t.x).sort(), [3510, 3545, 3555, 3600])
})

test('one Armageddon salvo resolves overlapping meteors once and evacuates troops in the gaps', () => {
  const summons = { tick: 17, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} }
  const live = new Map()
  const input = resolveBattleInput({ ...generateLevel(41, 1), terrain: undefined }, [unit.worker])
  const centers = [0, 200, 1500].map(x => ({ x, y: 0 }))
  const impacts = centers.flatMap(point => meteorShower(point, 270))
  assert.equal(impacts.filter(s => hitBy(s, 110, -45)).length, 2)
  for (const [id, point] of centers.entries()) {
    const battle = createBattleHorde(input, 1, defenses, summons, point)
    live.set(id, battle)
    assert.ok(battle.spawn({ x: 110, y: -45 }))
    if (id === 2) assert.ok(battle.spawn({ x: 162, y: 162 }))
  }
  const saves = defenses.battleSaves(defenses, live, summons)
  const result = saves.catastrophe(impacts, [0, 1, 2])
  assert.deepEqual([...result.survivors], [1662, 162, unit.worker, 1662, 162, 0])
  assert.equal(result.losses.get(unit.worker), 3)
  assert.equal(summons.deployed[unit.worker], 0)
  assert.equal(summons.castAt.armageddon, 17)
  assert.equal(live.size, 0)
})

test('Black Hole catches flying spines, bolts and shells between the shooter and target, even on a frozen tick', () => {
  const buildings = [{ x: 0, y: -30, maxHp: 100, buildingId: buildingCatalogs.humans.strongholds.keep[0].contentId }]
  const towers = [{ x: 0, y: 30, maxHp: 100 }]
  const input = resolveBattleInput({ ...generateLevel(41, 1), race: 'humans', buildings, towers, guards: [], terrain: undefined }, [unit.archer])
  const home = { x: 850, y: 412 }
  const scar = { spell: 'blackHole', x: home.x + 55, y: home.y, radius: 23, front: true }
  const state = () => ({ tick: 17, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} })
  const first = state()
  const battle = createBattleHorde(input, 1, defenses, first, home)
  assert.ok(battle.spawn({ x: 90, y: 0 }))
  for (let i = 0; i < 11; i++) battle.advance()
  const before = battle.snapshot()
  assert.deepEqual([before.arrows.length, before.bolts.length, before.shells.length], [1, 1, 1])
  const live = defenses.battleSaves(defenses, new Map([[1, battle]]), first)
  const stored = live.save()
  const sleeping = defenses.battleSaves(defenses, new Map(), state())
  sleeping.restore(stored, [])
  for (const saves of [live, sleeping]) assert.equal(saves.catastrophe([scar], []).losses.size, 0)
  assert.equal(live.save().encounters.get(1).ringsApplied, 1)

  const after = state()
  const resumed = defenses.battleSaves(defenses, new Map(), after)
  resumed.restore({ ...sleeping.save(), encounters: stored.encounters }, [], [scar])
  const restored = createBattleHorde(input, 2, defenses, after, home)
  resumed.resume(1, restored)
  for (const district of [battle, restored]) {
    const { arrows, bolts, shells } = district.snapshot()
    assert.deepEqual([arrows, bolts, shells], [[], [], []])
    for (let i = 0; i < 9; i++) district.advance()
    assert.equal(district.count, 1)
  }
})

for (const scar of [
  { spell: 'blackHole', x: 0, y: 0, radius: 600, ring: true },
  { spell: 'armageddon', x: 1000, y: 130, radius: 91, front: true },
  { spell: 'cataclysm', x: 1000, y: 875, radius: 850, front: true },
]) test(`${scar.spell} consumes troops without razing a sleeping or unvisited village`, () => {
  const home = { x: 1000, y: 0 }
  assert.equal(hitBy(scar, home.x, home.y), false)
  const input = resolveBattleInput({ ...generateLevel(41, 2), terrain: undefined }, [unit.worker])
  const summons = { tick: 17, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} }
  const battle = () => createBattleHorde(input, 1, defenses, summons, home)
  const original = battle()
  const hp = original.snapshot().hp
  assert.ok(original.snapshot().guards[0].hp)
  assert.ok(original.spawn({ x: 0, y: 100 }))
  const live = new Map([[1, original]])
  const saves = defenses.battleSaves(defenses, live, summons)
  const dormant = saves.save()
  const fresh = new Map()
  summons.deployed = {}
  const sleeping = defenses.battleSaves(defenses, fresh, summons)
  sleeping.restore(dormant, [])
  const result = sleeping.catastrophe([scar], [])
  assert.equal(result.losses.get(unit.worker), 1)
  assert.deepEqual(result.conquered, [])
  const restored = defenses.battleSaves(defenses, fresh, summons)
  restored.restore(sleeping.save(), [], [scar])
  for (const id of [1, 2]) {
    const current = battle()
    restored.resume(id, current)
    fresh.set(id, current)
    assert.deepEqual(current.snapshot().hp, hp)
    assert.equal(current.snapshot().guards[0].hp, 0)
    assert.equal(current.cleared, false)
  }
  assert.equal(restored.save().encounters.get(1).ringsApplied, 1)
  const captured = battle()
  restored.resume(3, captured, true)
  assert.ok(captured.cleared)
  assert.equal(restored.attempts.some(({ site }) => site === 3), false)
})
