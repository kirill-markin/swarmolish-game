import assert from 'node:assert/strict'
import test from 'node:test'
import { readinessWarning, restoredSiegeRecruit } from '../src/battle-readiness.ts'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { campaignCodec, catalogVersion, InvalidCampaignSave, UnsupportedCampaignSave } from '../src/campaign-codec.ts'
import { assertCampaignReset, CampaignConflict, freshCampaign } from '../src/campaign-save.ts'
import { buildingCatalogs, recruitAt, reserveTrainingTicks } from '../src/content/buildings.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { ground } from '../src/content/ground.ts'
import { materialId } from '../src/content/materials.ts'
import { races } from '../src/content/races.ts'
import { unit, unitCatalogs } from '../src/content/units.ts'
import { fortGeometry, initialFortOverlap, moatGeometry } from '../src/fort.ts'
import { createKingdom } from '../src/generation/campaign.ts'
import { battlefield, generateLevel } from '../src/generation/level.ts'
import { openingLevel } from '../src/generation/opening-level.ts'
import { normalizeLegacyCampaign } from '../src/legacy-campaign-save.ts'
import { armyFor, openingMilestones, plans, siegeRecruit } from '../src/progression.ts'
import { restoreBattleArena, UnavailableBattleArena } from '../src/restore-battle-checkpoint.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { cellAt } from '../src/terrain.ts'
import { recruitDoor, siteFootprint, siteSpec } from '../src/world.ts'

const capital = { col: 0, row: 0 }
const destination = { col: 4, row: 0 }
const seed = 42

function record(race) {
  return {
    ...freshCampaign(seed, true), race, runId: 'published-run', revision: 12, points: 2,
    owned: [capital], lastVictory: capital, battle: destination, playerColor: '#1234A9',
  }
}

function fortified(race) {
  return generateLevel(seed, 40, { race, biome: races[race].homeland })
}

function reopened(campaign, level) {
  const battleArena = recordBattleArena(campaign, level)
  return campaignCodec.decode(structuredClone(campaignCodec.encode({ ...campaign, battleArena }))).campaign
}

function withFootprints(level) {
  const withFootprint = (site, index) => {
    const { radius, height } = siteFootprint(site, siteSpec(level, index))
    return { ...site, footprint: { radius, height } }
  }
  return { ...level, buildings: level.buildings.map(withFootprint),
    towers: level.towers.map((site, i) => withFootprint(site, i + level.buildings.length)) }
}

test('both fortified battlefields keep their exact layout and occupants across generator changes and restart at tick zero', () => {
  for (const race of ['humans', 'demons']) {
    const original = fortified(race)
    const battle = createHorde(original, 1)
    battle.advance()
    assert.equal(battle.snapshot().tick, 1)
    const saved = reopened(record(race), { ...original, playerRace: race, actorState: battle.snapshot() })

    const changedGenerator = generateLevel(seed, 40, { race, biome: races[race].homeland, bearings: [{ x: 1, y: 1 }] })
    assert.notDeepEqual(changedGenerator.terrain.trail, original.terrain.trail)
    const restarted = restoreBattleArena(saved.battleArena)
    assert.deepEqual(restarted, withFootprints(original))
    assert.equal(saved.playerColor, '#1234A9')
    assert.ok(original.fort.moat)
    assert.ok(original.guards.some(({ reserveFor }) => reserveFor !== undefined))
    assert.ok(original.guards.some(({ patrol }) => patrol))
    assert.ok(original.terrain.paths.some(({ x, y }) => !Number.isInteger(x) || !Number.isInteger(y)))
    assert.deepEqual(createHorde(restarted, 1).snapshot(), createHorde(original, 1).snapshot())
    assert.equal(createHorde(restarted, 1).snapshot().tick, 0)
  }
})

