import assert from 'node:assert/strict'
import test from 'node:test'
import { biomeId } from '../src/content/biomes.ts'
import { ground } from '../src/content/ground.ts'
import { bolt, strongholds } from '../src/content/buildings.ts'
import { faction, settlementUnit } from '../src/content/creatures.ts'
import { unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { enclose, span } from '../src/fort.ts'
import { fireArrows } from '../src/content/battle-rules.ts'
import { ringFrame, ringRow } from '../src/rendering/effects.ts'
import { drawDamageNumbers } from '../src/rendering/numbers.ts'
import { unitAnimationFrame } from '../src/rendering/unit-sheet.ts'
import { createGrid } from '../src/simulation/grid.ts'
import { advanceGuards, createGuards } from '../src/simulation/guards.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { navigation } from '../src/simulation/navigation.ts'
import { createPowers } from '../src/simulation/powers.ts'
import { createSiege } from '../src/simulation/siege.ts'
import { center, obstruction, tile } from '../src/terrain.ts'
import { deathStride, deathTicks, deflectionTicks, radius, stride } from '../src/world.ts'

const flat = {
  seed: 1, version: 1, number: 12, width: 648, height: 480, race: 'humans', playerRace: 'humans',
  biome: biomeId.grassland, buildings: [], towers: [], guards: [],
}

function spawn(horde, id, x, y = 0) {
  horde.select(id)
  horde.spawn({ x, y })
}

function until(horde, limit, predicate) {
  for (let t = 0; t <= limit; t++) {
    const frame = horde.snapshot()
    if (predicate(frame)) return frame
    horde.advance()
  }
  assert.fail('Battle did not reach the expected state')
}

function advance(horde, ticks) {
  for (let t = 0; t < ticks; t++) horde.advance()
  return horde.snapshot()
}

test('either owner can fire the arbalist at full range and its bolts keep their targets through compaction', () => {
  const arbalist = settlementUnit('humans', unit.archerElite)
  const [bolt] = arbalist.powers
  const gap = bolt.trigger
  const x = gap + 2 * arbalist.body.radius
  const level = { ...flat, guards: [{ x: 0, y: 0, creature: arbalist }] }
  const horde = createHorde(level, 1)
  spawn(horde, unit.medic, 250, 170)
  spawn(horde, unit.archerElite, x)
  const launched = until(horde, 30, frame => frame.arrows.length === 2)
  assert.equal(launched.data[stride], x)
  assert.equal(launched.guards[0].x, 0)
  assert.equal(launched.data[2 * stride - 1], unit.archerElite)
  assert.equal(launched.unitSpecs.player[unit.archerElite].faction, faction.player)
  assert.equal(launched.unitSpecs.settlement[0].faction, faction.enemy)
  assert.ok(launched.arrows.every(shot => shot.flightTicks === bolt.flightTicks))
  horde.erase({ x: launched.data[0], y: launched.data[1] })
  spawn(horde, unit.medic, 250, 170)
  const landed = advance(horde, bolt.flightTicks)
  assert.equal(landed.data[5], unit.archerElite)
  assert.equal(landed.guards[0].hp, arbalist.body.maxHp - bolt.damage)
  const incoming = landed.damage.filter(hit => hit.kind === 'incoming')
  assert.deepEqual(incoming.map(({ x, amount }) => [x, amount]), [[x, bolt.damage]])
})

test('an arbalist can hit a building from 112 units beyond its footprint', () => {
  const structure = { x: 0, y: 0, kind: 'hut', maxHp: 120 }
  const horde = createHorde({ ...flat, buildings: [structure] }, 1)
  const spec = unitFor('humans', unit.archerElite)
  const [bolt] = spec.powers
  const x = strongholds.hut.radius + spec.body.radius + bolt.trigger
  spawn(horde, unit.archerElite, x)
  const landed = until(horde, 40, frame => frame.hits > 0)
  assert.equal(landed.data[0], x)
  assert.equal(landed.hp[0], structure.maxHp - 2)
})

test('Siegecraft rounds the arbalist hit once and damage numbers show the exact HP lost', () => {
  const structure = { x: 0, y: 0, kind: 'hut', material: 'wood', maxHp: 10 }
  const horde = createHorde({ ...flat, buildings: [structure], abilities: new Set(['siegecraft', 'fireArrows']) }, 1)
  spawn(horde, unit.archerElite, 100)
  const hit = until(horde, 40, frame => frame.hits > 0)
  assert.equal(hit.hp[0], 7)
  const burn = advance(horde, fireArrows.interval)
  assert.equal(burn.hp[0], 0)
  assert.deepEqual(burn.damage.map(({ kind, amount }) => [kind, amount]), [['arrow', 3], ['fire', 7]])
  const digits = []
  drawDamageNumbers({ w: 360, h: 240, cx: 180, cy: 120 }, burn.damage, burn.tick, false, (x, y, u) => digits.push(u))
  assert.equal(digits.length, 2)
  assert.ok(digits.every(Number.isFinite))
})

test('boosted melee, plain bows and sweeps retain exact structural immunities', () => {
  for (const race of ['humans', 'demons']) {
    const troops = [[unit.worker, race === 'humans' ? 6 : 3], [unit.infantry, 12], [unit.archer, 0],
      [unit.greatsword, race === 'humans' ? 54 : 60]]
    if (race === 'humans') troops.push([unit.greatswordElite, 120])
    else troops.push([unit.greatswordVeteran, 47], [unit.greatswordElite, 36])
    for (const material of ['wood', 'brick', 'stone']) {
      const structure = { x: 0, y: 0, kind: 'hut', material, maxHp: 120 }
      for (const [id, woodDamage] of troops) {
        const { body, powers: [attack] } = unitFor(race, id)
        const gap = attack.shape === 'arrow' ? 40 : attack.trigger
        const horde = createHorde({
          ...flat, playerRace: race, buildings: [structure], abilities: new Set(['siegecraft']), spells: new Set(['fury']),
        }, 1)
        horde.cast('fury')
        spawn(horde, id, strongholds.hut.radius + body.radius + gap)
        const hit = until(horde, 40, frame => frame.hits || frame.deflections.length)
        const loss = material === 'wood' ? woodDamage : 0
        assert.equal(hit.hp[0], structure.maxHp - loss)
        assert.deepEqual(hit.damage.map(event => event.amount), loss ? [loss] : [])
        assert.equal(hit.deflections.length, loss ? 0 : 1)
      }
    }
  }
})

test('simultaneous blocked bolts leave bounded ricochets and no damage numbers', () => {
  const maxHp = 120
  const horde = createHorde({ ...flat, buildings: [{ x: 0, y: 0, material: 'stone', maxHp }] }, 1)
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6
    spawn(horde, unit.archerElite, 95 * Math.cos(angle), 95 * Math.sin(angle))
  }
  const impact = until(horde, 35, frame => frame.deflections.length)
  assert.equal(impact.impacts.arrowStone, 12)
  assert.equal(impact.deflections.length, 2)
  assert.ok(impact.deflections.every(hit => hit.tick === impact.tick && Number.isFinite(hit.ricochet)))
  assert.deepEqual([impact.hp[0], impact.hits, impact.damage], [maxHp, 0, []])
  assert.deepEqual(advance(horde, deflectionTicks).deflections, [])
})

