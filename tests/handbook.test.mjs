import assert from 'node:assert/strict'
import test from 'node:test'
import { Canvas } from '@napi-rs/canvas'
import { defender, settlementUnit } from '../src/content/creatures.ts'
import { unit, unitFor, wallAttack } from '../src/content/units.ts'
import { contextualDamageRows, garrisonDamageRows } from '../src/handbook-damage.ts'
import { inspectField } from '../src/input/inspect-field.ts'
import { armyFor, plans } from '../src/progression.ts'
import { hut, watchtower } from '../src/rendering/village.ts'
import { createHorde } from '../src/simulation/horde.ts'

const margin = 128

test('field picking follows painted roofs and leaves the transparent ground beside the hut clear', () => {
  globalThis.OffscreenCanvas = Canvas
  const scenery = new Canvas(288, 152).getContext('2d')
  scenery.drawImage(hut('wood'), 0, 0)
  scenery.drawImage(watchtower('stone'), 144, 0)
  const frame = {
    instances: new Float32Array([
      28, 15, 0, 0, 144, 152, 138, 0,
      168, 15, 144, 0, 144, 152, 138, 0,
    ]),
    terrainStart: 0, sceneryStart: 0, siteStart: 0, actorStart: 16,
    staged: new Float32Array(), rows: new Int32Array(400).fill(-1), links: new Int32Array(),
    actorTargets: new Int32Array(), siteTargets: Int32Array.of(0, 1),
  }
  const opaque = (u, v) => scenery.getImageData(u, v, 1, 1).data[3] !== 0
  assert.equal(inspectField(74, 83, frame, margin, opaque), undefined)
  assert.deepEqual(inspectField(100, 105, frame, margin, opaque), { kind: 'site', index: 0 })
  assert.deepEqual(inspectField(218, 57, frame, margin, opaque), { kind: 'site', index: 1 })
  assert.deepEqual(inspectField(240, 26, frame, margin, opaque), { kind: 'site', index: 1 })
})

test('field picking uses the renderer’s actor order and samples through a nearer sprite’s transparent pixels', () => {
  const sprite = new Canvas(8, 3).getContext('2d')
  sprite.fillRect(0, 0, 3, 3)
  sprite.fillRect(5, 0, 2, 3)
  const opaque = (u, v) => sprite.getImageData(u, v, 1, 1).data[3] !== 0
  const rows = new Int32Array(400).fill(-1)
  rows[margin + 30] = 1
  const frame = {
    instances: new Float32Array(),
    terrainStart: 0, sceneryStart: 0, siteStart: 0, actorStart: 0,
    staged: new Float32Array([
      19, 20, 0, 0, 3, 3, 30, 0,
      19, 20, 4, 0, 3, 3, 30, 1,
    ]),
    rows, links: Int32Array.of(-1, 0),
    actorTargets: Int32Array.of(-1, unit.worker + 1), siteTargets: new Int32Array(),
  }
  assert.deepEqual(inspectField(19, 21, frame, margin, opaque), { kind: 'defender', index: 0 })
  assert.deepEqual(inspectField(20, 21, frame, margin, opaque), { kind: 'tool', tool: unit.worker })
  rows[margin + 31] = 0
  frame.links[1] = -1
  frame.staged[6] = 31
  assert.deepEqual(inspectField(20, 21, frame, margin, opaque), { kind: 'defender', index: 0 })
})

test('wall attacks are available to ground single strikes and absent for Squire sweeps and Hookwing', () => {
  assert.ok(wallAttack(unitFor('humans', unit.engineer)))
  assert.equal(wallAttack(unitFor('humans', unit.greatsword)), undefined)
  assert.equal(wallAttack(unitFor('demons', unit.flier)), undefined)
})

const battlefield = {
  seed: 1, version: 1, number: 12, width: 648, height: 480, race: 'humans', biome: 'grassland',
  buildings: [], towers: [], guards: [],
}