test('published v1–v3 and earlier v4 records attach an arena using their saved campaign layout', () => {
  for (const [version, layout, race] of [[1, 1, 'humans'], [2, 1, 'demons'], [3, 1, 'demons'], [3, 2, 'humans'], [4, 2, 'demons']]) {
    const world = createKingdom(seed, layout)
    const { col, row } = world.trail[2]
    const current = { ...record(race), layout, battle: { col, row } }
    const old = version === 4 ? campaignCodec.encode(current)
      : normalizeLegacyCampaign({
        ...current, version, rewards: version === 1 ? [{ kind: 'unit', troop: 1 }] : [],
      })
    const { campaign } = campaignCodec.decode(old)
    assert.equal(campaign.battleArena, undefined)
    assert.equal(campaign.layout, layout)
    const original = battlefield(world, world.at(campaign.battle.col, campaign.battle.row))
    const { battleArena, ...progress } = reopened(campaign, original)
    assert.deepEqual(progress, campaign)
    assert.deepEqual(restoreBattleArena(battleArena), withFootprints(original))
    assert.equal(campaignCodec.encode(campaign).catalogVersion, catalogVersion)
    assert.equal(campaignCodec.encode(campaign).race, races[race].contentId)
  }
})

test('six-field arena structures still resolve their dimensions from the catalog', () => {
  const original = fortified('humans')
  const arena = recordBattleArena(record('humans'), original)
  for (const site of [...arena.level[7], ...arena.level[8]]) site.length = 6
  assert.deepEqual(restoreBattleArena(arena), original)
})

test('saved structure sizes control spawn clearance, recruit exits and garrison bolt height after a catalog edit', () => {
  const race = 'humans'
  const { byId, legacy } = buildingCatalogs[race]
  const hut = legacy.strongholds.hut
  const barracks = legacy.outposts.barracks
  const opening = openingLevel(seed, { race, biome: races[race].homeland })
  const { battleArena: first } = reopened({ ...record(race), battle: capital }, opening)
  const { contentId: buildingId, maxHp, recruit } = barracks
  const tower = { x: 340, y: 0, buildingId, maxHp }
  const creature = settlementUnit(race, recruitAt(barracks, 8, race))
  const layout = { ...opening, number: 8, towers: [tower], reserveTicks: [recruit.ticks],
    guards: [{ x: 260, y: 80, creature, reserveFor: 0 }],
    terrain: { ...opening.terrain, cells: opening.terrain.cells.map(() => ground.grass) } }
  const { battleArena } = reopened(record(race), layout)
  const door = recruitDoor(race, tower, creature.body.radius)

  function summon(level, point) {
    const horde = createHorde(level, 1)
    horde.spawn(point)
    return horde
  }
  const openingDraw = { x: 35, y: 0 }
  const towerDraw = { x: 300, y: 0 }
  assert.equal(hut.radius, 28)
  assert.equal(summon(opening, openingDraw).snapshot().count, 1)
  assert.equal(summon(layout, towerDraw).snapshot().count, 1)

  byId.set(hut.contentId, { ...hut, radius: 35, height: hut.height + 10 })
  const laterBarracks = { ...barracks, radius: 50, height: barracks.height + 10 }
  byId.set(buildingId, laterBarracks)
  try {
    assert.equal(summon(opening, openingDraw).snapshot().count, 0)
    const capitalHorde = summon(restoreBattleArena(first), openingDraw)
    assert.equal(capitalHorde.snapshot().count, 1)
    capitalHorde.advance()
    assert.deepEqual(capitalHorde.snapshot().bolts.map(bolt => bolt.height), [hut.height])

    assert.equal(summon(layout, towerDraw).snapshot().count, 0)
    const restored = restoreBattleArena(battleArena)
    assert.deepEqual(recruitDoor(race, restored.towers[0], creature.body.radius), door)
    assert.deepEqual(recordBattleArena(record(race), restored), battleArena)
    const shooting = summon(restored, towerDraw)
    assert.equal(shooting.snapshot().count, 1)
    for (let tick = 0; tick < 12; tick++) shooting.advance()
    assert.deepEqual(shooting.snapshot().bolts.map(bolt => bolt.height), [barracks.height])

    const recruiting = createHorde(restored, 1)
    for (let tick = 0; tick < recruit.ticks; tick++) recruiting.advance()
    const { x, y, spawnedAt } = recruiting.snapshot().guards[0]
    assert.deepEqual({ x, y, spawnedAt }, { ...door, spawnedAt: recruit.ticks })
  } finally {
    byId.set(hut.contentId, hut)
    byId.set(buildingId, barracks)
  }
})