test('both siege crews break masonry, barely damage bodies and die to one garrison arrow', () => {
  for (const [race, structuralHits] of [['humans', [28, 35, 42]], ['demons', [22, 28, 33]]]) {
    const engineer = unitFor(race, unit.engineer)
    const structure = { x: 0, y: 0, kind: 'hut', maxHp: 120 }
    const contact = strongholds.hut.radius + engineer.body.radius + engineer.powers[0].trigger
    for (const [i, material] of ['wood', 'brick', 'stone'].entries()) {
      const horde = createHorde({ ...flat, playerRace: race, buildings: [{ ...structure, material }] }, 1)
      spawn(horde, unit.engineer, contact)
      const hit = until(horde, 30, frame => frame.hits)
      assert.equal(hit.hp[0], 120 - structuralHits[i])
      assert.deepEqual(hit.damage.map(event => event.amount), [structuralHits[i]])
    }
    for (const [id, loss] of [[unit.worker, 1], [unit.infantryElite, 0]]) {
      const defender = settlementUnit(race, id)
      const creature = { ...defender, behavior: { ...defender.behavior, aggro: 0 } }
      const horde = createHorde({ ...flat, playerRace: race, race, guards: [{ x: 0, y: 0, creature }] }, 1)
      spawn(horde, unit.engineer, defender.body.radius + engineer.body.radius + engineer.powers[0].trigger)
      const hit = until(horde, 30, frame => frame.hits || frame.deflections.length)
      assert.equal(hit.guards[0].hp, defender.body.maxHp - loss)
      assert.deepEqual(hit.damage.map(event => event.amount), loss ? [loss] : [])
    }
    const horde = createHorde({
      ...flat, playerRace: race, buildings: [{ ...structure, garrison: strongholds.hut.garrison }],
    }, 1)
    horde.advance()
    spawn(horde, unit.engineer, contact)
    const shot = advance(horde, 4 + bolt.flightTicks)
    assert.equal(shot.casualties, 1)
    assert.deepEqual(shot.damage.filter(event => event.kind === 'incoming').map(event => event.amount), [engineer.body.maxHp])
    assert.equal(shot.hp[0], race === 'humans' ? 120 : 98)
  }
})

test('the same infantry melee power lands for both owners against a different-sized body', () => {
  const human = settlementUnit('humans', unit.infantryElite)
  const demon = unitFor('demons', unit.infantryVeteran)
  const horde = createHorde({
    ...flat, playerRace: 'demons', guards: [{ x: 0, y: 0, creature: human }],
  }, 1)
  spawn(horde, unit.infantryVeteran, human.body.radius + demon.body.radius + demon.powers[0].trigger)
  const staggered = until(horde, 18, f => f.hits)
  assert.equal(staggered.guards[0].attackTick, -1)
  assert.ok(staggered.effects.some(effect => effect.kind === 'disrupt'))
  assert.ok(!staggered.damage.some(hit => hit.kind === 'incoming'))
  const frame = until(horde, 35, f => f.damage.some(hit => hit.kind === 'incoming'))
  assert.equal(frame.guards[0].hp, human.body.maxHp - 11)
  assert.equal(frame.damage.find(hit => hit.kind === 'incoming').amount, 15)
  assert.equal(frame.unitSpecs.player[unit.infantryVeteran].race, 'demons')
  assert.equal(frame.unitSpecs.settlement[0].race, 'humans')
})

test('greatswords on both sides commit to a forward strike that tags a second enemy', () => {
  const sword = settlementUnit('humans', unit.greatsword)
  const peasant = settlementUnit('humans', unit.worker)
  const horde = createHorde({
    ...flat,
    guards: [{ x: 0, y: 0, creature: sword }, { x: 0, y: 20, creature: peasant }],
  }, 1)
  spawn(horde, unit.greatsword, 28)
  spawn(horde, unit.worker, 31, 20)
  const before = advance(horde, sword.powers[0].impactTick)
  assert.equal(before.impacts.slam, 0)
  assert.equal(before.count, 2)
  const after = advance(horde, 1)
  assert.equal(after.impacts.slam, 2)
  assert.equal(after.casualties, 1)
  assert.equal(after.guards[1].hp, 0)
  assert.equal(after.guards[0].hp, sword.body.maxHp - 36)
  assert.deepEqual([...after.deathUnits], [unit.worker, 1])
  assert.deepEqual([after.deaths[2], after.deaths[deathStride + 2]], [faction.player, faction.enemy])
  assert.equal(after.unitSpecs.settlement[after.deathUnits[1]].appearance.kind, 'worker')
  const expired = advance(horde, deathTicks)
  assert.equal(expired.deaths.length, 0)
  assert.equal(expired.deathUnits.length, 0)
  assert.equal(expired.deathPoses.length, 0)
})

test('a fallen player greatsword retains its armored spec after troop compaction', () => {
  const arbalist = settlementUnit('humans', unit.archerElite)
  const creature = { ...arbalist, powers: [{ ...arbalist.powers[0], damage: 900 }] }
  const horde = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature }] }, 1)
  spawn(horde, unit.greatsword, 78)
  spawn(horde, unit.medic, 240, 150)
  const frame = until(horde, 40, frame => frame.casualties > 0)
  assert.equal(frame.data[5], unit.medic)
  assert.equal(frame.deaths.length, deathStride)
  assert.equal(frame.deaths[2], faction.player)
  assert.equal(frame.deathUnits[0], unit.greatsword)
  assert.equal(frame.unitSpecs.player[frame.deathUnits[0]].appearance.kind, 'armoredGuard')
  assert.equal(frame.deathPoses[1], 0)
})

test('medics follow and restore wounded allies on both sides of the siege', () => {
  const medic = settlementUnit('humans', unit.medic)
  const sword = settlementUnit('humans', unit.greatsword)
  const horde = createHorde({
    ...flat, guards: [{ x: 13.75, y: 0, creature: sword }, { x: 100, y: 0, creature: medic }],
  }, 1)
  spawn(horde, unit.greatsword, -13.75)
  spawn(horde, unit.medic, -100)
  const moving = advance(horde, 3)
  assert.ok(moving.data[stride] > -100)
  assert.ok(moving.guards[1].x < 100)
  const healed = until(horde, 60, frame => new Set(frame.unitHeals.map(event => event.faction)).size === 2)
  assert.ok(healed.unitHeals.every(event => event.amount === medic.powers[0].amount))
  assert.equal(healed.guards[0].hp, sword.body.maxHp - 36 + medic.powers[0].amount)

  const amount = medic.powers[0].amount
  const creature = { ...sword, powers: [{ ...sword.powers[0], damage: 2 * amount, ticks: 200 }] }
  const triage = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature }] }, 1)
  spawn(triage, unit.greatsword, 28, -14)
  spawn(triage, unit.greatswordVeteran, 28, 14)
  spawn(triage, unit.medic, 65)
  until(triage, 30, frame => frame.damage.filter(hit => hit.kind === 'incoming').length === 2)
  const first = until(triage, 38, frame => frame.unitHeals.length > 0).unitHeals[0]
  advance(triage, medic.powers[0].ticks - 1)
  const next = until(triage, 6, frame => frame.unitHeals.length > 0).unitHeals[0]
  assert.ok(first.y * next.y < 0)
  assert.equal(first.amount, amount)
  assert.equal(next.amount, amount)
})

