import assert from 'node:assert/strict'
import test from 'node:test'
import { settlementUnit } from '../src/content/creatures.ts'
import { isLegendary, spellIds, spellStats, spellStatus } from '../src/content/spells.ts'
import { unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { fireballBurnTicks, fireballFlightTicks, fireballKnockback, fireballScatter, fireballSplitTicks } from '../src/fireball.ts'
import { drawMagic, drawMapMagic } from '../src/rendering/magic.ts'
import { overviewCrop } from '../src/rendering/overview-layout.ts'
import { greatSpellScale, indicators, moteSize, sigils, sigilSize, sigilX } from '../src/rendering/magic-tiles.ts'
import { spellPages } from '../src/rendering/spell-pages.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { schedule, visibleFields } from '../src/simulation/world-magic.ts'
import { spellCues } from '../src/spell-cues.ts'
import { deathPoseStride, deathStride, stride } from '../src/world-core.ts'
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
  seed: 12, version: 45, number: 4, width: 1600, height: 1200, race: 'humans',
  buildings: [hall], towers: [], guards: [peasant], spells: new Set(Object.keys(spellIds)),
}

function advance(horde, count) {
  for (let i = 0; i < count; i++) horde.advance()
  return horde.snapshot()
}

test('inspection and overview art cover spell poses and secondary effects', () => {
  const view = { cx: 500, cy: 400, w: 1000, h: 800 }
  const corner = { x: view.w, y: 0 }
  const byX = new Map(sigils.map(kind => [sigilX[kind], kind]))
  const pages = Object.values(spellPages)
  function inspect(now, reduced) {
    const labels = []
    drawMagic(view, now, [], 0, 0, reduced, true, labels, corner, undefined, closeScale)
    const seen = new Set()
    for (let i = 0; i < labels.length; i += 8) {
      const size = Math.max(Math.abs(labels[i + 4]), Math.abs(labels[i + 5]))
      if (labels[i + 6] === moteSize) {
        assert.ok(size * closeScale <= moteSize * greatSpellScale)
        continue
      }
      const kind = byX.get(labels[i + 2])
      assert.ok(kind)
      seen.add(kind)
      // Ring edges are evaluated per fragment at the destination resolution.
      if (kind !== 'star' && indicators.includes(kind)) continue
      const page = pages.find(p => p.cells.includes(kind))
      assert.ok(size * closeScale <= sigilSize * (page?.scale ?? closeScale), kind + ' needs ' + Math.ceil(size * closeScale) + ' pixels')
    }
    return seen
  }
  for (const kind of Object.keys(spellIds)) {
    if (isLegendary(kind)) continue
    const upgrades = { [kind + '.radius']: 1, 'fireball.burningGround': 1, 'giantsFist.shockwave': 1 }
    const fields = schedule({ spells: new Set([kind]), upgrades }, {}, 0, kind, center, post)
    const end = Math.max(...fields.map(f => f.until))
    for (const reduced of [true, false]) {
      let visible = false
      for (let tick = 0; tick < end; tick++) {
        const magic = visibleFields(fields, tick)
        if (inspect({ tick, magic, effects: [] }, reduced).has(kind)) visible = true
        const zoom = .2237
        const map = []
        drawMapMagic({ ...view, zoom }, magic, tick, reduced, true, map, corner)
        for (let i = 0; i < map.length; i += 8) {
          const pixels = Math.max(Math.abs(map[i + 4]), Math.abs(map[i + 5])) * zoom
          assert.ok(pixels <= (overviewCrop(map[i + 2], pixels)?.size ?? sigilSize), kind)
        }
      }
      assert.ok(visible, kind)
    }
  }
  const colossi = ['quake', 'fissures', 'hellfire', 'fireTrail'].map(kind => ({
    ...center, kind, tick: 0, until: 36, facing: Math.PI, width: 94,
    length: kind === 'quake' || kind === 'fissures' ? 80 : 184,
  }))
  const seen = new Set()
  for (let tick = 0; tick < 36; tick++) {
    const effects = [{ ...center, kind: 'phoenix', tick: 0 }]
    for (const kind of inspect({ tick, effects, colossi }, false)) seen.add(kind)
  }
  for (const kind of ['phoenix', ...colossi.map(area => area.kind)]) assert.ok(seen.has(kind), kind)
})