test('arena metadata must match the committed battle, and reset detects even a changed fractional path', () => {
  const campaign = record('humans')
  const battleArena = recordBattleArena(campaign, fortified('humans'))
  const saved = campaignCodec.encode({ ...campaign, battleArena })
  for (const change of [{ battle: null }, { battle: capital }, { seed: seed + 1 }, { layout: 1 }, { race: null }]) {
    assert.throws(() => campaignCodec.decode({ ...saved, ...change }), InvalidCampaignSave)
  }
  const future = { ...saved, battleArena: { ...battleArena, version: battleArena.version + 1 } }
  assert.throws(() => campaignCodec.decode(future), UnsupportedCampaignSave)
  assert.throws(() => assertCampaignReset(future, structuredClone(future)), UnsupportedCampaignSave)

  const malformed = structuredClone(saved)
  malformed.battleArena.level[11][0][1] = -1
  assert.throws(() => restoreBattleArena(campaignCodec.decode(malformed).campaign.battleArena), InvalidCampaignSave)
  assert.doesNotThrow(() => assertCampaignReset(malformed, structuredClone(malformed)))
  const changed = structuredClone(malformed)
  changed.battleArena.level[11][1][0] += 0.125
  assert.throws(() => assertCampaignReset(malformed, changed), CampaignConflict)

  const map = campaignCodec.encode({ ...campaign, battle: null })
  const reset = campaignCodec.encode({ ...freshCampaign(seed + 1, false), runId: 'reset', revision: 0 })
  assert.ok(!Object.hasOwn(map, 'battleArena'))
  assert.ok(!Object.hasOwn(reset, 'battleArena'))
})