test('erasing a Lantern Medic’s patient after impact preserves the full interval before the next heal', () => {
  const medic = unitFor('humans', unit.medic)
  const sword = settlementUnit('humans', unit.greatsword)
  const creature = { ...sword, powers: [{ ...sword.powers[0], areaRadius: 36, damage: 24, ticks: 200 }] }
  const horde = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature }] }, 1)
  spawn(horde, unit.greatsword, 28, -22)
  spawn(horde, unit.greatswordVeteran, 28, 22)
  spawn(horde, unit.medic, 65)
  const first = until(horde, 40, frame => frame.unitHeals.length > 0).unitHeals[0]
  horde.erase(first)
  assert.equal(horde.snapshot().count, 2)
  const next = until(horde, medic.powers[0].ticks, frame => frame.unitHeals.some(heal => heal.tick !== first.tick))
  const second = next.unitHeals.find(heal => heal.tick !== first.tick)
  assert.equal(second.tick - first.tick, medic.powers[0].ticks)
  assert.ok(first.y * second.y < 0)
})

function strip(gap) {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    return Math.abs(x) < 12 && !(gap && y === 6) ? ground.water : ground.grass
  })
  return { cells, trail: [] }
}

test('demons on either side cross water in flight and land before dealing melee damage', () => {
  const level = { ...flat, race: 'demons', playerRace: 'demons', terrain: strip(false) }
  const hookwing = settlementUnit('demons', unit.flier)
  const jackal = settlementUnit('demons', unit.fast)
  for (const owner of [faction.player, faction.enemy]) {
    const attacker = owner === faction.player
    const creature = attacker ? jackal : hookwing
    const horde = createHorde({ ...level, guards: [{ x: -40, y: 6, creature }] }, 1)
    spawn(horde, attacker ? unit.flier : unit.fast, 40, 6)
    const crossing = until(horde, 20, frame => attacker ? frame.airborne.length : frame.guards[0].airborne)
    assert.ok(attacker ? crossing.data[4] < 0 : crossing.guards[0].attackTick < 0)
    const hit = until(horde, 40, frame => attacker ? frame.hits > 0 : frame.damage.some(hit => hit.kind === 'incoming'))
    assert.ok(attacker ? !hit.airborne.length : !hit.guards[0].airborne)
    const flier = attacker ? { x: hit.data[0], y: hit.data[1] } : hit.guards[0]
    assert.equal(obstruction(level, flier.x, flier.y, hookwing.body.radius), undefined)
    assert.ok(attacker ? flier.x < -19 : flier.x > 19)
  }
})

test('a Knight sweeps farther ahead and counters troops already attacking on either side', () => {
  const knight = settlementUnit('humans', unit.greatswordVeteran)
  const [slash] = knight.powers
  for (const id of [unit.worker, unit.medic]) {
    const creature = settlementUnit('humans', id)
    const horde = createHorde({
      ...flat, guards: [
        { x: 19, y: 0, creature: { ...creature, body: { ...creature.body, maxHp: 200 } } },
        { x: -18, y: 30, creature: { ...creature, behavior: { ...creature.behavior, aggro: 0, leash: 0 } } },
      ],
    }, 1)
    spawn(horde, unit.greatswordVeteran, 0)
    const hit = until(horde, slash.ticks, frame => frame.hits > 0)
    assert.equal(hit.guards[0].hp, 200 - Math.round(slash.damage * (id === unit.worker ? slash.counter : 1)))
    assert.equal(hit.guards[1].hp, creature.body.maxHp)
  }
  const horde = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature: knight }] }, 1)
  spawn(horde, unit.greatsword, 28)
  const hit = until(horde, slash.ticks, frame => frame.damage.some(hit => hit.kind === 'incoming'))
  assert.equal(hit.damage[0].amount, Math.round(slash.damage * slash.counter / 2))
})

test('Horn Squires sweep packed troops while Hellguards reward catching an attack in progress', () => {
  const bell = settlementUnit('humans', unit.legendary)
  const medic = settlementUnit('humans', unit.medic)
  for (const [id, engaged, loss] of [[unit.greatsword, true, 80], [unit.greatswordVeteran, false, 62], [unit.greatswordVeteran, true, 124]]) {
    const guards = [
      { x: 35, y: 0, creature: { ...bell, body: { ...bell.body, maxHp: 200 },
        behavior: engaged ? bell.behavior : { ...bell.behavior, aggro: 0, leash: 0 } } },
      { x: 14, y: 25, creature: { ...medic, behavior: { ...medic.behavior, aggro: 0, leash: 0 } } },
    ]
    const horde = createHorde({ ...flat, playerRace: 'demons', guards }, 1)
    spawn(horde, id, 0)
    const hit = until(horde, 30, frame => frame.hits > 0)
    const [attack] = hit.unitSpecs.player[id].powers
    assert.equal(hit.guards[0].hp, 200 - loss)
    assert.equal(hit.guards[1].hp, id === unit.greatsword ? 0 : medic.body.maxHp)
    assert.equal(hit.data[4], attack.impactTick)
    assert.equal(ringFrame(hit.data[4], attack), 3)
    assert.ok(ringRow(attack.areaRadius) > 0)
  }

  const id = unit.greatswordVeteran
  const hellguard = settlementUnit('demons', id)
  const horde = createHorde({ ...flat, race: 'demons', guards: [{ x: 0, y: 0, creature: hellguard }] }, 1)
  spawn(horde, unit.greatsword, 36)
  const hit = until(horde, 20, frame => frame.damage.some(hit => hit.kind === 'incoming'))
  assert.deepEqual(hit.damage.map(hit => hit.amount), [62])
  assert.equal(ringFrame(hit.guards[0].attackTick, hellguard.powers[0]), 3)
  assert.equal(unitAnimationFrame(hellguard.art, hit.guards[0], hellguard.powers[0], hit.tick), 6)
})

test('Pit Sovereigns time a single armor-breaking contact for both armies', () => {
  const id = unit.greatswordElite
  const sovereign = settlementUnit('demons', id)
  for (const [target, loss] of [[unit.fast, 60], [unit.greatsword, 180]]) {
    const foe = settlementUnit('humans', target)
    const neighbor = settlementUnit('humans', unit.medic)
    const guards = [
      { x: 35, y: 0, creature: { ...foe, behavior: { ...foe.behavior, aggro: 0, leash: 0 } } },
      { x: 20, y: 25, creature: { ...neighbor, behavior: { ...neighbor.behavior, aggro: 0, leash: 0 } } },
    ]
    const horde = createHorde({ ...flat, playerRace: 'demons', guards }, 1)
    spawn(horde, id, 0)
    const before = advance(horde, 30)
    assert.equal(before.hits, 0)
    const hit = advance(horde, 1)
    assert.deepEqual(hit.damage.map(h => [h.amount, h.flash]), [[loss, faction.player]])
    assert.equal(hit.guards[1].hp, neighbor.body.maxHp)
    assert.equal(hit.effects.some(effect => effect.kind === 'expose'), false)
    const state = { x: hit.data[0], y: hit.data[1], attackTick: hit.data[4], runPhase: hit.data[3], idleTicks: 0 }
    assert.equal(unitAnimationFrame(sovereign.art, state, sovereign.powers[0], hit.tick), 6)

    const defense = createHorde({ ...flat, race: 'demons', guards: [{ x: 0, y: 0, creature: sovereign }] }, 1)
    spawn(defense, target, 35)
    spawn(defense, unit.medic, 20, 25)
    const counter = until(defense, 33, frame => frame.damage.some(hit => hit.kind === 'incoming'))
    assert.deepEqual(counter.damage.filter(h => h.kind === 'incoming').map(h => [h.amount, h.flash]), [[loss, faction.enemy]])
    assert.equal(unitAnimationFrame(sovereign.art, counter.guards[0], sovereign.powers[0], counter.tick), 6)
  }
})

