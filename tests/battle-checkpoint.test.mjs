import assert from 'node:assert/strict'
import test from 'node:test'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { campaignCodec, catalogVersion, InvalidCampaignSave, UnsupportedCampaignSave } from '../src/campaign-codec.ts'
import { assertCampaignReset, CampaignConflict, freshCampaign } from '../src/campaign-save.ts'
import { buildingCatalogs, reserveTrainingTicks } from '../src/content/buildings.ts'
import { ground } from '../src/content/ground.ts'
import { races } from '../src/content/races.ts'
import { unitCatalogs } from '../src/content/units.ts'
import { fortGeometry, initialFortOverlap, moatGeometry } from '../src/fort.ts'
import { battlefield, createKingdom } from '../src/generation/campaign.ts'
import { generateLevel } from '../src/generation/level.ts'
import { normalizeLegacyCampaign } from '../src/legacy-campaign-save.ts'
import { restoreBattleArena, UnavailableBattleArena } from '../src/restore-battle-checkpoint.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { cellAt } from '../src/terrain.ts'
import { recruitDoor } from '../src/world.ts'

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
    assert.deepEqual(restarted, original)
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
    assert.deepEqual(restoreBattleArena(battleArena), original)
    assert.equal(campaignCodec.encode(campaign).catalogVersion, catalogVersion)
    assert.equal(campaignCodec.encode(campaign).race, races[race].contentId)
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
    [original.guards.find(({ patrol, tuning }) => patrol && tuning).creature, 'Crown champion'],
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
        const strike = creature.powers.find(power => power.shape === 'forwardCircle')
        assert.deepEqual([creature.body.maxHp, strike.damage, strike.areaRadius], [tuning.maxHp, tuning.damage, tuning.areaRadius])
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
  for (const [difficulty, radius] of [[7, 28], [8, 29]]) {
    const original = generateLevel(seed, difficulty, grassland)
    const post = original.guards.findIndex(({ creature }) => creature.name === 'Knight')
    const { creature } = original.guards[post]
    const spec = bySlot.get(creature.id)
    const strike = spec.powers.find(power => power.shape === 'forwardCircle')
    assert.equal(strike.areaRadius, 29)
    assert.equal(creature.powers.find(power => power.shape === 'forwardCircle').areaRadius, radius)
    const { battleArena } = reopened(record(race), original)
    bySlot.set(creature.id, { ...spec, powers: spec.powers.map(power => power !== strike ? power
      : { ...power, areaRadius: 41, trigger: strike.trigger + 1 }) })
    try {
      const restored = restoreBattleArena(battleArena)
      const newStrike = restored.guards[post].creature.powers.find(power => power.shape === 'forwardCircle')
      assert.equal(newStrike.areaRadius, radius)
      assert.equal(newStrike.trigger, strike.trigger + 1)
    } finally {
      bySlot.set(creature.id, spec)
    }
  }
})
