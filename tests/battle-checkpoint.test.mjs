import assert from 'node:assert/strict'
import test from 'node:test'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { arenaVersion, campaignCodec, campaignVersion, catalogVersion, InvalidCampaignSave, UnsupportedCampaignSave } from '../src/campaign-codec.ts'
import { assertCampaignReset } from '../src/campaign-writer.ts'
import { CampaignConflict, freshCampaign, openCampaign } from '../src/campaign-save.ts'
import { cityClearance, citySectionAt, citySections, crossesCityWall, insideCity } from '../src/city-wall.ts'
import { ground } from '../src/content/ground.ts'
import { materialId } from '../src/content/materials.ts'
import { races } from '../src/content/races.ts'
import { armySlot, unit } from '../src/content/units.ts'
import { crossesWall, enclose, fortGeometry, initialFortOverlap, moatGeometry, originalFortProfile, protectedGround } from '../src/fort.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { generateLevel } from '../src/generation/level.ts'
import { firstBattle, worldVersion } from '../src/generation/opening-level.ts'
import { productionPlots } from '../src/generation/settlement-ground.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { applyTown, approachGround, worldDistrict } from '../src/generation/world-settlements.ts'
import { createKingdomStats } from '../src/kingdom-stats.ts'
import { onboardingControls, restoreOnboardings, skippedOnboardings } from '../src/onboarding.ts'
import { armyFor, impReward, openingMilestones, spellIds } from '../src/progression.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'
import { applySave, exportSave } from '../src/save-file.ts'
import { decodeSave } from '../src/save-file-codec.ts'
import { checkSave } from '../src/save-file-check.ts'
import { createBattleHorde, extendField } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { tile } from '../src/terrain.ts'
import { maxPatrolPoints, siteFootprint, siteSpec, towerSpec } from '../src/world.ts'

const seed = 42
const world = planWorld(seed, 4)
const capital = { col: 0, row: 0 }
const settlement = world.sites[1]
const destination = { col: settlement.col, row: settlement.row }