test('Archangels on both sides strike above ground units and only land with an open footprint', () => {
  const angel = settlementUnit('humans', unit.greatswordElite)
  const medic = settlementUnit('humans', unit.medic)
  const patient = { ...medic, body: { ...medic.body, maxHp: 400 } }
  for (const crowded of [true, false]) {
    const horde = createHorde({ ...flat, guards: [{ x: 29, y: 0, creature: patient }] }, 1)
    spawn(horde, unit.greatswordElite, 0)
    assert.deepEqual(advance(horde, 1).airborne, [0])
    if (crowded) spawn(horde, unit.medic, 0)
    const hit = until(horde, angel.powers[0].ticks, frame => frame.guards[0].hp < patient.body.maxHp)
    assert.equal(hit.count, crowded ? 2 : 1)
    assert.deepEqual(hit.airborne, [0])
    if (crowded) assert.deepEqual([...hit.data.slice(stride, stride + 2)], [0, 0])
    assert.deepEqual(advance(horde, 5).airborne, crowded ? [0] : [])
  }
  const defending = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature: angel }] }, 1)
  spawn(defending, unit.medic, 29)
  assert.equal(advance(defending, 1).guards[0].airborne, true)
  spawn(defending, unit.worker, 0)
  const hit = until(defending, angel.powers[0].ticks, frame => frame.casualties === 1)
  assert.equal(hit.data[5], unit.worker)
  assert.equal(hit.data[4], -1)
  assert.deepEqual([...hit.data.slice(0, 2)], [0, 0])
  const recovery = advance(defending, 5)
  assert.equal(recovery.guards[0].airborne, true)
  assert.equal(recovery.guards[0].hp, angel.body.maxHp)
})

test('an Archangel recovers after a kill or after landing outside a wall that hides its target', () => {
  const angel = settlementUnit('humans', unit.greatswordElite)
  const [cut] = angel.powers
  const medic = settlementUnit('humans', unit.medic)
  const patient = { ...medic, body: { ...medic.body, radius: angel.body.radius, maxHp: 400 },
    behavior: { ...medic.behavior, aggro: 0, leash: 0 } }
  const keep = { x: 0, y: 0, maxHp: 2000 }
  for (const hidden of [false, true]) {
    const level = hidden
      ? { ...flat, buildings: [keep], fort: enclose(keep, 0, 0, 200), guards: [{ x: 75, y: 0, creature: patient }] }
      : { ...flat, guards: [
        { x: 29, y: 0, creature: { ...patient, body: { ...patient.body, maxHp: 1 } } },
        { x: -32, y: 0, creature: patient },
      ] }
    const horde = createHorde(level, 1)
    const x = hidden ? 110 : 0
    spawn(horde, unit.greatswordElite, x)
    const hit = until(horde, cut.ticks, frame => frame.hits === 1)
    assert.equal(hit.guards[0].hp, hidden ? 400 - cut.damage : 0)
    for (let swing = cut.impactTick; swing < cut.ticks; swing++) {
      const frame = swing === cut.impactTick ? hit : advance(horde, 1)
      assert.equal(frame.data[4], swing)
      assert.deepEqual(frame.airborne, swing < cut.impactTick + 4 ? [0] : [])
      assert.deepEqual([frame.data[0], frame.data[1], frame.hits], [x, 0, 1])
    }
    const next = advance(horde, 1)
    assert.equal(next.data[4], 0)
    assert.deepEqual(next.airborne, [0])
  }
})

test('ground archers on both sides back out from directly under a flier without entering water', () => {
  const angel = settlementUnit('humans', unit.greatswordElite)
  const bow = settlementUnit('humans', unit.archer)
  const x = bow.body.radius, y = 6
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) =>
    center(flat, index).x < 0 ? ground.water : ground.grass)
  const terrain = { cells, trail: [] }
  const horde = createHorde({ ...flat, terrain, guards: [{ x, y, creature: angel }] }, 1)
  spawn(horde, unit.medic, x + 29, y)
  assert.equal(advance(horde, 1).guards[0].airborne, true)
  spawn(horde, unit.archer, x, y)
  const player = advance(horde, 1)
  assert.equal(player.data[stride + 4], -1)
  assert.equal(player.guards[0].attackTick, 1)

  const level = { ...flat, terrain, guards: [{ x, y, creature: bow }] }
  const units = new Float32Array(stride)
  const grid = createGrid({ airborne: () => true, radiusAt: () => angel.body.radius,
    maxRadius: () => angel.body.radius, standardOnly: () => false })
  grid.insert(units, 0, x, y)
  const input = resolveBattleInput(level, unitCatalogs.humans, [])
  const state = createGuards(input, [], grid, () => true)
  const clear = (x, y, size) => !obstruction(level, x, y, size)
  advanceGuards(input, [], state, [bow], units, grid, {
    ground: clear, clear, pace: () => 1, track: () => -2, troopRadius: () => angel.body.radius,
    point: () => ({ x, y }), size: () => angel.body.radius, airborne: () => true,
    land: clear, paceFor: () => 1,
    visible: () => true, apply: () => assert.fail('Archer fired inside minimum range'),
    charge: () => assert.fail('Archer began a windup inside minimum range'),
    recoveryBonus: () => 0,
  }, 1)
  assert.equal(state.guards[0].attackTick, -1)

  for (const archer of [{ x: player.data[stride], y: player.data[stride + 1] }, state.guards[0]]) {
    assert.ok(clear(archer.x, archer.y, bow.body.radius))
    assert.ok(Math.hypot(archer.x - x, archer.y - y) > 0)
  }
})

test('a tracked arrow resolves its contact when the target moves and changes altitude', () => {
  const [bow] = settlementUnit('humans', unit.archer).powers
  for (const departure of [0, 46]) {
    let point = { x: 90, y: 0 }
    let elevation = departure
    const hits = []
    const arrows = createPowers(() => point, () => 10, () => elevation, () => assert.fail('Unexpected melee hit'),
      (shot, contact) => hits.push({ target: shot.target, ...contact }), () => undefined,
      () => assert.fail('Unexpected heal'), () => assert.fail('Unexpected sweep'))
    arrows.apply(faction.player, bow, 0, 0, 0, 2, point, 0, false, 0, 34)
    const [launch] = arrows.snapshot()
    assert.deepEqual([launch.toX, launch.toY, launch.elevation ?? 0], [80, 0, departure])
    point = { x: 0, y: 90 }
    elevation = 46 - departure
    const [tracking] = arrows.snapshot()
    assert.deepEqual([tracking.toX, tracking.toY, tracking.elevation ?? 0, tracking.sourceElevation], [0, 80, elevation, 34])
    arrows.land(launch.impact)
    assert.deepEqual(hits, [{ target: 2, x: 0, y: 80 }])
    assert.deepEqual(arrows.snapshot(), [])
  }
})