test('malformed terrain, bounds, catalog references and links cannot reach the simulation', () => {
  const original = fortified('humans')
  const arena = recordBattleArena(record('humans'), original)
  const reserves = original.guards.map((home, i) => home.reserveFor !== undefined ? i : -1).filter(i => i >= 0)
  const guard = original.guards.findIndex(({ reserveFor }) => reserveFor === undefined)
  const cases = [
    [a => { a.level[3] = 1 }, /defending faction/],
    [a => { a.level[4] = 1 }, /biome ID/],
    [a => { a.level[5] = 120000 }, /width/],
    [a => { a.level[7][0][0] = NaN }, /structure coordinates/],
    [a => { a.level[7][0][2] = fortified('demons').buildings[0].buildingId }, /structure ID/],
    [a => { a.level[7][0][2] = original.towers[0].buildingId }, /stronghold role/],
    [a => { a.level[7][0][3] = 1 }, /material ID/],
    [a => { a.level[7][0][5] = [1, 0, 100] }, /garrison/],
    [a => { a.level[7][0][5] = [1, 100, 1e15] }, /garrison/],
    [a => { a.level[7][0].pop() }, /structure/],
    [a => { a.level[7][0][6] = 0 }, /structure radius/],
    [a => { a.level[7][0][6] = 769 }, /structure coordinates/],
    [a => { a.level[8][0][7] = Infinity }, /structure height/],
    [a => { a.level[9][0] = original.buildings.length }, /fort host/],
    [a => { a.level[9][3]-- }, /gate position/],
    [a => { a.level[9][5] = original.fort.buildingIds.gate }, /fortification IDs/],
    [a => { a.level[9][10][0][2] = 'false' }, /wall orientation/],
    [a => { a.level[9][10][0][a.level[9][10][0][2] ? 0 : 1]++ }, /wall sections/],
    [a => { a.level[9][11] = 100000 }, /geometry profile/],
    [a => { a.level[10][guard][2] = unitCatalogs.demons.order[0].contentId }, /defender ID/],
    [a => { a.level[10][reserves[0]][3] = original.towers.length }, /recruit link/],
    [a => { a.level[10][reserves[1]][3] = a.level[10][reserves[0]][3] }, /recruit link/],
    [a => { a.level[10][guard][5] = [400, -1, 25] }, /strike damage/],
    [a => { a.level[10][reserves[0]][6] = 0 }, /training time/],
    [a => { a.level[10][guard].splice(0, 2, ...a.level[9][10][0].slice(0, 2)) }, /defender footprint/],
    [a => { a.level[10][guard][4] = [...a.level[9][10][0].slice(0, 2), 0, 0] }, /patrol footprint/],
    [a => {
      const [x, y] = a.level[9][10][0]
      const producer = original.guards[reserves[0]]
      const tower = original.towers[producer.reserveFor]
      const door = recruitDoor('humans', tower, producer.creature.body.radius)
      a.level[8][producer.reserveFor].splice(0, 2, x, y - (door.y - tower.y))
    }, /recruit exit footprint/],
    [a => { a.level[11][0][0] = 1 }, /ground ID/],
    [a => { a.level[11][0].pop() }, /terrain runs/],
    [a => { a.level[11][0][1] = 1000000 }, /run length/],
    [a => { a.level[11][0][1]++ }, /run length/],
    [a => { a.level[11][1][0] = Infinity }, /road coordinates/],
    [a => { a.level[11][2] = [5000, 0] }, /path coordinates/],
  ]
  for (const [corrupt, message] of cases) {
    const damaged = structuredClone(arena)
    corrupt(damaged)
    assert.throws(() => restoreBattleArena(damaged), message)
  }
})

test('an unfinished battle rejects a saved post or patrol endpoint on impassable terrain', () => {
  const original = fortified('humans')
  const patroller = original.guards.find(({ patrol }) => patrol)
  for (const [location, reason] of [[patroller, /defender footprint/], [patroller.patrol[1], /patrol footprint/]]) {
    const { x, y } = location
    const cells = [...original.terrain.cells]
    cells[cellAt(original, x, y)] = ground.water
    const damaged = { ...original, terrain: { ...original.terrain, cells } }
    assert.throws(() => restoreBattleArena(recordBattleArena(record('humans'), damaged)), reason)
  }
})

test('recorded garrisons and recruits survive changes to placement and recruitment', () => {
  const original = fortified('humans')
  const producer = original.guards.find(({ reserveFor }) => reserveFor !== undefined)
  const tower = original.towers[producer.reserveFor]
  const { byId: catalog, outposts } = buildingCatalogs.humans
  const spec = catalog.get(tower.buildingId)
  const replacement = unitCatalogs.humans.bySlot.get(unitCatalogs.humans.opening.starter)
  const { garrison, ...usesDefault } = original.buildings[0]
  assert.ok(garrison)
  const level = { ...original, buildings: [usesDefault, ...original.buildings.slice(1)],
    towers: original.towers.map((site, i) => i === producer.reserveFor ? { ...site, garrison: undefined } : site) }
  const saved = reopened(record('humans'), level)
  const [job, choices] = Object.entries(outposts).find(([, choices]) => choices.some(choice => choice.contentId === tower.buildingId))
  outposts[job] = choices.filter(choice => choice.contentId !== tower.buildingId)
  catalog.set(tower.buildingId, { ...spec, garrison, recruit: { ...spec.recruit, ranks: [{ from: 1, unitId: replacement.contentId }] } })
  try {
    assert.ok(!fortified('humans').towers.some(site => site.buildingId === tower.buildingId))
    const restored = restoreBattleArena(saved.battleArena)
    assert.deepEqual(restored.buildings[0].garrison, garrison)
    assert.equal(restored.towers[producer.reserveFor].garrison, undefined)
    assert.equal(restored.guards.find(home => home.reserveFor === producer.reserveFor).creature.id, producer.creature.id)
    assert.equal(createHorde(restored, 1).snapshot().tick, 0)
  } finally {
    outposts[job] = choices
    catalog.set(tower.buildingId, spec)
  }
})