test('matchup rows compare trained attackers and local defenders with only the attacker’s learned bonuses', () => {
  const army = armyFor(plans.demons, [
    { kind: 'unit', troop: unit.archerElite }, { kind: 'training', id: 'volley' },
    { kind: 'ability', id: 'deadeye' }, { kind: 'ability', id: 'siegecraft' }, { kind: 'spell', id: 'fury' },
  ])
  const guards = [
    { x: 0, y: 0, creature: settlementUnit('humans', unit.archerElite) },
    { x: 100, y: 0, creature: defender('humans', 1, 900, 101, 29) },
  ]
  const level = { ...battlefield, guards }
  const snapshot = createHorde({ ...level, ...army }, 1).snapshot()
  const context = { level, army, snapshot }
  const player = snapshot.unitSpecs.player[unit.archerElite]
  const [archer, guard] = snapshot.unitSpecs.settlement
  assert.equal(player.powers[0].ticks, 31)
  assert.equal(archer.powers[0].ticks, 52)

  const attacker = new Map(contextualDamageRows({ id: player.id, race: player.race, side: 'player', stats: player }, context))
  assert.equal(attacker.get('Light defenders'), '30 HP · 60 HP with Fury')
  assert.equal(attacker.get('Armored defenders'), '38 HP · 75 HP with Fury')
  assert.equal(attacker.get('Wood building'), '2 HP · 5 HP with Fury')
  assert.equal(attacker.get('Brick building'), '0 HP · Immune')
  assert.equal(attacker.get('Stone building'), '0 HP · Immune')
  assert.equal(attacker.get('Walls'), 'Cannot strike walls')
  assert.equal(attacker.has('Fire arrows'), false)

  const defendingArcher = new Map(contextualDamageRows({ id: archer.id, race: archer.race, side: 'settlement', stats: archer }, context))
  assert.equal(defendingArcher.get('Light attackers'), '19 HP')
  assert.equal(defendingArcher.get('Armored attackers'), '24 HP')
  assert.equal(defendingArcher.size, 3)
  const localGuard = new Map(contextualDamageRows({ id: guard.id, race: guard.race, side: 'settlement', stats: guard }, context))
  assert.equal(localGuard.get('Light attackers'), '101 HP')
  assert.equal(localGuard.get('Armored attackers'), '51 HP')
})

test('Fire Arrows have a separate wood burn and give defenders no ignition', () => {
  const army = armyFor(plans.humans, [{ kind: 'ability', id: 'fireArrows' }])
  const stats = unitFor('humans', unit.archer)
  const entry = { id: unit.archer, race: 'humans', side: 'player', stats }
  const rows = new Map(contextualDamageRows(entry, { army }))
  for (const material of ['Wood', 'Brick', 'Stone']) assert.equal(rows.get(`${material} building`), '0 HP · Immune')
  assert.match(rows.get('Fire arrows'), /Wood buildings only.*8 HP every 10 ticks \(0\.33 s\) for 6 pulses/)
  assert.equal(new Map(contextualDamageRows({ ...entry, side: 'settlement' }, { army })).has('Fire arrows'), false)
})

test('siege previews show material damage with building-only Siegecraft and use separate wall damage', () => {
  const army = armyFor(plans.humans, [{ kind: 'ability', id: 'siegecraft' }])
  const rowsFor = id => new Map(contextualDamageRows({ id, race: 'humans', side: 'player', stats: unitFor('humans', id) }, { army }))
  const siege = rowsFor(unit.engineer)
  assert.equal(siege.get('Light defenders'), '1 HP')
  assert.equal(siege.get('Armored defenders'), '0 HP · Immune')
  assert.equal(siege.get('Brick building'), '53 HP')
  assert.equal(siege.get('Brick wall'), '35 HP')
  assert.equal(siege.get('Stone building'), '63 HP')
  assert.equal(siege.get('Stone wall'), '42 HP')
  assert.equal(rowsFor(unit.infantry).get('Wood wall'), '1 HP')
  assert.equal(rowsFor(unit.greatsword).get('Walls'), 'Cannot strike walls')
  assert.equal(rowsFor(unit.medic).size, 0)
  const garrison = new Map(garrisonDamageRows())
  assert.equal(garrison.get('Light attackers'), '48 HP')
  assert.equal(garrison.get('Armored attackers'), '12 HP')
})