function record() {
  return {
    ...freshCampaign(seed, true), runId: 'published-run', revision: 12, points: 2,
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

function startBattle(level, army) {
  const input = resolveBattleInput({ ...level, ...army }, army.roster)
  return createBattleHorde(input, 1, defenses)
}

test('both diagonal bridges admit troops at the gate and stop them on the adjacent bank', () => {
  const center = { x: 67, y: -21 }
  for (const offset of [-36, 36]) {
    const fort = { ...enclose(center, 0, offset, 100), moat: 'full' }
    const moat = moatGeometry(fort, center)
    assert.deepEqual(fort.gate, { x: center.x + offset, y: center.y + 84 })
    assert.equal(initialFortOverlap(fort, moat, { x: fort.gate.x, y: center.y + 108 }, 5), false)
    assert.equal(initialFortOverlap(fort, moat, { x: center.x + 2 * offset, y: center.y + 72 }, 5), true)
    assert.equal(fort.walls.length, 19)
    for (const wall of fort.walls) {
      const end = { x: 2 * wall.x - center.x, y: 2 * wall.y - center.y }
      assert.ok(crossesWall(wall, center, end, 1, fortGeometry(fort)))
    }
  }
})

test('saved rectangular and oblique moats retain their walls and bridges', () => {
  const level = fortified('humans')
  const { keep, maxHp } = level.fort
  for (const profile of [originalFortProfile, 2]) {
    const fort = { ...level.fort, ...enclose(level.buildings[keep], keep, 36, maxHp, profile) }
    const saved = reopened(record(), { ...level, fort, guards: [], reserveTicks: level.towers.map(() => 0) })
    assert.deepEqual(restoreBattleArena(saved.battleArena).fort, fort)
  }
})

function cityLevel() {
  const level = fortified('humans')
  const width = 2160, height = 1920
  const cityWall = {
    center: { x: .25, y: -.75 }, columns: 41, rows: 43, gates: [62, 20, 104, 146],
    material: materialId.stone, maxHp: 1200, gateMaxHp: 400, posts: [0, 40, 84], garrison: level.fort.garrison,
  }
  const main = citySectionAt(cityWall, cityWall.gates[0])
  const streets = [
    { a: { x: main.x - 48, y: main.y - 36 }, b: { x: main.x + 48, y: main.y + 36 }, radius: 11, kind: 'main', surface: 'paving' },
    { a: { x: 90, y: 120 }, b: { x: 90, y: 200.25 }, radius: 7.5, kind: 'secondary', surface: 'gravel' },
    { a: { x: 90, y: 120 }, b: { x: 125, y: 103 }, radius: 3, kind: 'lane', surface: 'trail' },
  ]
  const plots = Array.from({ length: 80 }, (_, i) => ({
    x: 440 + (i % 10) * 40, y: 600 + Math.floor(i / 10) * 40, width: 30, height: 24,
  }))
  const houses = Array.from({ length: 80 }, (_, i) => ({
    ...level.buildings[1], x: -1020 + (i % 10) * 64, y: -920 + Math.floor(i / 10) * 40, footprint: { radius: 18, height: 26 },
  }))
  return { ...level, width, height, version: worldVersion, cityWall, buildings: [...level.buildings, ...houses],
    terrain: { ...level.terrain, cells: Array(width * height / tile ** 2).fill(ground.grass), streets, plots } }
}

test('city sections stay indexed across gates and protect a separate perimeter around a moated fort', () => {
  const level = cityLevel()
  const city = level.cityWall
  const sections = citySections(city)
  assert.equal(sections.length, 168)
  assert.deepEqual(city.gates.map(i => sections[i].side), ['se', 'ne', 'sw', 'nw'])
  assert.deepEqual(sections.filter(section => section.post).map(section => section.index), city.posts)
  const walls = sections.filter(section => !section.gate)
  for (const [i, section] of sections.entries()) {
    assert.equal(section.index, i)
    const gate = city.gates.indexOf(i)
    assert.equal(section.gate, gate < 0 ? undefined : gate ? 'secondary' : 'main')
    assert.equal(section.maxHp, gate < 0 ? city.maxHp : city.gateMaxHp)
    assert.equal(cityClearance(city, section.x, section.y), -4)
    const outside = { x: 2 * section.x - city.center.x, y: 2 * section.y - city.center.y }
    assert.ok(crossesCityWall(sections, city.center, outside, 0))
    assert.equal(crossesCityWall(walls, city.center, outside, 5), gate < 0)
  }
  const seam = { x: sections[0].x + 12, y: sections[0].y + 9 }
  assert.ok(crossesCityWall(walls, city.center, seam, 0))
  assert.ok(insideCity(city, 0, 0, 10))
  assert.ok(!protectedGround(level, 0, 0))
  const keep = level.buildings[level.fort.keep]
  assert.ok(insideCity(city, keep.x, keep.y, 10) && protectedGround(level, keep.x, keep.y))
  assert.ok(!insideCity(city, level.buildings.at(-1).x, level.buildings.at(-1).y, 0))
})

test('large districts restore exact streets, plots, gates, posts and defenders without live siege state', () => {
  const campaign = record()
  const level = cityLevel()
  for (const material of [materialId.wood, materialId.stone]) {
    const cityWall = { ...level.cityWall, material }
    const original = { ...level, cityWall }
    const saved = reopened(campaign, { ...original, cityWall: { ...cityWall, hp: [0], open: [true] }, population: 50, alarmTicks: 30 })
    assert.equal(saved.battleArena.version, 3)
    const restored = restoreBattleArena(saved.battleArena)
    assert.deepEqual(restored, withFootprints(original))
    assert.deepEqual(recordBattleArena(campaign, restored), saved.battleArena)
  }
  const center = { x: -44.381, y: 81.77 }
  const fort = { ...level.fort, ...enclose(center, 0, -36, level.fort.maxHp) }
  const fractional = { ...level, fort, buildings: [{ ...level.buildings[0], ...center }], towers: [], guards: [], reserveTicks: [] }
  assert.deepEqual(restoreBattleArena(reopened(campaign, fractional).battleArena), withFootprints(fractional))

  const { cityWall, ...unwalled } = level
  const { streets, ...terrain } = level.terrain
  const rural = { ...unwalled, terrain }
  assert.deepEqual(restoreBattleArena(reopened(campaign, rural).battleArena), withFootprints(rural))
  assert.deepEqual(restoreBattleArena(reopened(campaign, unwalled).battleArena), withFootprints(unwalled))
})

function installCampaignStore(t, progress, version) {
  let data = new Map()
  if (progress) data.set('current', campaignCodec.encode(progress))
  let transactions = 0
  const db = {
    deleteObjectStore(name) {
      assert.equal(name, 'campaign')
      data.clear()
    },
    createObjectStore(name) {
      assert.equal(name, 'campaign')
    },
    transaction() {
      transactions++
      const records = structuredClone(data)
      const requests = []
      const put = (value, key) => records.set(key, structuredClone(value))
      function request(result) {
        const read = { result }
        requests.push(read)
        return read
      }
      const store = {
        openCursor: key => request(records.has(key) ? { value: records.get(key), update: value => put(value, key) } : null),
        get: key => request(records.get(key)), put, add: put, delete: key => records.delete(key), clear: () => records.clear(),
      }
      let aborted = false
      const tx = { objectStore: () => store, abort: () => { aborted = true } }
      store.transaction = tx
      queueMicrotask(() => {
        for (const read of requests) if (!aborted) read.onsuccess?.()
        if (aborted) return tx.onabort()
        data = records
        tx.oncomplete()
      })
      return tx
    },
  }
  function install(name, value) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous)
      else delete globalThis[name]
    })
  }
  install('indexedDB', {
    open(name, nextVersion) {
      const request = { result: db }
      queueMicrotask(() => {
        if (version < nextVersion) {
          request.onupgradeneeded({ oldVersion: version })
          version = nextVersion
        }
        request.onsuccess()
      })
      return request
    },
  })
  const local = new Map()
  install('localStorage', { getItem: key => local.get(key) ?? null, setItem: (key, value) => local.set(key, value), removeItem: key => local.delete(key) })
  return { get transactions() { return transactions }, get revision() { return data.get('current').revision } }
}