test('a saved reserve uses its original timing when recruitment is removed, and new producers get no saved reserve', () => {
  const race = 'humans'
  const original = fortified(race)
  const saved = reopened(record(race), original)
  const catalog = buildingCatalogs[race].byId
  const post = original.guards.findIndex(({ reserveFor }) => reserveFor !== undefined)
  const { reserveFor } = original.guards[post]
  const producer = catalog.get(original.towers[reserveFor].buildingId)
  const idle = catalog.get(original.towers.find((tower, i) => original.reserveTicks[i] === 0
    && !catalog.get(tower.buildingId).recruit).buildingId)
  const { recruit, ...retiredProducer } = producer
  const ticks = recruit.ticks
  assert.equal(createHorde(original, 1).snapshot().training[post], ticks)
  catalog.set(producer.contentId, retiredProducer)
  catalog.set(idle.contentId, { ...idle, recruit: { ...recruit, standingReserve: true } })
  try {
    const restored = restoreBattleArena(saved.battleArena)
    assert.deepEqual(restored.guards, original.guards)
    assert.deepEqual(restored.reserveTicks, original.reserveTicks)
    const battle = createHorde(restored, 1)
    assert.equal(reserveTrainingTicks(retiredProducer, restored.reserveTicks[reserveFor]), ticks)
    assert.equal(battle.snapshot().training[post], ticks)
    for (let tick = 1; tick < ticks; tick++) battle.advance()
    assert.equal(battle.snapshot().guards[post].hp, 0)
    battle.advance()
    assert.equal(battle.snapshot().guards[post].spawnedAt, ticks)

    const currentProducer = { ...producer, recruit: { ...recruit, ticks: ticks + 10 } }
    catalog.set(producer.contentId, currentProducer)
    assert.equal(reserveTrainingTicks(currentProducer, restored.reserveTicks[reserveFor]), ticks + 10)
    assert.equal(createHorde(restored, 1).snapshot().training[post], ticks + 10)
  } finally {
    catalog.set(producer.contentId, producer)
    catalog.set(idle.contentId, idle)
  }
})

test('recorded defenders resolve through a faction-local retirement without rewriting their arena', () => {
  const race = 'humans'
  const original = fortified(race)
  const saved = reopened(record(race), original)
  const arena = structuredClone(saved.battleArena)
  const content = unitCatalogs[race].content
  const replacements = [
    [original.guards.find(({ patrol, tuning }) => patrol && tuning).creature, 'Archangel'],
    [original.guards.find(({ reserveFor }) => reserveFor !== undefined).creature, 'Bridge Warden'],
  ]
  const changed = []
  try {
    for (const [creature, replacementName] of replacements) {
      const originalEntry = content.get(creature.contentId)
      changed.push(originalEntry)
      const id = creature.contentId
      content.set(id, { status: 'retired', id })
      assert.throws(() => restoreBattleArena(arena), UnavailableBattleArena)
      const replacement = unitCatalogs[race].order.find(({ name }) => name === replacementName)
      assert.ok(replacement)
      content.set(id, { status: 'retired', id, arenaReplacement: replacement.contentId })
    }
    const restored = restoreBattleArena(arena)
    assert.deepEqual(restored.guards.map(({ creature, ...home }) => home), original.guards.map(({ creature, ...home }) => home))
    assert.deepEqual(restored.reserveTicks, original.reserveTicks)
    for (const [before, name] of replacements) {
      const index = original.guards.findIndex(({ creature }) => creature.contentId === before.contentId)
      const { creature, tuning } = restored.guards[index]
      assert.equal(creature.name, name)
      if (tuning) {
        const strike = creature.powers.find(power => power.shape !== 'heal')
        assert.deepEqual([creature.body.maxHp, strike.damage], [tuning.maxHp, tuning.damage])
        assert.equal(strike.shape, 'single')
      }
    }
    assert.equal(createHorde(restored, 1).snapshot().tick, 0)
    assert.deepEqual(arena, saved.battleArena)

    const [old] = changed
    content.set(old.unit.contentId, { status: 'retired', id: old.unit.contentId, arenaReplacement: unitCatalogs.demons.order[0].contentId })
    assert.throws(() => restoreBattleArena(arena), UnavailableBattleArena)
    const corrupt = structuredClone(arena)
    corrupt.level[10].at(-1)[2] = unitCatalogs.demons.order[0].contentId
    assert.throws(() => restoreBattleArena(corrupt), InvalidCampaignSave)
  } finally {
    for (const entry of changed) content.set(entry.unit.contentId, entry)
  }
})