test('both Archangels report melee contact on the target surface in an airborne duel', () => {
  const angel = settlementUnit('humans', unit.greatswordElite)
  const horde = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature: angel }] }, 1)
  const x = 29
  spawn(horde, unit.greatswordElite, x)
  const hit = until(horde, 30, frame => frame.damage.length === 2)
  assert.deepEqual(hit.airborne, [0])
  assert.equal(hit.guards[0].airborne, true)
  assert.deepEqual(hit.damage.map(event => [Math.round(event.x * 2) / 2, event.y, event.elevation, event.flash]), [
    [x - angel.body.radius, 0, angel.movement.altitude, faction.enemy],
    [angel.body.radius, 0, angel.movement.altitude, faction.player],
  ])
})

test('an archer can wound or kill an Archangel over water at full strength on either side', () => {
  const angel = settlementUnit('humans', unit.greatswordElite)
  const bow = settlementUnit('humans', unit.archer)
  const [shot] = bow.powers
  for (const attacking of [true, false]) {
    const creature = attacking ? bow : { ...angel, body: { ...angel.body, maxHp: shot.damage } }
    const level = { ...flat, terrain: strip(false), guards: [{ x: -55, y: 6, creature }] }
    const horde = createHorde(level, 1)
    spawn(horde, attacking ? unit.greatswordElite : unit.archer, 55, 6)
    const release = until(horde, 45, frame => frame.arrows.some(arrow => arrow.elevation === angel.movement.altitude))
    const hit = advance(horde, shot.flightTicks)
    assert.ok(hit.damage.some(hit => hit.amount === shot.damage && hit.elevation === angel.movement.altitude))
    if (!attacking) {
      assert.equal(hit.deathUnits[0], 0)
      assert.equal(hit.deathPoses[1], angel.movement.altitude)
    }
    assert.equal(hit.tick, release.tick + shot.flightTicks)
  }
})

test('a Hookwing retains its facing and altitude when erased or killed during a crossing', () => {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) =>
    Math.abs(center(flat, index).x) < 36 ? ground.water : ground.grass)
  const wing = settlementUnit('demons', unit.flier)
  const arbalist = settlementUnit('humans', unit.archerElite)
  for (const owner of [faction.player, faction.enemy]) {
    const attacking = owner === faction.player
    const creature = attacking
      ? { ...arbalist, powers: [{ ...arbalist.powers[0], damage: 900 }] }
      : { ...wing, body: { ...wing.body, maxHp: 1 } }
    const level = {
      ...flat, playerRace: attacking ? 'demons' : 'humans', race: attacking ? 'humans' : 'demons',
      terrain: { cells, trail: [] }, guards: [{ x: attacking ? -52 : 52, y: 6, creature }],
    }
    const horde = createHorde(level, 1)
    spawn(horde, attacking ? unit.flier : unit.archerElite, attacking ? 52 : -52, 6)
    const launched = until(horde, 30, frame => frame.arrows.length > 0)
    const before = advance(horde, launched.arrows[0].impact - launched.tick - 1)
    assert.ok(attacking ? before.airborne.includes(0) : before.guards[0].airborne)
    if (attacking) {
      const other = createHorde(level, 2)
      spawn(other, unit.flier, 52, 6)
      const flying = advance(other, before.tick)
      other.erase({ x: flying.data[0], y: flying.data[1] })
      assert.deepEqual(other.snapshot().erasures, [{
        x: flying.data[0], y: flying.data[1], kind: unit.flier, facing: flying.data[2],
        elevation: wing.movement.altitude, tick: flying.tick,
      }])
    }
    const after = advance(horde, 1)
    const facing = attacking ? before.data[2] : after.guards[0].facing
    assert.ok(Math.abs(facing - Math.PI / 4) > 0.4)
    assert.deepEqual([...after.deathPoses], [Math.fround(facing), wing.movement.altitude])
    assert.deepEqual([...after.deaths], [
      attacking ? before.data[0] : after.guards[0].x,
      attacking ? before.data[1] : after.guards[0].y, owner, after.tick, 0,
    ])
  }
})

test('Hookwings on both sides land beside a target when the direct approach ends over water', () => {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    const island = Math.abs(x) < 12 && y === 6
    const pad = Math.abs(x + 12) < 12 && (y === 18 || y === 30)
    return x < -48 || island || pad ? ground.grass : ground.water
  })
  const level = { ...flat, race: 'demons', playerRace: 'demons', terrain: { cells, trail: [] } }
  const hookwing = settlementUnit('demons', unit.flier)
  const imp = settlementUnit('demons', unit.worker)
  const post = { ...imp, behavior: { ...imp.behavior, leash: 0 } }
  for (const owner of [faction.player, faction.enemy]) {
    const attacking = owner === faction.player
    const guards = [attacking ? { x: -5, y: 6, creature: post } : { x: -62, y: 6, creature: hookwing }]
    const horde = createHorde({ ...level, guards }, 1)
    spawn(horde, attacking ? unit.flier : unit.medic, attacking ? -62 : -5, 6)
    until(horde, 20, frame => attacking ? frame.airborne.length : frame.guards[0].airborne)
    const hit = until(horde, 40, frame => attacking ? frame.hits > 0 : frame.damage.some(hit => hit.kind === 'incoming'))
    const flier = attacking ? { x: hit.data[0], y: hit.data[1] } : hit.guards[0]
    const targetRadius = attacking ? imp.body.radius : unitFor('demons', unit.medic).body.radius
    assert.ok(attacking ? !hit.airborne.length : !hit.guards[0].airborne)
    assert.equal(obstruction(level, flier.x, flier.y, hookwing.body.radius), undefined)
    assert.ok(Math.hypot(flier.x + 5, flier.y - 6) <= hookwing.body.radius + targetRadius + hookwing.powers[0].trigger)
    assert.ok(flier.y > 12)
  }
})

test('Hookwings on either side take an off-grid melee landing before diverting to a dry bank', () => {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    return x < -36 || y < -12 || (x > 0 && x < 36 && y > 0 && y < 24) ? ground.grass : ground.water
  })
  const level = { ...flat, race: 'demons', playerRace: 'demons', terrain: { cells, trail: [] } }
  const hookwing = settlementUnit('demons', unit.flier)
  const imp = settlementUnit('demons', unit.worker)
  const post = { ...imp, behavior: { ...imp.behavior, aggro: 0, leash: 0 } }
  for (const owner of [faction.player, faction.enemy]) {
    const attacking = owner === faction.player
    const guards = attacking ? [{ x: 18, y: 7.5, creature: post }]
      : [{ x: -56, y: 7.5, creature: hookwing }, { x: 23.5, y: 7.5, creature: post }]
    const horde = createHorde({ ...level, guards }, 1)
    spawn(horde, attacking ? unit.flier : unit.worker, attacking ? -56 : 18, 7.5)
    until(horde, 30, frame => attacking ? frame.airborne.length : frame.guards[0].airborne)
    const hit = until(horde, 80, frame => attacking ? frame.guards[0].hp === 0
      : frame.damage.some(hit => hit.kind === 'incoming' && hit.amount === imp.body.maxHp))
    const flier = attacking ? { x: hit.data[0], y: hit.data[1] } : hit.guards[0]
    assert.ok(attacking ? !hit.airborne.length : !hit.guards[0].airborne)
    assert.equal(obstruction(level, flier.x, flier.y, hookwing.body.radius), undefined)
    assert.ok(flier.x >= 7 && flier.x <= 8.5)
    assert.equal(flier.y, 7.5)
  }
})

test('Hookwings on both sides land farther along the direct attack band across an elevation boundary', () => {
  checkDirectHookwingLanding({ x: 18, y: 8.5 }, { x: -54.4, y: 1.26 }, undefined)
})