test('a portable save keeps sleeping districts and counts, isolates identity and refuses a stale import', async t => {
  installCampaignStore(t)
  const network = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Offline') })
  const source = await openCampaign(seed)
  const stats = createKingdomStats(source.runId)
  const progress = { ...source.progress, lineDrawn: true, points: 2 }
  const arena = firstBattle(seed, progress.layout)
  const army = armyFor([impReward])
  const summons = { tick: 23, ready: {}, changes: new Map(), reserved: {}, deployed: {}, castAt: { fireball: -10 } }
  const input = resolveBattleInput({ ...arena, ...army }, army.roster)
  const battle = createBattleHorde({ ...input, roaming: true }, 1, defenses, summons, { x: 0, y: 0 })
  assert.ok(battle.spawn({ x: -115, y: 0 }))
  const saves = defenses.battleSaves(defenses, new Map([[0, battle]]), summons)
  const live = { simulation: saves.save(), country: new Float64Array([160, 100, army.roster[0], 160, 100, 1]), erased: 2 }
  await source.save(progress, arena, live)
  const next = saves.save()
  assert.equal(next.encounters.size, 0)
  await source.saveBattle({ ...live, simulation: next })
  localStorage.setItem('swarmolish.stats.' + source.runId, JSON.stringify({ 'summoned:Imp': 2, 'summoned:18792': 4, 'destroyed:Hut': 3 }))
  stats.summon(18792)
  assert.deepEqual([...stats.totals()], [['summoned:18792', 7], ['destroyed:1723', 3]])
  stats.flush()
  assert.deepEqual(JSON.parse(localStorage.getItem('swarmolish.stats.' + source.runId)), { 'summoned:18792': 7, 'destroyed:1723': 3 })
  stats.receive(new Map([['freehand:iceWall', 1]]))
  const file = await exportSave(source, stats)
  const json = await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text()
  assert.ok(!json.includes(source.runId))
  assert.deepEqual(JSON.parse(json).totals.data, [['summoned:Imp', 7], ['destroyed:Hut', 3], ['freehand:iceWall', 1]])
  const save = await decodeSave(file)
  checkSave(save)
  await assert.rejects(decodeSave(file.slice(0, -4)), InvalidCampaignSave)
  const compressed = data => new Response(new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
  const previous = JSON.parse(json)
  await assert.rejects(decodeSave(await compressed({ ...previous, version: previous.version + 1 })), UnsupportedCampaignSave)
  previous.version = 6
  previous.campaign.version = 9
  assert.deepEqual(await decodeSave(await compressed(previous)), save)
  previous.version = 5
  previous.campaign.version = 8
  assert.deepEqual(await decodeSave(await compressed(previous)), save)
  previous.version = 4
  assert.deepEqual((await decodeSave(await compressed(previous))).campaign, save.campaign)
  previous.version = 2
  previous.campaign.version = 6
  previous.campaign.openingMilestone = openingMilestones.started
  previous.campaign.rewards.push(spellIds.fireball, 'fireball.cooldown.1')
  const migrated = await decodeSave(await compressed(previous))
  checkSave(migrated)
  assert.equal(migrated.campaign.points, progress.points + 1)
  assert.deepEqual(migrated.live, { ...save.live, simulation: { ...save.live.simulation, castAt: { fireball: -40 } } })
  const broken = structuredClone(save)
  broken.live.simulation.encounters.get(0).units = new Float32Array(0)
  assert.throws(() => checkSave(broken), /battlefield/)
  const stale = await openCampaign(seed)
  await source.save({ ...progress, points: 5 }, arena)
  await assert.rejects(applySave(save, stale, stats), CampaignConflict)
  assert.equal((await openCampaign(seed)).progress.points, 5)
  assert.equal(stats.totals().get('summoned:18792'), 7)
  await applySave(save, source, stats)
  const restored = await openCampaign(seed)
  assert.equal(restored.imported, true)
  assert.notEqual(restored.runId, source.runId)
  assert.deepEqual(restored.progress, save.campaign)
  assert.deepEqual(restored.live, live)
  assert.equal(createKingdomStats(restored.runId).totals().get('summoned:18792'), 7)
  assert.equal(createKingdomStats(restored.runId).totals().get('freehand:iceWall'), 1)
  await assert.rejects(source.saveBattle(live), CampaignConflict)
  await restored.reset(seed + 1)
  assert.equal((await openCampaign(seed)).imported, false)
  assert.equal(network.mock.callCount(), 0)
})

test('a rebuilt capital restores its battle and conversion cooldown from a portable save', async t => {
  installCampaignStore(t)
  const source = await openCampaign(seed)
  const town = { id: 0, race: 'demons', level: 4, capital: true }
  const progress = { ...source.progress, owned: [capital], lastVictory: capital, battle: null,
    openingMilestone: openingMilestones.started, conquestRace: 'demons',
    rewards: [impReward, ...['raiseSettlement', 'capital', 'divineConquest'].map(id => ({ kind: 'ability', id }))],
    towns: [town], conversionReady: 1823, trackedQuest: 'village', questCounts: [50, 0] }
  const world = materializeWorld(planWorld(seed, progress.layout, { mode: progress.mode }))
  const site = world.capital
  applyTown(world, site, town)
  const level = worldDistrict(world, site)
  const army = armyFor(progress.rewards, progress.towns)
  const input = resolveBattleInput({ ...level, ...army }, army.roster)
  const field = extendField({ ...input, roaming: true }, approachGround(world, site, level))
  const summons = { tick: 23, ready: {}, changes: new Map(), reserved: {}, deployed: {}, castAt: {} }
  const battle = createBattleHorde(field, 1, defenses, summons, site)
  const simulation = { tick: 23, ready: {}, castAt: {}, army: 0, sites: [0], conditions: new Map(), encounters: new Map([[0, battle.save()]]) }
  await source.save(progress, undefined, { simulation, country: new Float64Array(), erased: 0 })
  const file = await exportSave(source, createKingdomStats(source.runId))
  const save = await decodeSave(file)
  checkSave(save)
  assert.deepEqual(save.campaign.towns, [town])
  assert.equal(save.campaign.conquestRace, progress.conquestRace)
  assert.equal(save.campaign.conversionReady, 1823)
  assert.equal(save.campaign.trackedQuest, progress.trackedQuest)
  assert.deepEqual(save.campaign.questCounts, progress.questCounts)
  assert.equal(save.campaign.battleArena, undefined)
  save.campaign.towns[0].level = 2
  assert.throws(() => checkSave(save), /battlefield/)
})

test('large armies keep wounds, positions and resting centers through autosave, export and reload', async t => {
  installCampaignStore(t)
  const source = await openCampaign(seed)
  const level = firstBattle(seed, source.progress.layout)
  const army = armyFor([impReward])
  const battle = startBattle(level, army)
  const country = new Float64Array(64 * 6)
  for (let k = 0; k < 64; k++) {
    const x = (k % 8) * 12 - 170.25, y = Math.floor(k / 8) * 12 - 40
    assert.ok(battle.spawn({ x, y }))
    country.set([-x, y, army.roster[0], -x, y, k === 4 ? 3 : 1], k * 6)
  }
  battle.settle()
  for (let i = 0; i < 20; i++) battle.advance()
  const original = battle.save()
  original.health[3]--
  assert.equal(original.idlePosts.positions.length, 128)
  const simulation = { tick: 20, ready: {}, castAt: {}, army: 64, sites: [0], conditions: new Map(),
    encounters: new Map([[0, original]]) }
  await source.save(source.progress, level, { simulation, country, erased: 0 })
  const reloaded = await openCampaign(seed)
  assert.deepEqual(reloaded.live.country, country)
  const saved = reloaded.live.simulation.encounters.get(0)
  assert.deepEqual({ ...saved, idlePosts: original.idlePosts }, original)
  assert.deepEqual(saved.idlePosts.positions, original.idlePosts.positions)
  assert.equal(saved.idlePosts.walks.size, 0)
  country[0] += 0.0000001
  country[6] = 8
  country[9] = 0.1
  await reloaded.saveBattle({ simulation: { ...simulation, encounters: new Map() }, country, erased: 0 })
  const exported = await decodeSave(await exportSave(reloaded, createKingdomStats(reloaded.runId)))
  assert.deepEqual(exported.live.country, country)
  const resumed = startBattle(level, army)
  resumed.restore(exported.live.simulation.encounters.get(0))
  assert.deepEqual(resumed.save().idlePosts, saved.idlePosts)
  assert.deepEqual(resumed.save().units, original.units)
})

test('the redesigned roster starts a new campaign exactly once per database', async t => {
  installCampaignStore(t, record(), 5)
  const first = await openCampaign(456)
  assert.deepEqual(first.progress, freshCampaign(456, false))
  const second = await openCampaign(789)
  assert.equal(second.runId, first.runId)
  assert.deepEqual(second.progress, first.progress)
})

test('a crater, spell cooldowns and erased districts commit together, including after a rejected write', async t => {
  const progress = record()
  installCampaignStore(t, progress)
  const run = await openCampaign(seed)
  const simulation = { tick: 40, ready: {}, castAt: { fireball: -20 }, army: 0, sites: [5], conditions: new Map(),
    encounters: new Map([[5, startBattle(fortified('humans'), armyFor([impReward])).save()]]) }
  const before = { simulation, country: new Float64Array(), erased: 0 }
  await run.saveBattle(before)
  const next = { ...progress, battle: null, points: 3, owned: [...progress.owned, destination], lastVictory: destination,
    scars: [{ spell: 'moonfall', x: -650, y: 340, radius: 2500 }] }
  const after = { ...before, simulation: { ...simulation, sites: [], encounters: new Map(), castAt: { fireball: -20, moonfall: 40 } } }
  await assert.rejects(run.save({ ...next, points: -1 }, undefined, after), InvalidCampaignSave)
  const failed = await openCampaign(seed)
  assert.deepEqual(failed.live, before)
  assert.equal(failed.progress.scars, undefined)
  await run.save(next, undefined, after)
  const restored = await openCampaign(seed)
  assert.deepEqual(restored.live, after)
  assert.deepEqual(restored.progress.scars, next.scars)
  assert.deepEqual(restored.progress.owned, next.owned)
  assert.equal(restored.progress.points, 3)
})

test('Free Play opens peacefully with unrestricted controls and keeps its mode on reload and reset', async t => {
  installCampaignStore(t)
  const campaign = await openCampaign(seed, 'freePlay')
  const { progress } = campaign
  assert.equal(campaign.firstVisit, true)
  assert.equal(progress.mode, 'freePlay')
  assert.deepEqual(progress.owned, [capital])
  assert.equal(progress.battle, null)
  assert.equal(progress.points, 0)
  const opening = firstBattle(seed, progress.layout, progress.mode)
  const army = armyFor(progress.rewards)
  const battle = createBattleHorde(resolveBattleInput({ ...opening, ...army }, army.roster), 1)
  assert.equal(battle.snapshot().awaitingRaid, false)
  assert.equal(battle.cleared, true)
  const lessons = restoreOnboardings(progress)
  assert.deepEqual(lessons, skippedOnboardings)
  assert.deepEqual(onboardingControls(lessons, progress.owned.length, progress.points, progress.rewards, false), {
    step: undefined, moveWizard: true, confined: false, zoomLimited: false, zoom: true, pan: true, upgrade: true, attack: true,
  })
  await assert.rejects(campaign.save({ ...progress, mode: 'campaign' }), InvalidCampaignSave)
  await campaign.save({ ...progress, wizard: { x: 60, y: 30 } })
  const saved = await openCampaign(seed)
  assert.deepEqual(saved.progress, { ...progress, wizard: { x: 60, y: 30 } })
  await saved.reset(seed + 1)
  assert.deepEqual((await openCampaign(seed)).progress, { ...progress, seed: seed + 1 })
})

test('live districts survive campaign writes, replace only changed battles and cannot cross a reset', async t => {
  installCampaignStore(t, record())
  const first = await openCampaign(seed)
  const stale = await openCampaign(seed)
  const level = fortified('humans')
  const army = armyFor([impReward])
  const battle = startBattle(level, army)
  const siege = battle.save()
  const country = new Float64Array([1, 2, army.roster[0], 1, 2, 1])
  const simulation = { tick: 40, ready: {}, castAt: {}, army: 0, sites: [5, 6], conditions: new Map(),
    encounters: new Map([[5, siege], [6, siege]]) }
  await first.saveBattle({ simulation, country, erased: 4 })
  await assert.rejects(stale.saveBattle({ simulation, country, erased: 0 }), CampaignConflict)
  await first.save(first.progress, level)
  battle.advance()
  simulation.encounters = new Map([[6, battle.save()]])
  await first.saveBattle({ simulation, country, erased: 5 })
  const restored = await openCampaign(seed)
  assert.deepEqual(restored.live.country, country)
  assert.equal(restored.live.erased, 5)
  assert.deepEqual(restored.live.simulation.encounters.get(5), siege)
  assert.deepEqual(restored.live.simulation.encounters.get(6), battle.save())
  await restored.saveBattle({ simulation: { ...simulation, sites: [5, 6, 7], encounters: new Map() }, country, erased: 5 })
  await assert.rejects(exportSave(restored, createKingdomStats(restored.runId)), InvalidCampaignSave)
  await restored.saveBattle({ simulation: { ...simulation, sites: [5], encounters: new Map() }, country, erased: 5 })
  assert.deepEqual([...(await openCampaign(seed)).live.simulation.encounters.keys()], [5])
  await restored.reset(seed + 1)
  await assert.rejects(first.saveBattle({ simulation, country, erased: 5 }), CampaignConflict)
  assert.equal((await openCampaign(seed)).live, undefined)
})

test('an oversized city cannot replace a working checkpoint or poison the next queued save', async t => {
  const progress = record()
  const store = installCampaignStore(t, progress)
  const campaign = await openCampaign(seed)
  const city = cityLevel()
  const streets = Array(2049).fill(city.terrain.streets[0])
  const oversized = { ...city, terrain: { ...city.terrain, streets } }
  const first = campaign.save(progress, city)
  const invalid = assert.rejects(campaign.save(progress, oversized), /invalid streets/)
  await Promise.all([first, invalid])
  assert.equal(store.transactions, 2)
  assert.equal(store.revision, progress.revision + 1)
  assert.deepEqual((await openCampaign(seed)).arena, withFootprints(city))

  streets.pop()
  await campaign.save(progress, oversized)
  assert.equal(store.revision, progress.revision + 2)
  assert.equal((await openCampaign(seed)).arena.terrain.streets.length, 2048)
})

test('defeat supersedes the battle checkpoint and survives queued saves until a full reset', async t => {
  const progress = record()
  installCampaignStore(t, progress)
  const campaign = await openCampaign(seed)
  const city = cityLevel()
  await campaign.save(progress, city)
  const defeat = campaign.save({ ...progress, wizardHp: 0, battle: null })
  await assert.rejects(campaign.save(progress, city), InvalidCampaignSave)
  await defeat
  const lost = await openCampaign(seed)
  assert.equal(lost.progress.wizardHp, 0)
  assert.equal(lost.arena, undefined)
  await lost.reset(seed + 1)
  const restarted = await openCampaign(seed)
  assert.notEqual(restarted.runId, lost.runId)
  assert.deepEqual(restarted.progress, freshCampaign(seed + 1, false))
})

test('city checkpoints reject malformed geometry, invalid links and excess counts', () => {
  const city = cityLevel()
  const arena = reopened(record(), city).battleArena
  const patrol = city.guards.findIndex(g => g.patrol)
  const gate = citySectionAt(city.cityWall, city.cityWall.gates[0])
  const displaced = structuredClone(arena)
  displaced.level[12].splice(0, 4, 0, -250, 15, 15)
  displaced.level[12][7] = [7]
  displaced.level[12][8] = [0]
  assert.throws(() => restoreBattleArena(displaced), /inner fort bounds/)
  for (const damage of [
    data => data.pop(),
    data => { data[12][0] = 1000 },
    data => { data[12][2] = 4.5 },
    data => { data[12][3] = 9 },
    data => { data[12][7] = [62, 63] },
    data => { data[12][4] = -1 },
    data => { data[12][6] = 1200 },
    data => { data[12][7] = [] },
    data => { data[12][7] = [62, 62] },
    data => { data[12][7] = [0] },
    data => { data[12][8] = [62] },
    data => { data[12][8] = [168] },
    data => { data[12][9] = null },
    data => { data[13][0][2] = Infinity },
    data => { data[13][0][4] = 0 },
    data => { data[13][0][5] = 'highway' },
    data => { data[13][0][6] = 'mud' },
    data => { data[13] = Array(2049).fill(data[13][0]) },
    data => { data[11][3].length = 1025 },
    data => { data[7].length = 257 },
    data => { data[10][0].splice(0, 2, gate.x, gate.y) },
    data => { data[10][patrol][4].length = 2 },
    data => { data[10][patrol][4].push(0) },
    data => { data[10][patrol][4].push(gate.x, gate.y) },
    data => { data[10][patrol][4] = Array(maxPatrolPoints / 2 + 1).fill(data[10][patrol][4]).flat() },
    data => { data[10].push(data[10].find(row => row[3] !== null)) },
  ]) {
    const malformed = structuredClone(arena)
    damage(malformed.level)
    assert.throws(() => restoreBattleArena(malformed), InvalidCampaignSave)
  }
})

test('a mill with open ground gets four distinct, reproducible plots', () => {
  const level = generateLevel(seed, 9, { race: 'humans', biome: races.humans.homeland })
  const mills = level.towers.filter(tower => towerSpec(level.race, tower).plot)
  assert.equal(mills.length, 1)
  const { plots } = level.terrain
  assert.equal(plots.length, 4)
  assert.deepEqual(productionPlots(level), plots)
  for (const [i, plot] of plots.entries()) {
    assert.ok(Math.hypot(plot.x - mills[0].x, plot.y - mills[0].y) < 110)
    for (const other of plots.slice(0, i)) {
      assert.ok(Math.abs(plot.x - other.x) >= (plot.width + other.width) / 2
        || Math.abs(plot.y - other.y) >= (plot.height + other.height) / 2)
    }
  }
})

test('both fortified battlefields keep their exact layout and occupants across generator changes and restart at tick zero', () => {
  for (const race of ['humans', 'demons']) {
    const original = fortified(race)
    const army = armyFor([impReward])
    const battle = startBattle(original, army)
    battle.spawn(original.terrain.trail[0])
    battle.advance()
    const live = battle.snapshot()
    assert.equal(live.tick, 1)
    assert.ok(live.count > 0)
    const [main, ...others] = original.buildings
    const { radius, height } = siteFootprint(main, siteSpec(original, 0))
    const custom = { ...main, footprint: { radius: radius - 1, height: height + 1 }, garrison: undefined }
    const field = { ...original, buildings: [custom, ...others] }
    const saved = reopened(record(), { ...field, actorState: live })

    const changedGenerator = generateLevel(seed, 40, { race, biome: races[race].homeland, bearings: [{ x: 1, y: 1 }] })
    assert.notDeepEqual(changedGenerator.terrain.trail, original.terrain.trail)
    assert.deepEqual(saved.battle, destination)
    assert.equal(campaignSites(world).at(saved.battle.col, saved.battle.row), settlement)
    const restarted = restoreBattleArena(saved.battleArena)
    assert.deepEqual(restarted, withFootprints(field))
    assert.equal(saved.playerColor, '#1234A9')
    assert.ok(original.fort.moat)
    assert.ok(original.guards.some(({ reserveFor }) => reserveFor !== undefined))
    assert.ok(original.guards.some(({ patrol }) => patrol))
    assert.ok(original.terrain.paths.some(({ x, y }) => !Number.isInteger(x) || !Number.isInteger(y)))
    const initial = startBattle(restarted, armyFor(saved.rewards)).snapshot()
    assert.deepEqual(initial, startBattle(field, army).snapshot())
    assert.equal(initial.tick, 0)
    assert.equal(initial.count, 0)
  }
})

test('reloading resumes an ice wall, queued echo, colossus and spell charges on the same tick', () => {
  for (const race of ['humans', 'demons']) {
    const colossus = armySlot(race, unit.legendary)
    const army = armyFor([
      impReward,
      { kind: 'spell', id: 'iceWall' }, { kind: 'spell', id: 'fireball' },
      { kind: 'ability', id: 'magicReserve' }, { kind: 'ability', id: 'spellEcho' }, { kind: 'unit', troop: colossus },
    ])
    const level = fortified(race)
    const battle = startBattle(level, army)
    battle.select(colossus)
    assert.ok(level.terrain.trail.some(point => battle.spawn(point)))
    for (let i = 0; i < 32; i++) battle.advance()
    assert.ok(battle.cast('iceWall', { x: 0, y: 0 }, { x: 0, y: 65 }))
    assert.ok(battle.cast('fireball', level.buildings[0]))
    for (let i = 0; i < 3; i++) battle.advance()
    const resumed = startBattle(level, army)
    resumed.restore(structuredClone(battle.save()))
    for (let i = 0; i < 20; i++) {
      resumed.advance()
      battle.advance()
    }
    const restored = resumed.snapshot(), uninterrupted = battle.snapshot()
    for (const key of ['hp', 'guards', 'magic', 'castAt', 'colossi', 'spawnReadyAt', 'count', 'tick']) {
      assert.deepEqual(restored[key], uninterrupted[key])
    }
  }
})

test('a Hell Portal restores recruit links after the last tower and their training times', () => {
  const level = fortified('demons')
  const recruits = level.guards.filter(guard => guard.reserveFor >= level.towers.length)
  assert.ok(recruits.length)
  const restored = restoreBattleArena(reopened(record(), level).battleArena)
  for (const guard of recruits) {
    const { reserveFor } = guard
    assert.deepEqual(restored.guards.find(item => item.reserveFor === reserveFor), guard)
    assert.ok(restored.reserveTicks[reserveFor] > 0)
  }
})

test('future arena formats and stale confirmations cannot reset a saved battlefield', () => {
  const campaign = record()
  const battleArena = recordBattleArena(campaign, fortified('humans'))
  const saved = campaignCodec.encode({ ...campaign, battleArena })
  assert.throws(() => campaignCodec.decode({ ...saved, battle: capital }), InvalidCampaignSave)
  const malformed = structuredClone(saved)
  malformed.battleArena.level[11][0][1] = -1
  const future = { ...malformed, battleArena: { version: arenaVersion + 1 } }
  for (const wire of [future, { ...malformed, catalogVersion: catalogVersion + 1 }, { ...malformed, version: campaignVersion + 1 }]) {
    assert.throws(() => campaignCodec.decode(wire), UnsupportedCampaignSave)
    assert.throws(() => assertCampaignReset(malformed, wire), UnsupportedCampaignSave)
  }
  assert.throws(() => assertCampaignReset(future, structuredClone(future)), UnsupportedCampaignSave)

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