test('a fort checkpoint preserves wall clearance, banks and bridge around the original post', () => {
  const race = 'humans'
  const original = generateLevel(seed, 7, { race, biome: races[race].homeland })
  const { battleArena } = reopened(record(race), original)
  const level = restoreBattleArena(battleArena)
  const fort = level.fort
  const moat = moatGeometry(fort, level.buildings[fort.keep])
  const { x, y, creature } = level.guards[0]
  assert.deepEqual({ x, y }, { x: -245, y: 111 })
  assert.equal(initialFortOverlap(fort, moat, { x, y }, creature.body.radius), false)
  assert.equal(initialFortOverlap(fort, moat, fort.walls[0], creature.body.radius), true)
  assert.deepEqual(moat.bridge, { left: -235, right: -199, top: 67, bottom: 91 })
  assert.deepEqual(moat.water[0], { left: -301, right: -61, top: -149, bottom: -125 })
  const widerBanks = { ...moat, water: moat.water.map(bank => ({ ...bank, bottom: bank.bottom + 24 })) }
  assert.equal(initialFortOverlap(fort, widerBanks, { x, y }, creature.body.radius), true)
  assert.deepEqual([fortGeometry(fort).span, fortGeometry(fort).thickness], [36, 10])
})

test('the generated Knight keeps its radius when it matches the catalog at recording', () => {
  const race = 'humans'
  const grassland = { race, biome: races[race].homeland }
  const { bySlot } = unitCatalogs[race]
  for (const difficulty of [7, 8]) {
    const original = generateLevel(seed, difficulty, grassland)
    const post = original.guards.findIndex(({ creature }) => creature.name === 'Knight')
    const { creature } = original.guards[post]
    const spec = bySlot.get(creature.id)
    const strike = spec.powers.find(power => power.shape === 'forwardCircle')
    assert.equal(strike.areaRadius, 26)
    assert.equal(creature.powers.find(power => power.shape === 'forwardCircle').areaRadius, strike.areaRadius)
    const { battleArena } = reopened(record(race), original)
    bySlot.set(creature.id, { ...spec, powers: spec.powers.map(power => power !== strike ? power
      : { ...power, areaRadius: 41, trigger: strike.trigger + 1 }) })
    try {
      const restored = restoreBattleArena(battleArena)
      const newStrike = restored.guards[post].creature.powers.find(power => power.shape === 'forwardCircle')
      assert.equal(newStrike.areaRadius, strike.areaRadius)
      assert.equal(newStrike.trigger, strike.trigger + 1)
    } finally {
      bySlot.set(creature.id, spec)
    }
  }
})