test('Hookwings on both sides touch down and attack in a dry interval between the fixed probes', () => {
  const target = { x: 18, y: 13 }
  const x = -54.4
  checkDirectHookwingLanding(target, { x, y: target.y + (target.x - x) * 3.95 / 13 }, [13.58, 13.77])
})

function checkDirectHookwingLanding(target, start, landingInterval) {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    if (x < -36 || y < -12) return ground.grass
    if (y < 0 || y > 24) return ground.water
    if (Math.abs(x) < 12) return ground.high
    return x > 12 && x < 36 ? ground.grass : ground.water
  })
  const level = { ...flat, race: 'demons', playerRace: 'demons', terrain: { cells, trail: [] } }
  const hookwing = settlementUnit('demons', unit.flier)
  const imp = settlementUnit('demons', unit.worker)
  const post = { ...imp, behavior: { ...imp.behavior, aggro: 0, leash: 0 } }
  const size = hookwing.body.radius
  const contact = size + imp.body.radius
  const slope = (target.y - start.y) / (target.x - start.x)
  const approachY = x => target.y + (x - target.x) * slope
  const atDistance = distance => {
    const x = target.x - distance / Math.hypot(1, slope)
    return [x, approachY(x), size]
  }
  assert.equal(obstruction(level, ...atDistance(contact + 0.01)), ground.cliff)
  if (landingInterval) {
    const [min, max] = landingInterval
    assert.equal(obstruction(level, ...atDistance((min + max) / 2)), undefined)
    for (let i = 0; i < 7; i++) {
      const distance = contact + 0.01 + (hookwing.powers[0].trigger - 0.02) * i / 6
      assert.ok(obstruction(level, ...atDistance(distance)))
    }
  }
  for (const owner of [faction.player, faction.enemy]) {
    const attacking = owner === faction.player
    const guards = attacking ? [{ ...target, creature: post }]
      : [{ ...start, creature: hookwing }, { x: 23.5, y: target.y, creature: post }]
    const horde = createHorde({ ...level, guards }, 1)
    spawn(horde, attacking ? unit.flier : unit.worker, attacking ? start.x : target.x, attacking ? start.y : target.y)
    const airborne = frame => attacking ? frame.airborne.length > 0 : frame.guards[0].airborne
    until(horde, 30, airborne)
    const landed = until(horde, 40, frame => !airborne(frame))
    const flier = attacking ? { x: landed.data[0], y: landed.data[1] } : landed.guards[0]
    assert.ok(Math.abs(flier.y - approachY(flier.x)) < 0.01)
    assert.ok(flier.x <= 12 - size && Math.hypot(target.x - flier.x, target.y - flier.y) <= contact + hookwing.powers[0].trigger)
    assert.equal(obstruction(level, flier.x, flier.y, size), undefined)
    if (landingInterval) {
      const [min, max] = landingInterval
      const distance = Math.hypot(target.x - flier.x, target.y - flier.y)
      assert.ok(distance > min && distance < max)
    }
    until(horde, hookwing.powers[0].ticks, frame => !airborne(frame) && (attacking ? frame.guards[0].hp === 0
      : frame.damage.some(hit => hit.kind === 'incoming' && hit.amount === imp.body.maxHp)))
  }
}

test('a narrow crossing admits a peasant but keeps mounted footprints out on both sides', () => {
  const level = { ...flat, terrain: strip(true) }
  const peasant = settlementUnit('humans', unit.worker)
  const lancer = settlementUnit('humans', unit.fast)
  for (const id of [unit.worker, unit.fast]) {
    const creature = id === unit.fast ? lancer : peasant
    const home = { x: -43, y: 6, creature }
    const outgoing = createHorde({ ...level, guards: [{ ...home, creature: { ...peasant, behavior: { ...peasant.behavior, leash: 0 } } }] }, 1)
    spawn(outgoing, id, 43, 6)
    const incoming = createHorde({ ...level, guards: [home] }, 1)
    spawn(incoming, unit.medic, 43, 6)
    const fromEast = advance(outgoing, 32)
    const fromWest = advance(incoming, 32)
    if (id === unit.worker) {
      assert.ok(fromEast.data[0] < -12)
      assert.ok(fromWest.guards[0].x > 12)
    } else {
      assert.ok(fromEast.data[0] >= 12 + lancer.body.radius)
      assert.ok(fromWest.guards[0].x <= -12 - lancer.body.radius)
    }
  }
})

test('a lancer on either side strikes a peasant in a crossing it cannot enter', () => {
  const level = { ...flat, terrain: strip(true) }
  const peasant = settlementUnit('humans', unit.worker)
  const lancer = settlementUnit('humans', unit.fast)
  const post = { ...peasant, behavior: { ...peasant.behavior, leash: 0 } }
  for (const owner of [faction.player, faction.enemy]) {
    const attacking = owner === faction.player
    const guards = attacking ? [{ x: 0, y: 6, creature: post }]
      : [{ x: 43, y: 49, creature: lancer }, { x: -10, y: 6, creature: post }]
    const horde = createHorde({ ...level, guards }, 1)
    if (attacking) spawn(horde, unit.fast, 43, 49)
    else spawn(horde, unit.worker, 0, 6)
    const hit = until(horde, 60, frame => {
      const { x, y } = attacking ? { x: frame.data[0], y: frame.data[1] } : frame.guards[0]
      assert.equal(obstruction(level, x, y, lancer.body.radius), undefined)
      assert.ok(x >= 12 + lancer.body.radius)
      return attacking ? frame.guards[0].hp === 0
        : frame.damage.some(hit => hit.kind === 'incoming' && hit.amount > peasant.powers[0].damage)
    })
    if (!attacking) assert.equal(hit.deaths[0], 0)
  }
})

test('a kite on either side finds a lateral dry firing position after crossing water', () => {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    const island = Math.abs(x) < 12 && y === 6
    const landing = Math.abs(x + 66) <= 12 && Math.abs(y - 42) <= 12
    return Math.abs(x) < 96 && !island && !landing ? ground.water : ground.grass
  })
  const level = { ...flat, terrain: { cells, trail: [] } }
  const kite = settlementUnit('humans', unit.flier)
  const peasant = settlementUnit('humans', unit.worker)
  for (const owner of [faction.player, faction.enemy]) {
    const attacking = owner === faction.player
    const guards = attacking ? [{ x: 0, y: 6, creature: { ...peasant, behavior: { ...peasant.behavior, leash: 0 } } }]
      : [{ x: -115, y: 6, creature: kite }]
    const horde = createHorde({ ...level, guards }, 1)
    spawn(horde, attacking ? unit.flier : unit.medic, attacking ? -118 : 0, 6)
    const crossing = until(horde, 25, frame => attacking ? frame.airborne.length : frame.guards[0].airborne)
    assert.equal(crossing.arrows.length, 0)
    const shot = until(horde, 65, frame => frame.arrows.some(arrow => arrow.faction === owner))
    const { x, y } = shot.arrows.find(arrow => arrow.faction === owner)
    assert.equal(obstruction(level, x, y, kite.body.radius), undefined)
    assert.ok(y > 30 && x < -54)
    assert.ok(attacking ? !shot.airborne.length : !shot.guards[0].airborne)
  }
})