test('every tactical spell accepts empty ground and spends one charge without creating a district', () => {
  const summons = { tick: 40, castAt: {} }
  const region = defenses.battleRegion(new Map(), assert.fail, summons, undefined, level)
  const target = { x: 7800, y: -11850 }
  for (const spell of level.spells) {
    const end = spell === 'iceWall' || spell === 'tornado' ? { x: target.x + 120, y: target.y } : undefined
    const command = { type: 'cast', spell, target, end }
    assert.equal(region.cast(command), !isLegendary(spell), spell)
    if (isLegendary(spell)) continue
    assert.equal(region.cast(command), false, spell)
    assert.equal(summons.castAt[spell], summons.tick)
    const field = summons.worldMagic.at(-1)
    assert.equal(field.kind, spell)
    assert.deepEqual(field.origin, target)
  }
  assert.equal(region.active.length, 0)
})

test('a Fireball strikes both armies at impact, scattering the dead and sparing airborne troops', () => {
  const battle = createHorde(level, 1, unitCatalogs.demons)
  const target = { x: 120, y: 0 }
  assert.ok(battle.cast('fireball', target))
  const before = advance(battle, fireballFlightTicks - 1)
  assert.equal(before.magic[0].tick, before.tick + 1)
  assert.equal(before.guards[0].hp, peasant.creature.body.maxHp)
  assert.ok(battle.spawn({ x: 100, y: 0 }))
  assert.ok(battle.spawn({ x: 120, y: -17 }))
  assert.ok(battle.arrive(120, 20, { slot: unit.flier, flying: true, hp: 88, shield: 0, hurtTicks: 0, facing: 0 }))
  const frame = advance(battle, 1)
  assert.equal(frame.guards[0].hp, 0)
  assert.equal(frame.casualties, 2)
  assert.equal(frame.count, 1)
  assert.equal(battle.inspect(frame.troopIds[0]).hp, 88)
  assert.equal(frame.deaths.length, 3 * deathStride)
  for (let i = 0; i < frame.deaths.length; i += deathStride) {
    assert.ok(frame.deaths[i + 4] & fireballScatter)
    const outward = Math.atan2(frame.deaths[i + 1] - target.y, frame.deaths[i] - target.x)
    assert.equal(frame.deathPoses[i / deathStride * deathPoseStride], Math.fround(outward))
  }
})

test('Fireball pushes survivors up to a wall and burning ground hurts both armies without a second push', () => {
  const guard = { ...post, creature: settlementUnit('humans', unit.infantry) }
  const battle = createHorde({ ...level, guards: [guard], upgrades: { 'fireball.burningGround': 1 } }, 1, unitCatalogs.demons)
  assert.ok(battle.cast('iceWall', { x: 162, y: -50 }, { x: 162, y: 50 }))
  assert.ok(battle.cast('fireball', { x: 104, y: 0 }))
  const before = advance(battle, fireballFlightTicks - 1)
  assert.ok(battle.arrive(82, 0, { slot: unit.infantry, flying: false, damage: 5 }))
  const impact = advance(battle, 1)
  assert.ok(impact.data[0] < 60)
  assert.ok(impact.guards[0].x > before.guards[0].x && impact.guards[0].x < 162)
  const id = impact.troopIds[0]
  const remaining = unitFor('demons', unit.infantry).body.maxHp - 5 - spellStats('fireball').damage
  assert.equal(battle.inspect(id).hp, remaining)
  const burning = advance(battle, fireballBurnTicks)
  assert.equal(battle.inspect(id).hp, remaining - 8)
  assert.equal(burning.guards[0].hp, impact.guards[0].hp - 8)
  assert.ok(burning.data[0] > impact.data[0] && burning.guards[0].x < impact.guards[0].x)
})