test('single-strike defenders keep tuned health and damage in both current and older v4 arenas', () => {
  for (const [race, id] of [['humans', 54907], ['demons', 62685]]) {
    const original = fortified(race)
    const post = original.guards.findIndex(({ creature }) => creature.contentId === id)
    const { creature, tuning } = original.guards[post]
    const recorded = reopened(record(race), original).battleArena
    assert.equal(recorded.version, 2)
    assert.deepEqual(tuning, { maxHp: creature.body.maxHp, damage: creature.powers[0].damage, areaRadius: null })
    assert.deepEqual(recorded.level[10][post][5], [tuning.maxHp, tuning.damage, null])
    assert.deepEqual(restoreBattleArena(recorded).guards[post], original.guards[post])

    const older = { ...structuredClone(recorded), version: 1 }
    assert.throws(() => restoreBattleArena(older), /invalid strike radius/)
    for (const guard of older.level[10]) {
      if (guard[5]?.[2] === null) guard[5][2] = 30
    }
    older.level[10][post][5] = [tuning.maxHp + 4, tuning.damage + 4, 30]
    const guard = restoreBattleArena(older).guards[post]
    assert.equal(guard.creature.powers[0].shape, 'single')
    assert.deepEqual([guard.creature.body.maxHp, guard.creature.powers[0].damage], [tuning.maxHp + 4, tuning.damage + 4])
    assert.equal(guard.creature.body.radius, creature.body.radius)
    assert.deepEqual(guard.tuning, { maxHp: tuning.maxHp + 4, damage: tuning.damage + 4, areaRadius: 30 })
    assert.equal(recordBattleArena(record(race), restoreBattleArena(older)).version, 1)
  }
})

test('an early recorded masonry objective lends the faction siege crew without awarding the purchase', () => {
  const world = createKingdom(seed, 1)
  for (const plan of Object.values(plans)) {
    const { frontline, ranged } = plan.catalog.opening
    const rewards = [frontline, ranged].map(troop => ({ kind: 'unit', troop }))
    for (const difficulty of [4, 5]) {
      const owned = world.trail.slice(0, difficulty - 1).map(({ col, row }) => ({ col, row }))
      const destination = world.trail[difficulty - 1]
      const { col, row } = destination
      const fresh = battlefield(world, destination)
      const legacy = { ...fresh, guards: fresh.guards.map(home => home.tuning?.areaRadius === null
        ? { ...home, tuning: { ...home.tuning, areaRadius: 30 } } : home) }
      const field = difficulty === 4
        ? { ...legacy, towers: legacy.towers.map(site => ({ ...site, material: materialId.brick })) }
        : { ...legacy, buildings: legacy.buildings.map(site => ({ ...site, material: materialId.stone })) }
      const campaign = reopened({ ...record(plan.race), layout: 1, points: 0, owned, lastVictory: owned.at(-1),
        battle: { col, row }, openingMilestone: openingMilestones.expeditionAvailable, rewards }, field)
      assert.equal(campaign.battleArena.version, 1)
      const restored = restoreBattleArena(campaign.battleArena)
      const ownedArmy = armyFor(plan, campaign.rewards)
      assert.match(readinessWarning(restored, ownedArmy), /can’t damage/)
      assert.equal(restoredSiegeRecruit(fresh, campaign), undefined)
      const loan = restoredSiegeRecruit(restored, campaign)
      assert.deepEqual(loan, { kind: 'unit', troop: unit.engineer })
      const army = armyFor(plan, [...campaign.rewards, loan])
      assert.equal(readinessWarning(restored, army), '')
      const battle = createHorde({ ...restored, ...army }, 1)
      battle.select(loan.troop)
      assert.equal(battle.snapshot().tick, 0)
      assert.deepEqual(recordBattleArena(campaign, restored), campaign.battleArena)
      assert.deepEqual(campaign.rewards, rewards)
      assert.equal(siegeRecruit(plan.catalog, owned.length, campaign.rewards), undefined)
    }
  }
})