test('Kites share a failed static landing search, then retry after a breach and a blocker leaving', () => {
  const keep = { x: 0, y: 0, maxHp: 120 }
  const fort = enclose(keep, 0, span, 1)
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    return Math.abs(x) === 6 && (y === -90 || y === -102) ? ground.grass : ground.water
  })
  const level = { ...flat, buildings: [keep], fort, terrain: { cells, trail: [] } }
  const kite = unitFor('humans', unit.flier)
  const size = kite.body.radius
  const contact = size + strongholds.keep.radius
  const range = { min: contact + kite.powers[0].minRange, max: contact + kite.powers[0].trigger }
  let groundChecks = 0, occupancyChecks = 0, occupied = true
  const nav = navigation(level, (x, y, radius) => {
    groundChecks++
    return !obstruction(level, x, y, radius) && !siege.blocked(x, y, radius)
  }, (goal, x, y) => siege.visible(goal, x, y))
  const siege = createSiege(fort, keep, level, nav, nav.clearLandings)
  const free = () => {
    occupancyChecks++
    return !occupied
  }
  assert.equal(nav.landingSite(0, -50, keep, range, size, 1, free), undefined)
  const failedChecks = groundChecks
  assert.ok(failedChecks > 100)
  for (let tick = 2; tick < 40; tick++) {
    for (let x = -24; x <= 24; x += 2) {
      assert.equal(nav.landingSite(x, -50, keep, range, size, tick, free), undefined)
    }
  }
  assert.equal(groundChecks, failedChecks)
  assert.equal(occupancyChecks, 0)

  const wall = fort.walls.findIndex(section => section.x === 0 && section.y === -90)
  siege.damage(wall, 1, () => assert.fail('Unexpected sapper hit'))
  assert.equal(nav.landingSite(0, -50, keep, range, size, 40, free), undefined)
  assert.ok(groundChecks > failedChecks)
  assert.ok(occupancyChecks > 0)
  const breachedChecks = groundChecks
  occupied = false
  assert.deepEqual(nav.landingSite(0, -50, keep, range, size, 41, free), { x: 0, y: -96 })
  assert.equal(groundChecks, breachedChecks)
})

test('a Kite checks a bounded batch per tick and can reach a landing beyond the shortlist', () => {
  const kite = unitFor('humans', unit.flier)
  const { radius: size } = kite.body
  const range = { min: size + kite.powers[0].minRange, max: size + kite.powers[0].trigger }
  const nav = navigation(flat, (x, y, radius) => !obstruction(flat, x, y, radius), () => true)
  const previous = { point: { x: -18, y: -102 }, firing: false }
  for (let tick = 1; tick <= 20; tick++) {
    let checks = 0
    const blocked = nav.flightLanding(-60, 0, { x: 0, y: 0 }, range, size, tick, previous, () => {
      checks++
      return false
    })
    assert.equal(blocked, undefined)
    assert.ok(checks > 0 && checks <= 32)
  }
  let landing
  for (let tick = 21; tick <= 220 && !landing; tick++) {
    landing = nav.landingSite(0, 0, { x: 0, y: 0 }, range, size, tick, (x, y) => x === 84 && y === 0)
  }
  assert.deepEqual(landing, { x: 84, y: 0 })
})

test('flightLanding reaches a dry point in the clipped rotation slot within 32 checks per tick', () => {
  const goal = { x: 2, y: 3 }
  const range = { min: 30, max: 48 }
  const size = unitFor('humans', unit.flier).body.radius
  const nav = navigation(flat, (x, y, radius) => !obstruction(flat, x, y, radius), () => true)
  const dry = { x: -18, y: -60 }
  // With the full nearby and firing batches blocked, this slot was always the 33rd probe.
  let landing
  for (let tick = 0; tick < 90 && !landing; tick++) {
    let checks = 0
    landing = nav.flightLanding(-45, 3, goal, range, size, tick, undefined, (x, y) => {
      checks++
      return x === dry.x && y === dry.y
    })
    assert.ok(checks > 0 && checks <= 32)
  }
  assert.deepEqual(landing, { point: dry, firing: false })
})

test('Kites keep a landing from the rotating probes through touchdown and a shot', () => {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    const target = Math.abs(x) === 6 && y === 6
    const crowded = Math.abs(x) < 24 && Math.abs(y + 48) < 24
    const landing = Math.abs(x - 72) < 12 && Math.abs(y) < 12
    return x < -108 || target || crowded || landing ? ground.grass : ground.water
  })
  const hut = { x: 0, y: -48, kind: 'hut', maxHp: 120 }
  const kite = settlementUnit('humans', unit.flier)
  const peasant = settlementUnit('humans', unit.worker)
  const post = { ...peasant, behavior: { ...peasant.behavior, leash: 0 } }
  for (const owner of [faction.player, faction.enemy]) {
    const attacking = owner === faction.player
    const guards = attacking ? [{ x: 0, y: 6, creature: post }]
      : [{ x: -121, y: 6, creature: { ...kite, behavior: { ...kite.behavior, aggro: 130, leash: 210 } } }]
    const level = { ...flat, buildings: [hut], guards, terrain: { cells, trail: [] } }
    const horde = createHorde(level, 1)
    if (attacking) spawn(horde, unit.medic, -200, 150)
    spawn(horde, attacking ? unit.flier : unit.medic, attacking ? -121 : 0, 6)
    const crossing = until(horde, 25, frame => attacking ? frame.airborne.length : frame.guards[0].airborne)
    assert.equal(crossing.arrows.length, 0)
    const turning = until(horde, 140, frame => (attacking ? frame.data[stride + 1] : frame.guards[0].y) < 6)
    assert.ok(attacking ? turning.airborne.length : turning.guards[0].airborne)
    if (attacking) horde.erase({ x: turning.data[0], y: turning.data[1] })
    let remaining = Infinity
    until(horde, 90, frame => {
      const flier = attacking ? { x: frame.data[0], y: frame.data[1] } : frame.guards[0]
      const distance = Math.hypot(flier.x - 72, flier.y)
      assert.ok(distance < remaining || distance === 0)
      remaining = distance
      return attacking ? !frame.airborne.length : !frame.guards[0].airborne
    })
    const shot = until(horde, kite.powers[0].ticks, frame => frame.arrows.some(arrow => arrow.faction === owner))
    const { x, y } = shot.arrows.find(arrow => arrow.faction === owner)
    assert.equal(obstruction(level, x, y, kite.body.radius), undefined)
    assert.ok(x >= 67 && x <= 77 && Math.abs(y) <= 5)
    assert.ok(attacking ? !shot.airborne.length : !shot.guards[0].airborne)
    const hit = advance(horde, kite.powers[0].flightTicks)
    if (attacking) assert.equal(hit.guards[0].hp, 0)
    else assert.ok(hit.damage.some(hit => hit.kind === 'incoming' && hit.amount === kite.powers[0].damage))
  }
})