test('bent ice displaces both armies, leaves fliers alone and blocks the stroke through a reload', () => {
  const battle = createHorde(level, 1, unitCatalogs.demons)
  const path = [{ x: 70, y: -60 }, { x: 130, y: -60 }, { x: 130, y: 10 }]
  assert.ok(battle.spawn({ x: 88, y: -60 }))
  assert.ok(battle.arrive(110, -60, { slot: unit.flier, flying: true, hp: 88, shield: 0, hurtTicks: 0, facing: 0 }))
  assert.ok(battle.cast('iceWall', path[0], path.at(-1), path))
  const { data, guards, count } = battle.snapshot()
  assert.equal(count, 2)
  const thickness = spellStats('iceWall').radius
  assert.ok(Math.abs(data[1] + 60) >= thickness + unitFor('demons', unit.worker).body.radius)
  assert.ok(Math.abs(guards[0].x - post.x) >= thickness + peasant.creature.body.radius)
  assert.deepEqual([...data.slice(stride, stride + 2)], [110, -60])
  const restored = createHorde(level, 2, unitCatalogs.demons)
  restored.restore(structuredClone(battle.save()))
  assert.equal(restored.magic.blocked(90, -60, 2), true)
  assert.equal(restored.magic.blocked(130, -18, 2), true)
  assert.equal(restored.magic.blocked(100, -25, 2), false)
  assert.ok(restored.magic.crosses(90, -25, 175, -25, 4))
  const labels = []
  const rocks = []
  drawMagic({ cx: 0, cy: 100, w: 200, h: 200 }, restored.snapshot(), [], 0, 7, false, false, labels,
    { x: 200, y: 0 }, undefined, 1, (x, y, u, v, w, h, feet) => rocks.push([x + w / 2, feet]))
  assert.ok(rocks.some(([x, y]) => x === 130 && y < 80))
  assert.ok(rocks.every(([x, y]) => x === 130 || y === 70))
  assert.equal(restored.magic.intercept({ x: 70, y: -25 }, { x: 110, y: -25 }), false)
  assert.equal(restored.magic.intercept({ x: 90, y: -25 }, { x: 90, y: -90 }), true)
  assert.equal(restored.magic.intercept({ x: 90, y: -25 }, { x: 175, y: -25 }), true)
})

test('Tornado follows a loop at travel speed and spins on the final point through reload', () => {
  const summons = { tick: 40, castAt: {} }
  const region = defenses.battleRegion(new Map(), assert.fail, summons, undefined, level)
  const target = { x: 300, y: -600 }
  const path = [target, { x: 350, y: -600 }, { x: 350, y: -550 }, target]
  const command = { type: 'cast', spell: 'tornado', target, end: target, path }
  assert.equal(region.cast({ ...command, path: [target, { x: 500, y: -600 }, target] }), false)
  assert.ok(region.cast(command))
  const [field] = summons.worldMagic
  summons.tick = field.tick + 40
  defenses.advanceWorldMagic(summons)
  assert.equal(field.x, 350)
  assert.ok(Math.abs(field.y + 600 - (field.stats.distance * 40 / (field.until - field.tick - 1) - 50)) < .001)
  const saved = structuredClone(summons)
  for (const tick of [field.tick + 105, field.until - 1]) {
    saved.tick = tick
    defenses.advanceWorldMagic(saved)
    const [vortex] = saved.worldMagic
    assert.deepEqual({ x: vortex.x, y: vortex.y }, target)
  }
  saved.tick = field.until
  defenses.advanceWorldMagic(saved)
  assert.equal(saved.worldMagic.length, 0)
})

