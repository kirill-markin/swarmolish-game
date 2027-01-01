import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas, Path2D } from '@napi-rs/canvas'
import { hitByAny } from '../src/generation/scars.ts'
import { meteorShower } from '../src/meteor-shower.ts'
import { unit, unitCatalogs } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { firstBattle } from '../src/generation/opening-level.ts'
import { impactPath, spellEnd, spellInReach, spellPoint } from '../src/input/spell-geometry.ts'
import { overviewSpell, spellStatus } from '../src/input/spells.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveCatalogBattle } from '../src/simulation/horde.ts'
import * as defenses from '../src/simulation/defenses.ts'

test('overview shortcuts follow trained radius independently of damage and travel distance', () => {
  assert.equal(overviewSpell('armageddon', {}), true)
  assert.equal(overviewSpell('fireball', { 'fireball.radius': 1 }), false)
  assert.equal(overviewSpell('tornado', { 'tornado.distance': 1 }), false)
  assert.equal(overviewSpell('earthquake', { 'earthquake.damage': 1 }), false)
  assert.equal(overviewSpell('earthquake', { 'earthquake.radius': 1 }), true)
})

test('spell preview uses the projected map, trained length and the full tornado path', () => {
  const view = { x: 1200, y: 200, zoom: .5 }
  const start = spellPoint({ x: 450, y: 350 }, view, 800, 600)
  assert.deepEqual(start, { x: 1300, y: 600 })
  const drag = { x: start.x + 30, y: start.y + 40 }
  assert.equal(spellEnd(start, start, 100, 'iceWall'), undefined)
  assert.deepEqual(spellEnd(start, drag, 100, 'iceWall'), drag)
  assert.deepEqual(spellEnd(start, drag, 25, 'iceWall'), { x: 1315, y: 620 })
  const path = spellEnd(start, drag, 100, 'tornado')
  assert.deepEqual(path, { x: 1360, y: 680 })
  assert.equal(spellInReach(start, 100, start, path), true)
  assert.equal(spellInReach(start, 99, start, path), false)
})

test('legendary outlines match the area hit at the chosen world point, including gaps between meteors', () => {
  const ctx = new Canvas(1, 1).getContext('2d')
  for (const [spell, radius] of [['armageddon', 270], ['blackHole', 600], ['cataclysm', 850], ['moonfall', 2500]]) {
    const target = { x: 1031.5, y: -4099, spell, radius, destroyed: [] }
    const impacts = spell === 'armageddon' ? meteorShower(target, radius) : [target]
    const path = new Path2D(impactPath(target))
    for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
      const x = radius * i / 10, y = radius * j / 10
      assert.equal(ctx.isPointInPath(path, x, y), hitByAny(impacts, target.x + x, target.y + y))
    }
  }
})

test('one world stroke covers adjoining districts, spends one charge and draws one wall', () => {
  const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {}, wizard: { x: 4000, y: -70 } }
  const sites = [{ id: 1, x: 3800, y: -70 }, { id: 2, x: 4000, y: -70 }]
  const army = { spells: new Set(['iceWall', 'giantsFist']), abilities: new Set(['magicReserve']) }
  const level = resolveCatalogBattle({ ...firstBattle(42, 5), ...army, buildings: generateLevel(42, 1).buildings,
    guards: [] }, unitCatalogs.humans, [unit.worker])
  const region = defenses.battleRegion(new Map(), ({ level }, origin) => createBattleHorde(level, 1, defenses, summons, origin), summons)
  region.update({ type: 'region', sites, add: sites.map(({ id }) => ({ id, level, captured: false })), sessionId: 1, revision: 1 })
  const [west, east] = region.active.map(d => d.battle)
  const wall = { type: 'cast', spell: 'iceWall', target: { x: 3900, y: -95 }, end: { x: 3900, y: -45 } }
  region.cast(wall)
  assert.equal(spellStatus('iceWall', west.snapshot(), army).capacity, '1/2')
  assert.deepEqual(west.snapshot().magic[0].end, { x: 100, y: 25 })
  assert.deepEqual(east.snapshot().magic[0].end, { x: -100, y: 25 })
  assert.ok([west, east].every(b => b.snapshot().magic[0].silent))
  assert.equal(summons.worldMagic.length, 1)
  assert.deepEqual(summons.worldMagic[0].end, wall.end)
  region.cast({ ...wall })
  region.cast({ ...wall })
  const root = { ...west.snapshot(), worldMagic: defenses.visibleFields(summons.worldMagic, summons.tick), summonTick: summons.tick }
  assert.equal(spellStatus('iceWall', root, army).seconds, 6)
  assert.equal(spellStatus('iceWall', east.snapshot(), army).seconds, 15)
  assert.equal(west.snapshot().magic.length, 2)
  region.cast({ type: 'cast', spell: 'giantsFist', target: sites[1] })
  summons.tick++
  region.advance()
  assert.equal(west.snapshot().hp[0], level.buildings[0].maxHp)
  assert.ok(east.snapshot().hp[0] < level.buildings[0].maxHp)
})
