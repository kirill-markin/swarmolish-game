import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { spellIds, spellStatus } from '../src/content/spells.ts'
import { unit, unitCatalogs } from '../src/content/units.ts'
import { enclose } from '../src/fort.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { createHorde } from '../src/simulation/horde.ts'

const center = { x: 0, y: 0 }
const post = { x: 130, y: 0 }
const peasant = { ...post, creature: settlementUnit('humans', unit.worker) }
const hall = { ...center, maxHp: 1200, material: 'wood', footprint: { radius: 16, height: 36 } }
const level = {
  seed: 12, version: 45, number: 4, width: 1600, height: 1200, race: 'humans', playerRace: 'demons',
  buildings: [hall], towers: [], guards: [peasant], spells: new Set(Object.keys(spellIds)),
}

function advance(horde, count) {
  for (let i = 0; i < count; i++) horde.advance()
  return horde.snapshot()
}

test('charged fireballs echo once and persist their pending impacts', () => {
  const local = { ...level, abilities: new Set(['spellEcho', 'magicReserve']),
    upgrades: { 'fireball.cooldown': 3, 'fireball.split': 1, 'fireball.burningGround': 1 } }
  const first = createHorde(local, 1)
  assert.ok(first.cast('fireball', center))
  assert.ok(first.cast('fireball', post))
  assert.equal(first.cast('fireball', center), false)
  assert.equal(first.cast('moonfall', center), false)
  const saved = first.save()
  const restored = createHorde(local, 2)
  restored.restore(structuredClone(saved))
  const state = advance(restored, 16)
  assert.equal(state.guards[0].hp, 0)
  assert.ok(state.burning[0] > 0)
  assert.equal(state.magic.filter(field => field.burning).length, 4)
  assert.deepEqual(state.magic, advance(first, 16).magic)
  assert.equal(spellStatus('fireball', local.upgrades, true, state.castAt.fireball, 149).charges, 0)
  assert.equal(spellStatus('fireball', local.upgrades, true, state.castAt.fireball, 150).charges, 1)
})

test('portal crosses the enclosure, ice blocks placement, earthquake breaches stone and spares troops', () => {
  const siege = { ...level, buildings: [{ ...hall, material: 'stone' }], fort: enclose(center, 0, 36, 250) }
  const battle = createHorde(siege, 1)
  const gap = { x: 40, y: 0 }
  assert.ok(!battle.spawn(gap))
  assert.ok(battle.cast('portal', gap))
  assert.ok(battle.spawn(gap))
  battle.recallAll()
  assert.ok(battle.cast('iceWall', { x: 40, y: -50 }, { x: 40, y: 50 }))
  assert.ok(!battle.spawn(gap))
  assert.ok(battle.cast('earthquake', center))
  const frame = advance(battle, 45)
  assert.ok(frame.hp[0] < hall.maxHp)
  assert.ok(frame.wallHp.every(value => !value))
  assert.equal(frame.guards[0].hp, peasant.creature.body.maxHp)
  advance(battle, 136)
  assert.ok(battle.spawn(gap))
})

test('shock wave displaces, time stop holds, resurrection consumes a body and its recruit expires', () => {
  const battle = createHorde(level, 1)
  battle.cast('shockWave', { x: 125, y: 0 })
  const pushed = advance(battle, 1).guards[0].x
  assert.ok(pushed > post.x)
  battle.cast('timeStop', post)
  assert.equal(advance(battle, 60).guards[0].x, pushed)
  battle.cast('arrowStorm', post)
  assert.equal(advance(battle, 15).guards[0].hp, 0)
  battle.cast('resurrection', post)
  assert.equal(battle.count, 1)
  const saved = battle.save()
  assert.equal(saved.magic.corpses.length, 0)
  const restored = createHorde(level, 2)
  restored.restore(structuredClone(saved))
  assert.equal(advance(restored, 600).count, 0)
  assert.equal(restored.snapshot().casualties, 0)
})

test('one cast crossing a boundary spends one charge and awards both victories', () => {
  const summons = { tick: 100, ready: {}, castAt: {}, reserved: {}, deployed: {}, changes: new Map() }
  const sites = [{ id: 1, x: -100, y: 0 }, { id: 2, x: 100, y: 0 }]
  const add = sites.map(({ id, x }) => ({
    id, level: resolveBattleInput({ ...level, guards: [], abilities: new Set(['magicReserve']),
      buildings: [{ ...hall, x: -.8 * x, maxHp: 10 }] }, unitCatalogs.demons, [unit.worker]),
  }))
  const region = defenses.battleRegion(new Map(), (entry, origin) =>
    createBattleHorde(entry.level, 1, defenses, summons, origin), summons)
  const primary = region.update({ revision: 1, sessionId: 1, sites, add })
  region.cast({ type: 'cast', spell: 'fireball', target: center })
  region.advance()
  const frame = primary.snapshot()
  region.frame(frame, [], [])
  assert.deepEqual(frame.captures, [1, 2])
  assert.equal(spellStatus('fireball', undefined, true, frame.castAt.fireball, summons.tick).charges, 1)
  assert.equal(frame.neighbors[0].frame.magic[0].silent, true)
})