test('charged fireballs echo once and persist their pending impacts', () => {
  const local = { ...level, abilities: new Set(['spellEcho', 'magicReserve']),
    upgrades: { 'fireball.split': 1, 'fireball.burningGround': 1 } }
  const first = createHorde(local, 1, unitCatalogs.demons)
  assert.ok(first.cast('fireball', center))
  assert.ok(first.cast('fireball', post))
  assert.equal(first.cast('fireball', center), false)
  assert.equal(first.cast('moonfall', center), false)
  const saved = first.save()
  const restored = createHorde(local, 2, unitCatalogs.demons)
  restored.restore(structuredClone(saved))
  const approach = advance(restored, fireballFlightTicks - 1)
  assert.equal(approach.magic.length, 2)
  assert.equal(approach.hp[0], hall.maxHp)
  const impact = advance(restored, 1)
  const splits = impact.magic.filter(f => f.end)
  assert.equal(splits.length, 6)
  assert.ok(splits.every(f => f.tick === impact.tick + fireballSplitTicks))
  const state = advance(restored, fireballSplitTicks)
  const blasts = []
  const play = (voice, point, split) => { if (voice === 'fireball') blasts.push(split) }
  spellCues(impact, approach, center, false, play)
  spellCues(state, impact, center, false, play)
  assert.deepEqual(blasts, [false, false, ...Array(6).fill(true)])
  assert.equal(state.guards[0].hp, 0)
  assert.ok(state.burning[0] > 0)
  assert.equal(state.magic.filter(field => field.burning).length, 4)
  assert.deepEqual(state.magic, advance(first, state.tick).magic)
  assert.equal(spellStatus('fireball', true, state.castAt.fireball, 239).charges, 0)
  assert.equal(spellStatus('fireball', true, state.castAt.fireball, 240).charges, 1)
})

test('a Fireball already in flight keeps the damage, reach and impact tick saved under the old tree', () => {
  const battle = createHorde(level, 1, unitCatalogs.demons)
  assert.ok(battle.cast('fireball', center))
  advance(battle, 4)
  const saved = battle.save()
  const pending = saved.magic.fields[0]
  pending.radius = 43.2
  Object.assign(pending.stats, { radius: 43.2, damage: 90, cooldown: 5 })
  const restored = createHorde({ ...level, upgrades: { 'fireball.damage': 1, 'fireball.radius': 1 } }, 2, unitCatalogs.demons)
  restored.restore(saved)
  const approach = advance(restored, fireballFlightTicks - 5)
  assert.equal(approach.magic[0].radius, 43.2)
  assert.equal(approach.hp[0], hall.maxHp)
  assert.equal(advance(restored, 1).hp[0], hall.maxHp - 90)
})

test('a reload keeps the delayed outer wave and a second arrow barrage', () => {
  const guard = { ...post, creature: settlementUnit('demons', unit.fast) }
  const trained = { ...level, guards: [guard], upgrades: { 'shockWave.radius': 1, 'arrowStorm.density': 1 } }
  const battle = createHorde(trained, 1, unitCatalogs.demons)
  assert.ok(battle.cast('timeStop', post))
  assert.ok(battle.cast('shockWave', center))
  assert.ok(battle.cast('arrowStorm', post))
  assert.equal(advance(battle, 30).guards[0].x, post.x)
  const restored = createHorde(trained, 2, unitCatalogs.demons)
  restored.restore(structuredClone(battle.save()))
  assert.ok(advance(restored, 1).guards[0].x > post.x)
  assert.equal(advance(restored, 44).guards[0].hp, guard.creature.body.maxHp - 6 * spellStats('arrowStorm').density)
  assert.equal(advance(restored, 11).guards[0].hp, 0)
  assert.equal(restored.cast('arrowStorm', post), false)
})

test('the fist still damages only its target while the upgraded impact throws nearby troops', () => {
  const nearby = { ...peasant, x: 65 }
  const trained = { ...level, guards: [nearby], upgrades: { 'giantsFist.shockwave': 1 } }
  const battle = createHorde(trained, 1, unitCatalogs.demons)
  assert.ok(battle.cast('giantsFist', center))
  const frame = advance(battle, 1)
  assert.equal(frame.hp[0], hall.maxHp - spellStats('giantsFist').damage)
  assert.equal(frame.guards[0].hp, nearby.creature.body.maxHp)
  assert.ok(frame.guards[0].x > nearby.x)
})