test('a Kite finishes its dry fallback and attacks after a blocker frees the firing site mid-flight', () => {
  const cells = Array.from({ length: flat.width * flat.height / tile ** 2 }, (_, index) => {
    const { x, y } = center(flat, index)
    const target = Math.abs(x) === 6 && y === 6
    const fallback = Math.abs(x + 96) < 12 && Math.abs(y - 48) < 12
    const firing = Math.abs(x + 60) < 12 && Math.abs(y - 24) < 12
    return x < -132 || target || fallback || firing ? ground.grass : ground.water
  })
  const peasant = settlementUnit('humans', unit.worker)
  const post = { ...peasant, behavior: { ...peasant.behavior, aggro: 0, leash: 0 } }
  const level = { ...flat, guards: [{ x: 0, y: 6, creature: post }], terrain: { cells, trail: [] } }
  const horde = createHorde(level, 1)
  spawn(horde, unit.medic, -60, 24)
  spawn(horde, unit.flier, -146, 6)
  until(horde, 30, frame => frame.airborne.length && frame.data[stride + 1] > 7)
  horde.erase({ x: -60, y: 24 })

  const landed = until(horde, 25, frame => !frame.airborne.length)
  assert.deepEqual([...landed.data.slice(0, 2)], [-96, 48])
  assert.equal(landed.arrows.length, 0)
  const shot = until(horde, 45, frame => frame.arrows.length > 0)
  assert.equal(shot.airborne.length, 0)
  assert.deepEqual([shot.arrows[0].x, shot.arrows[0].y], [-60, 24])
  const hit = advance(horde, shot.arrows[0].flightTicks)
  assert.equal(hit.guards[0].hp, 0)
})

test('a defending archer retreats along the map edge and shoots within its leash', () => {
  const creature = settlementUnit('humans', unit.archer)
  const x = flat.width / 2 - creature.body.radius - 2 * radius
  const home = { x, y: 0, creature }
  const horde = createHorde({ ...flat, guards: [home] }, 1)
  spawn(horde, unit.medic, x - 30)
  const shot = until(horde, 120, frame => {
    const guard = frame.guards[0]
    assert.ok(guard.x <= x)
    assert.ok(Math.hypot(guard.x - x, guard.y) <= creature.behavior.leash)
    return frame.arrows.length > 0
  })
  assert.ok(Math.abs(shot.guards[0].y) > 30)
})

test('an engineer scales its wall damage against stone and the objective index can exceed 255', () => {
  const keep = { x: 0, y: 0, maxHp: 400 }
  const fort = enclose(keep, 256, 0, 100)
  const buildings = [...Array.from({ length: 256 }, () => ({ ...keep, maxHp: 0 })), keep]
  const horde = createHorde({ ...flat, buildings, fort }, 1)
  spawn(horde, unit.engineer, -108)
  const wall = fort.walls.findIndex(section => section.x === -90 && section.y === 0)
  const frame = until(horde, 40, f => f.wallHp[wall] < fort.maxHp)
  assert.equal(frame.wallHp[wall], fort.maxHp - 42)
  assert.equal(frame.hp[256], keep.maxHp)
})

test('infantry bypass a masonry wall and reach the wooden keep through its gate', () => {
  const keep = { x: 0, y: 0, material: 'wood', maxHp: 400 }
  const fort = enclose(keep, 0, 0, 100)
  for (const race of ['humans', 'demons']) {
    const horde = createHorde({ ...flat, playerRace: race, buildings: [keep], fort }, 1)
    spawn(horde, unit.infantry, -108)
    const hit = until(horde, 200, frame => frame.hits)
    assert.equal(hit.hp[0], keep.maxHp - 4)
    assert.deepEqual(hit.wallHp, fort.walls.map(() => fort.maxHp))
    assert.ok(hit.data[1] > 0)
  }
})

test('a Bridge Bell damages the wall beside a gate or breach narrower than its footprint', () => {
  const keep = { x: 0, y: 0, material: 'wood', maxHp: 400 }
  const engineer = unitFor('humans', unit.engineer)
  const bell = unitFor('humans', unit.legendary)
  for (const side of [1, -1]) {
    const fort = { ...enclose(keep, 0, 0, engineer.powers[0].wallDamage), materials: { rampart: 'wood', gate: 'wood' } }
    const horde = createHorde({ ...flat, buildings: [keep], fort }, 1)
    if (side < 0) {
      const wall = fort.walls.findIndex(section => section.x === 0 && section.y < 0 && !section.vertical)
      spawn(horde, unit.engineer, 0, -120)
      const breached = until(horde, 45, frame => frame.wallHp[wall] === 0)
      horde.erase({ x: breached.data[0], y: breached.data[1] })
    }
    const before = horde.snapshot().wallHp
    spawn(horde, unit.legendary, 0, side * 145)
    const damaged = until(horde, 80, frame => frame.wallHp.some((life, i) => life < before[i]))
    const sections = fort.walls.filter((_, i) => damaged.wallHp[i] < before[i])
    assert.equal(sections.length, 1)
    assert.ok(sections[0].y * side > 0 && Math.abs(sections[0].x) === span)
    assert.equal(damaged.damage.at(-1).amount, Math.min(fort.maxHp, bell.powers[0].wallDamage))
    assert.equal(damaged.hp[0], keep.maxHp)
    const entered = until(horde, 110, frame => frame.hp[0] < keep.maxHp)
    assert.equal(entered.hp[0], keep.maxHp - bell.powers[0].damage)
    assert.deepEqual(entered.wallHp, damaged.wallHp)
  }
})

test('spawn clearance reserves the sum of mixed body radii in either order', () => {
  for (const size of [unit.infantry, unit.fast]) {
    for (const [first, second] of [[unit.worker, size], [size, unit.worker]]) {
      const horde = createHorde({ ...flat, buildings: [{ x: 200, y: 0, maxHp: 80 }] }, 1)
      const contact = unitFor('humans', first).body.radius + unitFor('humans', second).body.radius
      spawn(horde, first, 0)
      spawn(horde, second, contact - 0.25)
      assert.equal(horde.snapshot().count, 1)
      spawn(horde, second, contact + 0.25)
      assert.equal(horde.snapshot().count, 2)
    }
  }
})

test('erasing a targeted troop leaves a different troop in the slot unharmed by the released bolt', () => {
  const arbalist = settlementUnit('humans', unit.archerElite)
  const horde = createHorde({ ...flat, guards: [{ x: 0, y: 0, creature: arbalist }] }, 1)
  spawn(horde, unit.archerElite, 110)
  spawn(horde, unit.medic, 240, 150)
  const launched = until(horde, 30, frame => frame.arrows.some(shot => shot.faction === faction.enemy))
  horde.erase({ x: launched.data[0], y: launched.data[1] })
  const after = advance(horde, arbalist.powers[0].flightTicks)
  assert.equal(after.data[5], unit.medic)
  assert.ok(after.damage.every(hit => hit.kind !== 'incoming'))
})

test('a later quick shot can land before a slower shot from a different catalog power', () => {
  const longbow = settlementUnit('humans', unit.archerVeteran)
  const horde = createHorde({
    ...flat, playerRace: 'demons', guards: [{ x: 0, y: 0, creature: longbow }],
  }, 1)
  const [slow] = longbow.powers
  const [quick] = unitFor('demons', unit.archerElite).powers
  spawn(horde, unit.medic, 100)
  advance(horde, slow.impactTick - slow.flightTicks + 1 - (quick.impactTick - quick.flightTicks))
  spawn(horde, unit.archerElite, 100, 15)
  const { tick, arrows } = until(horde, 12, f => f.arrows.length === 2)
  assert.deepEqual(arrows.map(shot => shot.faction), [faction.player, faction.enemy])
  assert.ok(arrows[0].impact < arrows[1].impact)
  const first = advance(horde, arrows[0].impact - tick)
  assert.equal(first.guards[0].hp, longbow.body.maxHp - quick.damage)
  assert.ok(first.damage.every(hit => hit.kind !== 'incoming'))
  const last = advance(horde, arrows[1].impact - first.tick)
  assert.equal(last.damage.find(hit => hit.kind === 'incoming').amount, slow.damage)
})