test('Shock Front and its echo start with each visible fist impact', () => {
  const trained = { ...level, abilities: new Set(['spellEcho']), upgrades: { 'giantsFist.shockwave': 1 } }
  const fields = schedule(trained, {}, 0, 'giantsFist', center)
  const view = { cx: 500, cy: 400, w: 1000, h: 800, zoom: .2 }
  let previous = { summonTick: 0 }
  let hits = 0
  for (let tick = 1; tick <= fields.at(-1).until; tick++) {
    const worldMagic = visibleFields(fields, tick)
    const frame = { summonTick: tick, worldMagic }
    const sounds = []
    spellCues(frame, previous, center, false, voice => sounds.push(voice))
    if (sounds.length) {
      assert.deepEqual(sounds, ['giantsFist', 'shockWave'])
      const labels = []
      drawMapMagic(view, worldMagic, tick, false, true, labels, { x: view.w, y: 0 })
      assert.ok(labels.some((v, i) => i % 8 === 2 && v === sigilX.fissures))
      hits++
    }
    previous = frame
  }
  assert.equal(hits, 2)
})

test('portal crosses the enclosure, ice blocks placement, earthquake breaches stone and spares troops', () => {
  const siege = { ...level, buildings: [{ ...hall, material: 'stone' }], fort: enclose(center, 0, 36, 250) }
  const battle = createHorde(siege, 1, unitCatalogs.demons)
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
  const battle = createHorde(level, 1, unitCatalogs.demons)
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
  const restored = createHorde(level, 2, unitCatalogs.demons)
  restored.restore(structuredClone(saved))
  assert.equal(advance(restored, 600).count, 0)
  assert.equal(restored.snapshot().casualties, 0)
})

test('one cast crossing a boundary spends one charge and awards both victories', () => {
  const pulses = []
  const summons = { tick: 100, ready: {}, castAt: {}, reserved: {}, deployed: {}, changes: new Map(),
    wizard: center, wizardLife: { hp: 100, vulnerable: true, recoverAt: 0 },
    onFireball: (...pulse) => pulses.push(pulse) }
  const sites = [{ id: 1, x: -100, y: 0 }, { id: 2, x: 100, y: 0 }]
  const add = sites.map(({ id, x }) => ({
    id, level: resolveBattleInput({ ...level, guards: [], abilities: new Set(['magicReserve']), upgrades: { 'fireball.burningGround': 1 },
      buildings: [{ ...hall, x: -.8 * x, maxHp: 10 }] }, [unit.worker]),
  }))
  const region = defenses.battleRegion(new Map(), (entry, origin) =>
    createBattleHorde(entry.level, 1, defenses, summons, origin), summons)
  const primary = region.update({ revision: 1, sessionId: 1, sites: sites.slice(0, 1), add: add.slice(0, 1) })
  region.cast({ type: 'cast', spell: 'fireball', target: center })
  function tick() {
    summons.tick++
    region.advance()
  }
  for (let i = 1; i < fireballFlightTicks; i++) tick()
  assert.deepEqual(pulses, [])
  // The neighboring district finishes loading one tick before impact.
  region.update({ revision: 2, sessionId: 1, sites, add: add.slice(1) })
  tick()
  const impact = [center, 32, spellStats('fireball').damage, fireballKnockback]
  assert.deepEqual(pulses, [impact])
  const frame = primary.snapshot()
  region.frame(frame, [], [])
  assert.deepEqual(frame.captures, [1, 2])
  assert.equal(spellStatus('fireball', true, frame.castAt.fireball, summons.tick).charges, 1)
  assert.equal(frame.neighbors[0].frame.magic.length, 0)
  for (let i = 0; i < fireballBurnTicks; i++) tick()
  assert.deepEqual(pulses, [impact, [center, 32, 8, 0]])
  assert.equal(summons.wizardLife.hp, 100)
})
