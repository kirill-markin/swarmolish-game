import { worldGrid } from '../src/generation/world-grid.ts'
import { strideTips } from '../src/rendering/wizard-stride.ts'
import { createWand } from '../src/input/wand.ts'
import { openingWizard, wizardMaxHp, wizardRadius } from '../src/wizard.ts'
import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { Worker } from 'node:worker_threads'
import { soundView, activity } from '../src/sound-scene.ts'
import { createMix, listener, variations } from '../src/audio.ts'
import { renderImpact, variants } from '../src/impacts.ts'
import { spellVariants, spellVoice } from '../src/spell-voices.ts'
import { spellCues } from '../src/spell-cues.ts'
import { measureBrush } from '../src/brush-metrics.ts'
import { createGameMetrics } from '../src/game-metrics.ts'
import { brushAction } from '../src/input/brush.ts'
import { districtView } from '../src/input/atlas.ts'
import { campaignCodec } from '../src/campaign-codec.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { bindSimulation, openingAssets } from '../src/simulation/worker-client.ts'
import { createKingdomStats } from '../src/kingdom-stats.ts'
import { citySections, insideCity, crossesCityWall, wardGate, outworkZone, outside } from '../src/city-wall.ts'
import { crossesWall, crossesWater, enclose, fortGeometry, fortPoint, moatGeometry } from '../src/fort.ts'
import { ground } from '../src/content/ground.ts'
import { buildingCatalogs } from '../src/content/buildings.ts'
import { materialId } from '../src/content/materials.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { drawMapMagic } from '../src/rendering/magic.ts'
import { materialTile } from '../src/rendering/sheet.ts'
import { sigilX } from '../src/rendering/magic-tiles.ts'
import { drawHealth, drawLabels, drawMagic, hoverChanged, previewDefenses, projectSites, spellStatus } from '../src/later-battle-ui.ts'
import { armySlot, unit, unitCatalogs } from '../src/content/units.ts'
import { generateLevel } from '../src/generation/level.ts'
import { atlasPlan, materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { approachGround } from '../src/generation/world-settlements.ts'
import { firstBattle } from '../src/generation/opening-level.ts'
import { cellAt, distanceToSegmentSquared, obstruction, pathWidth, roadDistances, trailDistances, trailWidth } from '../src/terrain.ts'
import { drawGoal, eraseGoal } from '../src/lesson.ts'
import { prepareUpgrades } from '../src/upgrade-draft.ts'
import { armyFor, openingMilestones, victoryPoints } from '../src/progression.ts'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import { needsDefenses } from '../src/simulation/worker-protocol.ts'
import { createArmyHorde, createHorde, resolveCatalogBattle } from '../src/simulation/horde.ts'
import { createGrid } from '../src/simulation/grid.ts'
import { navigation } from '../src/simulation/navigation.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { lyingFrame, relaxedFrame, seatedFrame, unitAnimationFrame, unitFrame } from '../src/rendering/unit-sheet.ts'
import { settlementPreviews } from '../src/rendering/settlement-art.ts'
import { createStrays } from '../src/rendering/strays.ts'
import { direction, directions } from '../src/rendering/troop.ts'
import { nextActivity } from '../src/simulation/idle.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { healthBarTicks, isVictory, levelViewport, projection, recruitDoor, rest, stepMs, stride, summonTicks, troopSpacing } from '../src/world.ts'

function hutBattle() {
  return { ...firstBattle(42, 4), buildings: generateLevel(42, 1).buildings, guards: [] }
}

test('mixed armies keep separate summons, identities and cooldowns across reload', () => {
  const roster = ['demons', 'humans'].map(race => armySlot(race, unit.legendary))
  const level = { ...hutBattle(), terrain: undefined, roster }
  const battle = createArmyHorde(level, 1)
  for (const [i, slot] of roster.entries()) {
    battle.select(slot)
    assert.ok(battle.spawn({ x: -180 + 80 * i, y: 48 }))
  }
  battle.advance()
  const resumed = createArmyHorde(level, 2)
  resumed.restore(structuredClone(battle.save()))
  const frame = resumed.snapshot()
  for (const [i, race] of ['demons', 'humans'].entries()) {
    const slot = roster[i]
    const original = unitCatalogs[race].bySlot.get(unit.legendary)
    const spec = frame.unitSpecs.player[slot]
    assert.equal(spec.race, race)
    assert.equal(spec.body.speed, original.body.speed)
    assert.equal(frame.spawnReadyAt[slot], original.spawnCooldownTicks)
    assert.equal(resumed.inspect(frame.troopIds[i]).tool, slot)
  }
})

test('unit limits keep excess survivors, block replacements and free space on recall', () => {
  const knight = armySlot('humans', unit.fast)
  const hellhound = armySlot('demons', unit.fast)
  const roster = [armySlot('humans', unit.worker), knight, hellhound]
  const level = { ...hutBattle(), terrain: undefined, roster }
  const upgraded = { ...level, unitRanks: { [knight]: 2 } }
  const before = createArmyHorde(upgraded, 1)
  before.select(knight)
  const [cap, raised] = unitCatalogs.humans.bySlot.get(unit.fast).summonLimits
  for (let i = 0; i < raised; i++) assert.ok(before.spawn({ x: -250 + i * 36, y: 120 }))
  assert.ok(!before.spawn({ x: 100, y: 60 }))
  const battle = createArmyHorde(level, 2)
  battle.restore(before.save())
  assert.equal(battle.count, raised)
  battle.select(hellhound)
  assert.ok(battle.spawn({ x: 100, y: 60 }))
  battle.select(knight)
  assert.ok(!battle.spawn({ x: 100, y: 60 }))
  assert.equal(battle.snapshot().deployed[hellhound], 1)
  for (let i = 0; i < raised - cap; i++) battle.erase({ x: -250 + i * 36, y: 120 })
  assert.equal(battle.snapshot().deployed[knight], cap)
  assert.ok(!battle.spawn({ x: 150, y: 60 }))
  battle.erase({ x: -250 + (raised - cap) * 36, y: 120 })
  assert.ok(battle.spawn({ x: 150, y: 60 }))
  battle.recallAll()
  assert.equal(battle.snapshot().deployed[knight], 0)
})

test('resuming a siege preserves ruins, fire, arrows in flight and soldiers mid-attack', () => {
  const arena = hutBattle()
  const [hut] = arena.buildings
  const level = { ...arena, terrain: undefined, upgrades: { 'humans.archer.fireArrows': 1 },
    buildings: [{ ...hut, maxHp: 5 }, { ...hut, x: 200, maxHp: 200 }] }
  const siege = createHorde(level, 1, unitCatalogs.humans)
  for (const x of [50, 62, 74, 86]) siege.spawn({ x, y: 0 })
  siege.select(unit.archer)
  for (const x of [118, 130, 142]) siege.spawn({ x, y: 0 })
  for (let i = 0; i < 49; i++) siege.advance()
  const frame = siege.snapshot()
  assert.equal(frame.hp[0], 0)
  assert.ok(frame.hp[1] < 200 && frame.burning[1] && frame.arrows.length && frame.count)
  const saved = siege.save()
  const resumed = createHorde(level, 2, unitCatalogs.humans)
  resumed.restore(structuredClone(saved))
  assert.deepEqual(resumed.save(), saved)
  for (let i = 0; i < 20; i++) {
    siege.advance()
    resumed.advance()
  }
  assert.ok(resumed.snapshot().hp[1] < frame.hp[1])
  assert.deepEqual(resumed.save(), siege.save())
})

test('arriving infantry turn toward a distant building when their nearest one falls', () => {
  const arena = hutBattle()
  const [hut] = arena.buildings
  const battle = createHorde({ ...arena, terrain: undefined,
    buildings: [{ ...hut, x: 0, y: 0, maxHp: 1 }, { ...hut, x: 220, y: 0 }] }, 1, unitCatalogs.demons)
  assert.ok(battle.arrive(38, 0, { slot: unit.worker, flying: false }))
  battle.advance()
  assert.ok(battle.snapshot().data[0] < 38)
  for (let i = 0; i < 20; i++) battle.advance()
  const frame = battle.snapshot()
  assert.equal(frame.hp[0], 0)
  assert.ok(frame.data[0] > 38)
})

test('only fresh brush summons sparkle while troops move from the first tick', () => {
  const battle = createHorde(hutBattle(), 1, unitCatalogs.demons)
  battle.spawn({ x: 100, y: 0 })
  assert.ok(battle.arrive(180, 0, { slot: unit.worker, flying: false }))
  const placed = battle.snapshot()
  const id = placed.troopIds[0]
  assert.deepEqual(placed.summonedAt, new Map([[id, placed.tick]]))
  battle.advance()
  assert.ok(battle.snapshot().data[0] < 100)
  battle.spawn({ x: 100, y: 0 })
  for (let tick = 1; tick < summonTicks - 1; tick++) battle.advance()
  assert.equal(battle.snapshot().summonedAt.get(id), placed.tick)
  battle.advance()
  assert.equal(battle.snapshot().summonedAt, undefined)
})

test('a brush stroke replaces other troops but skips a whole placement if one ally matches', () => {
  const battle = createHorde(hutBattle(), 1, unitCatalogs.humans)
  const stroke = createStroke(battle.spawn)
  const start = { x: 100, y: 0 }
  const end = { x: start.x + troopSpacing, y: 0 }
  battle.spawn(start)
  battle.spawn(end)
  battle.select(unit.infantry)
  stroke.sample({ type: 'down', ...start })
  stroke.sample({ type: 'move', ...end })
  stroke.sample({ type: 'up', ...end })
  const painted = battle.snapshot()
  assert.equal(painted.count, 2)
  assert.equal(painted.erasures.length, 2)
  for (const id of painted.troopIds) assert.equal(battle.inspect(id).tool, unit.infantry)

  battle.select(unit.worker)
  battle.spawn({ x: 92, y: 0 })
  const before = battle.snapshot()
  battle.select(unit.infantry)
  stroke.sample({ type: 'down', x: 96, y: 0 })
  assert.deepEqual(battle.snapshot().troopIds, before.troopIds)
  assert.equal(battle.snapshot().erasures.length, 2)
})

test('a large summon removes only overlapping allies and a blocked summon removes none', () => {
  const battle = createHorde(hutBattle(), 1, unitCatalogs.humans)
  for (const x of [85, 100, 110, 123, 180, 375]) battle.spawn({ x, y: 0 })
  const before = battle.snapshot()
  assert.equal(before.count, 6)
  battle.select(unit.legendary)
  battle.spawn({ x: 375, y: 0 })
  battle.spawn({ x: 100, y: 0 })
  battle.spawn({ x: 180, y: 0 })
  const after = battle.snapshot()
  assert.equal(after.count, 4)
  assert.equal(after.erasures.length, 3)
  assert.equal(after.casualties, 0)
  assert.equal(after.deaths.length, 0)
  for (const id of before.troopIds.slice(3)) assert.ok(after.troopIds.includes(id))
  assert.equal(battle.inspect(after.troopIds.at(-1)).tool, unit.legendary)
})

test('idle Imps break up a brush line on both sides while some stay put', () => {
  const battle = createHorde(firstBattle(42, 4), 1, unitCatalogs.demons)
  battle.select(unit.worker)
  const stroke = createStroke(battle.spawn)
  stroke.sample({ type: 'down', x: -180, y: 0 })
  stroke.sample({ type: 'up', x: -180 + 39 * troopSpacing, y: 0 })
  for (let tick = 0; tick < 60; tick++) battle.advance()
  const { count, data } = battle.snapshot()
  assert.equal(count, 40)
  const offsets = Array.from({ length: count }, (_, i) => data[i * stride + 1])
  assert.ok(offsets.filter(y => Math.abs(y) > 5).length > count / 2)
  assert.ok(offsets.some(y => y > 5) && offsets.some(y => y < -5))
  assert.ok(offsets.includes(0))
})

test('resting units finish their poses, sit on the way down and up, and react immediately', () => {
  const power = unitCatalogs.demons.order[0].powers[0]
  const idle = { x: 0, y: 0, attackTick: -1, runPhase: -1, idleTicks: 0 }
  const standing = unitAnimationFrame(idle, power)
  for (const runPhase of [-1, 0]) {
    assert.equal(unitAnimationFrame({ ...idle, runPhase, attackTick: power.ticks - 1 }, power), standing)
  }
  const battle = createHorde(firstBattle(42, 4), 1, unitCatalogs.demons)
  for (let i = 0; i < 12; i++) battle.spawn({ x: (i - 6) * 9, y: 0 })
  let frame = battle.snapshot()
  const histories = Array.from(frame.troopIds, () => [])
  const seen = new Set()
  for (let tick = 1; tick <= 1800; tick++) {
    battle.advance()
    frame = battle.snapshot(frame.data.buffer)
    for (const [k, history] of histories.entries()) {
      const phase = frame.data[k * stride + 3]
      const pose = relaxedFrame(phase < 0 ? 8 : 0, frame.rests[k])
      const last = history.at(-1)
      if (last?.pose === pose) continue
      if (pose === lyingFrame) assert.equal(last.pose, seatedFrame)
      if (pose === 0 && last) assert.equal(last.pose, 8)
      if (last?.pose === lyingFrame) {
        assert.equal(pose, seatedFrame)
        assert.ok(tick - last.tick >= 210 && tick - last.tick <= 360)
      }
      if (last?.pose === seatedFrame) {
        const transition = pose === lyingFrame || history.at(-2)?.pose === lyingFrame
        assert.ok(tick - last.tick >= (transition ? 45 : 120))
      }
      history.push({ pose, tick })
      seen.add(pose)
      for (const changed of [{ runPhase: 3 }, { attackTick: 0 }]) {
        const action = unitAnimationFrame({ ...idle, ...changed }, power)
        assert.ok(action < 8)
        assert.equal(relaxedFrame(action, frame.rests[k]), action)
      }
    }
  }
  assert.deepEqual(seen, new Set([0, 8, seatedFrame, lyingFrame]))
})

test('marching and resident views follow the projected route while lunges keep their own heading', () => {
  for (const art of ['legendary', 'civilian']) {
    const { u, width } = unitFrame(art, 0, 0)
    const views = Array.from({ length: directions }, (_, d) => (unitFrame(art, d, 0).u - u) / width)
    assert.deepEqual(views, [0, 0, 1, 1, 2, 3, 3, 4, 4, 4, 5, 5, 6, 7, 7, 0])
  }
  for (const art of ['worker', 'legendary']) {
    const { left, feet } = unitFrame(art, 0, 0)
    const strike = unitFrame(art, 2, 6)
    assert.ok(strike.left < left)
    assert.ok(Math.abs((left - strike.left) - 2 * (feet - strike.feet)) < 1e-10)
    assert.ok(unitFrame(art, 1, 6).feet > strike.feet)
  }
})

test('the fastest ground runner on a road shows every stride in order for at least three ticks', () => {
  const level = hutBattle()
  const catalog = unitCatalogs.demons
  const hellhound = catalog.order.find(spec => spec.art === 'fast')
  const trail = Array.from({ length: 330 }, (_, x) => ({ x, y: 0 }))
  const battle = createHorde({
    ...level, buildings: [{ ...level.buildings[0], garrison: undefined }],
    terrain: { ...level.terrain, trail },
  }, 1, catalog)
  battle.select(hellhound.slot)
  battle.spawn({ x: 320, y: 0 })
  const frames = []
  for (let tick = 0; tick < 36; tick++) {
    const { data } = battle.snapshot()
    const [x, y, , runPhase, attackTick] = data
    frames.push(unitAnimationFrame({ x, y, runPhase, attackTick, idleTicks: 0 }, hellhound.powers[0]))
    battle.advance()
  }
  assert.deepEqual(frames, Array.from({ length: 36 }, (_, tick) => Math.floor(tick / 3) % 4))
  assert.ok(Math.abs(battle.snapshot().data[0] - (320 - 36 * hellhound.body.speed * 1.4)) < .01)
})

test('a Hellhound turns gradually around trees even when its starting tile center is blocked', () => {
  const level = hutBattle()
  const hut = { ...level.buildings[0], garrison: undefined }
  const terrain = streetTerrain(level, [])
  for (const x of [-6, 6]) terrain.cells[cellAt(level, x, -66)] = ground.tree
  const field = { ...level, buildings: [hut], terrain }
  const battle = createHorde(field, 1, unitCatalogs.demons)
  battle.select(unit.fast)
  battle.spawn({ x: 1, y: -79 })
  const radius = unitCatalogs.demons.bySlot.get(unit.fast).body.radius
  let heading, lastTurn
  for (let tick = 0; tick < 90; tick++) {
    battle.advance()
    const { data: [x, y, angle, , attack], hp } = battle.snapshot()
    assert.equal(obstruction(field, x, y, radius), undefined)
    if (hp[0] < hut.maxHp) return
    if (attack >= 0) continue
    const next = direction(angle)
    if (next === heading) continue
    if (heading !== undefined) {
      const change = Math.abs(next - heading)
      assert.ok(Math.min(change, directions - change) <= directions / 8)
      assert.ok(tick - lastTurn >= 3)
    }
    heading = next
    lastTurn = tick
  }
  assert.fail('The Hellhound never damaged the hut')
})

test('a blocked Hellhound rests briefly and resumes pursuit when the front rank clears', () => {
  const battle = createHorde({ ...hutBattle(), terrain: undefined }, 1, unitCatalogs.demons)
  battle.select(unit.fast)
  battle.spawn({ x: 82, y: 0 })
  battle.spawn({ x: 70, y: 7 })
  battle.spawn({ x: 70, y: -7 })
  battle.advance()
  battle.erase({ x: 45, y: 0 })
  assert.equal(battle.count, 1)
  battle.advance()
  assert.equal(battle.snapshot().data[0], 82)
  for (let tick = 0; tick < 3; tick++) battle.advance()
  assert.ok(battle.snapshot().data[0] < 82)
})

test('a lone Imp attacks straight ahead and reinforcements spread around the hut', () => {
  const level = hutBattle()
  const hut = { ...level.buildings[0], garrison: undefined }
  const battle = createHorde({ ...level, buildings: [hut] }, 1, unitCatalogs.demons)
  battle.spawn({ x: 60, y: 0 })
  for (let tick = 0; tick < 30; tick++) battle.advance()
  const first = battle.snapshot()
  assert.ok(first.hp[0] < hut.maxHp)
  assert.equal(first.data[1], 0)
  assert.deepEqual(first.impacts.clawWood, [first.damage[0].x, first.damage[0].y])
  assert.equal(battle.snapshot().impacts, undefined)

  for (let i = 0; i < 24; i++) battle.spawn({ x: 60 + i * 8, y: 0 })
  for (let tick = 0; tick < 150; tick++) battle.advance()
  const crowd = battle.snapshot()
  assert.deepEqual(crowd.data.slice(0, 2), first.data.slice(0, 2))
  assert.ok(crowd.data.some((x, i) => i % stride === 0 && x < 0 && crowd.data[i + 4] >= 0))
})

test('interleaved effects cycle independently without repeating a sound across shuffles', () => {
  for (const [kinds, count, render] of [
    [['summon', 'recall'], variants, renderImpact],
    [['fireball', 'arrowStorm', 'tornado', 'earthquake'], spellVariants, spellVoice],
  ]) {
    const draw = variations(count)
    const draws = Array.from({ length: count * 8 }, () => kinds.map(draw))
    for (const [index, kind] of kinds.entries()) {
      const sounds = Array.from({ length: count }, (_, i) => render(kind, i))
      const sequence = draws.map(row => sounds[row[index]])
      for (let i = 0; i < sequence.length; i += count) {
        assert.equal(new Set(sequence.slice(i, i + count)).size, count)
      }
      for (let i = 1; i < sequence.length; i++) assert.notDeepEqual(sequence[i], sequence[i - 1])
    }
  }
})

test('battle sounds follow the projected camera and only audible impacts compete across towns', () => {
  const site = { x: -2200, y: 1200 }, east = { x: -1100, y: 1500 }
  const center = { x: east.x + 30, y: (east.y + 25) * projection }
  const camera = (zoom, origin) => listener({
    site, width: 1000, view: districtView(site, { ...origin, zoom }, 1000, 600),
  })
  const view = soundView({ site, width: 1000, view: districtView(site, { ...center, zoom: 2 }, 1000, 600) })
  const frame = { count: 3, data: Float32Array.of(30, 25, 0, 0, -1, 0, 40, 35, 0, 0, 3, 0, 800, 0, 0, 0, 1, 0) }
  assert.deepEqual(activity(frame, east, view), { moving: 1, fighting: 1 })
  const close = camera(2, center)
  assert.equal(close(-1070, 1525), 1)
  const edge = close(-820, 1525)
  assert.ok(edge > 0 && edge < 1)
  assert.equal(close(-670, 1525), 0)
  assert.equal(close(-1070, 1525 + 270 / projection), 0)
  assert.equal(camera(2, { x: site.x, y: site.y * projection })(-1070, 1525), 0)
  const far = camera(.224, center)
  assert.ok(far(-1070, 1525) > 0 && far(-1070, 1525) < .02)
  assert.ok(far(-670, 1525) < far(-1070, 1525))

  const mix = createMix()
  const west = { origin: site, impacts: { collapse: [0, 0] } }
  assert.equal(mix([west], close, 0), undefined)
  const fight = { origin: east, impacts: { bladeArmor: [30, 25, 800, 0], blast: [395, 25] } }
  const cue = mix([west, fight], close, 0)
  assert.equal(cue.kind, 'bladeArmor')
  assert.deepEqual([cue.x, cue.y], [-1070, 1525])
  assert.equal(mix([{ origin: east, impacts: { bladeArmor: [30, 25] } }], close, .01), undefined)
  assert.equal(mix([{ origin: east, impacts: { collapse: [30, 25] } }], close, 1).kind, 'collapse')
  assert.equal(mix([{ origin: east, impacts: { blast: [30, 25] } }], close, 1.4).kind, 'blast')
})

test('drawing a horde wins generated battles only after the structures and defenders fall', () => {
  for (const number of [2, 5]) {
    const arena = generateLevel(42, number)
    const level = number === 2 ? arena : { ...arena,
      unitRanks: { [unit.infantry]: 5, [unit.flier]: 3, [unit.engineer]: 3, [unit.fast]: 4, [unit.archer]: 5 },
      upgrades: { 'humans.flier.burningShots': 1, 'humans.archer.fireArrows': 1, 'humans.flier.damage': 1 } }
    const battle = createHorde(level, number, unitCatalogs.humans)
    const stroke = createStroke(battle.spawn)
    const gateStroke = createStroke(battle.spawn)
    let frame = battle.snapshot()
    let defendersOutlastedStructures = false
    for (let tick = 0; tick < 6000 && !battle.cleared; tick++) {
      const x = (level.width / 2 - 20) * (1 - Math.abs(tick % 60 - 30) / 15)
      const side = number === 5 && tick >= 3400 ? -1 : 1
      const y = side * (level.height / 2 - 28 - 25 * Math.sin(tick / 23))
      if (number === 5) battle.select([unit.infantry, unit.fast, unit.archer, unit.flier][Math.floor(tick / 60) % 4])
      stroke.sample({ type: tick ? 'move' : 'down', x, y })
      stroke.hold()
      if (level.fort && frame.hp[level.fort.keep] && tick % 8 === 0) {
        const { x, y } = level.fort.gate
        battle.select(unit.engineer)
        gateStroke.sample({ type: 'down', x: x - 13, y: y + 13 })
        gateStroke.sample({ type: 'up', x: x + 13, y: y + 13 })
      }
      battle.advance()
      frame = battle.snapshot(frame.data.buffer)
      if (frame.hp.every(hp => hp === 0) && frame.guards.some(guard => guard.hp > 0)) {
        defendersOutlastedStructures = true
        assert.equal(battle.cleared, false)
        assert.equal(isVictory(frame), false)
      }
    }
    assert.ok(battle.cleared, `The brush stalled at difficulty ${number}`)
    assert.ok(isVictory(frame))
    assert.ok(frame.hp.every(hp => hp === 0))
    assert.ok(frame.guards.every(guard => guard.hp === 0))
    assert.ok(frame.casualties > 0)
    assert.equal(Object.values(frame.deployed).reduce((sum, count) => sum + count, 0), frame.count)
    if (number === 2) assert.ok(defendersOutlastedStructures)
  }
})

const quietTicks = Math.round(120_000 / stepMs)

function walledTown() {
  const center = { x: 0, y: 0 }
  const cityWall = { center, columns: 13, rows: 13, gates: [19, 45], posts: [],
    material: materialId.stone, maxHp: 12, gateMaxHp: 2 }
  const level = hutBattle()
  return { ...level, width: 840, height: 720, terrain: undefined, number: 8,
    cityWall, fort: enclose(center, 0, 36, 6), buildings: [{ ...level.buildings[0], ...center, garrison: undefined, maxHp: 1000 }] }
}

test('residents wander deterministically, flee a Gorge Maw, die in its sweep and return at peace without counting as troops', () => {
  assert.equal(createHorde(firstBattle(42, 4), 1).snapshot().civilians, undefined)
  for (const race of ['humans', 'demons']) {
    const hut = { x: 0, y: 0, kind: 'hut', maxHp: 1000 }
    const level = { ...hutBattle(), terrain: undefined, race, seed: 8, buildings: [hut] }
    const battle = createHorde(level, 1, unitCatalogs.demons)
    const start = battle.snapshot()
    assert.ok(start.civilians.length)
    const peaceful = createHorde(level, 1, unitCatalogs.demons)
    assert.deepEqual(peaceful.snapshot().civilians, start.civilians)
    for (let i = 0; i < 45; i++) peaceful.advance()
    assert.ok(peaceful.snapshot().civilians.some((p, i) => p.x !== start.civilians[i].x))

    battle.select(unit.medic)
    assert.ok(battle.spawn({ x: 52, y: 0 }))
    for (let i = 0; i < 10; i++) battle.advance()
    const fleeing = battle.snapshot()
    assert.ok(fleeing.civilians.some((p, i) => p.activity === 'flee' && p.runPhase >= 0
      && Math.hypot(p.x - 52, p.y) > Math.hypot(start.civilians[i].x - 52, start.civilians[i].y)))
    for (let i = 0; i < 25; i++) battle.advance()
    const hit = battle.snapshot()
    const victim = hit.civilians.findIndex(p => p.activity === 'dead')
    assert.ok(victim >= 0)
    assert.equal(hit.civilians[victim].diedAt, hit.damage[0].tick)
    assert.equal(hit.guards.length, 0)
    assert.equal(hit.casualties, 0)
    assert.equal(hit.deaths.length, 0)
    battle.erase({ x: hit.data[0], y: hit.data[1] })
    for (let i = 0; i < quietTicks - 1; i++) battle.advance()
    assert.equal(battle.snapshot().civilians[victim].activity, 'dead')
    battle.advance()
    const peace = battle.snapshot()
    assert.equal(peace.wartime, false)
    assert.equal(peace.civilians.length, start.civilians.length)
    assert.ok(peace.civilians.every(p => p.diedAt === undefined))

    const weak = createHorde({ ...level, buildings: [{ ...hut, maxHp: 1 }] }, 1, unitCatalogs.demons)
    assert.ok(weak.spawn({ x: 36, y: 0 }))
    for (let i = 0; i < 40 && !weak.cleared; i++) weak.advance()
    assert.ok(weak.cleared)
    assert.ok(isVictory(weak.snapshot()))
    assert.equal(weak.snapshot().civilians, undefined)
  }
})

function streetTerrain(level, segments) {
  const streets = segments.map(([x, y, u, v]) =>
    ({ a: { x, y }, b: { x: u, y: v }, kind: 'lane', surface: 'trail', radius: 6 }))
  return { cells: Array(level.width * level.height / 144).fill(ground.grass), trail: [], streets }
}

test('regional street walkers continue past a crossing and turn at the shared endpoint', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const town = walledTown()
  const terrain = streetTerrain(town, [[100, 0, 260, 0], [180, -120, 180, 120], [260, 0, 260, 120]])
  const level = resolveBattleInput({ ...town, seed: 4, fort: undefined, cityWall: undefined, terrain, roaming: true },
    [unit.worker])
  const width = town.width + 2400, height = town.height + 2400
  const field = { width, height, terrain: { cells: Array(width * height / 144).fill(ground.grass), trail: [] } }
  worker.postMessage({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  worker.postMessage({ type: 'region', sites: [{ id: 2, x: 120, y: 180 }], sessionId: 1, add: [{ id: 2, level, field, captured: false }] })
  let frame = await next()
  const walker = frame.civilians.findIndex(p => p.x < 180 && p.y === 0)
  assert.ok(walker >= 0)
  for (let i = 0; i < 270; i++) {
    recycle(frame)
    worker.postMessage({ type: 'tick' })
    frame = await next()
    const p = frame.civilians[walker]
    if (p.x < 250) assert.equal(p.y, 0)
  }
  const turned = frame.civilians[walker]
  assert.ok(turned.x > 250 && turned.y > 20)
})

test('a repair crew returns to its street around the keep moat after the alarm', () => {
  const town = walledTown()
  const fort = { ...town.fort, moat: 'full' }
  const moat = moatGeometry(fort, town.buildings[0])
  const terrain = streetTerrain(town, [[-155, -70, -105, -70]])
  const battle = createHorde({ ...town, fort, terrain }, 1, unitCatalogs.demons)
  const gate = citySections(town.cityWall)[town.cityWall.gates[0]]
  const point = { x: gate.x + 35, y: gate.y + 18 }
  assert.ok(battle.spawn(point))
  battle.erase(point)
  battle.barriers.damage(fort.walls.length + 1 + gate.index, 1, undefined, assert.fail)
  for (let i = 0; i < quietTicks - 1; i++) battle.advance()
  const before = battle.snapshot()
  assert.equal(before.cityWall.hp[gate.index], gate.maxHp)
  const worker = before.civilians.findIndex(p => p.x > 130)
  assert.ok(worker >= 0)
  let p = before.civilians[worker]
  for (const end of [terrain.streets[0].a, terrain.streets[0].b]) {
    assert.ok(crossesWater(moat, p.x, p.y, end.x, end.y, 3))
  }
  for (let i = 0; i < 750; i++) {
    battle.advance()
    const next = battle.snapshot().civilians[worker]
    assert.equal(crossesWater(moat, p.x, p.y, next.x, next.y, 3), false)
    p = next
    if (p.x >= -155 && p.x <= -105 && Math.abs(p.y + 70) < .01) return
  }
  assert.fail('The worker never returned to the street')
})

test('a neighboring army stops repairs and displaces residents in a town with no local attackers', () => {
  const town = { ...walledTown(), fort: undefined, cityWall: undefined }
  town.terrain = streetTerrain(town, [[-20, 35, 20, 35]])
  const neighbor = { ...town, width: 1200, terrain: undefined }
  const sites = [{ id: 1, x: 0, y: 0 }, { id: 2, x: 450, y: -50 }]
  const encounters = new Map()
  const region = defenses.battleRegion(encounters, ({ level }) => createHorde(level, 1, unitCatalogs.demons),
    { tick: 0, changes: new Map(), ready: {} })
  const city = region.update({ sites, sessionId: 1, add: [town, neighbor].map((level, i) => ({ id: sites[i].id, level })) })
  const other = encounters.get(2)
  const point = { x: 0, y: -40 }
  assert.ok(city.spawn(point))
  for (let i = 0; i < 30; i++) city.advance()
  city.erase(point)
  for (let i = 30; i < 59; i++) city.advance()
  const before = city.snapshot()
  assert.equal(before.count, 0)
  assert.ok(before.civilians.some(p => p.activity === 'repair'))
  const arrive = y => other.arrive(-sites[1].x, y - sites[1].y, { slot: unit.worker, flying: false })
  // The opposite side of the site is beyond the worker's own danger radius.
  assert.ok(arrive(-65))
  city.advance()
  assert.equal(city.snapshot().hp[0], before.hp[0])
  assert.ok(arrive(35))
  for (let i = 0; i < 10; i++) city.advance()
  const fleeing = city.snapshot()
  const { radius } = unitCatalogs.demons.bySlot.get(unit.worker).body
  assert.ok(fleeing.civilians.every(p => p.activity === 'flee' && Math.hypot(p.x, p.y - 35) >= 3 + radius))
  assert.equal(other.count, 2)
  region.update({ sites: [sites[0]], add: [], sessionId: 1 })
  for (let i = 70; i < 120; i++) city.advance()
  assert.ok(city.snapshot().hp[0] > before.hp[0])
})

test('repairs see a neighboring attacker cross the safety radius on the same tick in either district order', () => {
  const town = { ...walledTown(), fort: undefined, cityWall: undefined }
  town.terrain = streetTerrain(town, [[-20, 35, 20, 35]])
  const neighbor = { ...town, height: 1200, terrain: undefined }
  const home = { id: 1, x: 0, y: 0 }, south = { id: 2, x: 0, y: 450 }
  for (const sites of [[home, south], [south, home]]) {
    const encounters = new Map()
    const region = defenses.battleRegion(encounters, ({ level }) => createHorde(level, 1, unitCatalogs.demons),
      { tick: 0, changes: new Map(), ready: {} })
    const city = region.update({ sites: [home], sessionId: 1, add: [{ id: home.id, level: town }] })
    const point = { x: 0, y: -40 }
    assert.ok(city.spawn(point))
    for (let i = 0; i < 30; i++) region.advance()
    city.erase(point)
    for (let i = 30; i < 59; i++) region.advance()
    const before = city.snapshot()
    assert.ok(before.civilians.some(p => p.activity === 'repair'))
    region.update({ sites, sessionId: 1, add: [{ id: south.id, level: neighbor }] })
    const other = encounters.get(south.id)
    // The hut, safety margin and Imp radius total 86.5 units.
    assert.ok(other.arrive(0, -south.y - 87, { slot: unit.worker, flying: false }))
    region.advance()
    const after = city.snapshot()
    const y = after.count ? after.data[1] : other.snapshot().data[1] + south.y
    assert.ok(Math.abs(y) < 86.5)
    assert.equal(after.hp[0], before.hp[0])
  }
})

test('a civilian clears the threshold before closure and workers repair only safe, reachable surviving sections', () => {
  const town = walledTown()
  const cityWall = { ...town.cityWall, gateMaxHp: 8 }
  const main = cityWall.gates[0]
  const walls = citySections(cityWall)
  const { x, y } = walls[main]
  const street = { a: { x: x - 24, y: y - 18 }, b: { x: x + 24, y: y + 18 }, kind: 'main', surface: 'paving', radius: 13 }
  const terrain = { cells: Array(town.width * town.height / 144).fill(ground.grass), trail: [], streets: [street] }
  const battle = createHorde({ ...town, fort: undefined, cityWall, terrain }, 1, unitCatalogs.humans)
  battle.select(unit.archer)
  assert.ok(battle.spawn({ x: x + 35, y: y + 18 }))
  assert.ok(battle.snapshot().cityWall.open[main])
  for (let i = 0; i < 12; i++) battle.advance()
  assert.equal(battle.snapshot().cityWall.open[main], false)
  const damage = (index, amount) => battle.barriers.damage(index, amount, undefined, assert.fail)
  damage(main, 4)
  damage(main + 1, 4)
  for (let i = 12; i < 120; i++) battle.advance()
  let frame = battle.snapshot()
  assert.deepEqual(frame.cityWall.hp.slice(main, main + 2), [4, 8])
  battle.erase({ x: frame.data[0], y: frame.data[1] })
  damage(main + 2, cityWall.maxHp)
  const solid = walls.filter(w => w.index !== main + 2)
  let repairing = false
  for (let i = 0; i < 600; i++) {
    battle.advance()
    const next = battle.snapshot()
    for (const [j, p] of next.civilians.entries()) {
      assert.equal(crossesCityWall(solid, frame.civilians[j], p, 3), false)
      if (p.activity === 'repair') repairing = true
    }
    frame = next
  }
  assert.ok(repairing && frame.wartime)
  assert.deepEqual(frame.cityWall.hp.slice(main, main + 3), [6, 11, 0])
})

test('residents inside the keep can reach a damaged city gate only after an inner breach', () => {
  const town = walledTown()
  const battle = createHorde(town, 1, unitCatalogs.demons)
  const main = town.cityWall.gates[0]
  const gate = citySections(town.cityWall)[main]
  const point = { x: gate.x + 35, y: gate.y + 18 }
  assert.ok(battle.spawn(point))
  battle.erase(point)
  const inner = town.fort.walls.length
  battle.barriers.damage(inner + 1 + main, 1, undefined, assert.fail)
  for (let i = 0; i < 360; i++) battle.advance()
  assert.equal(battle.snapshot().cityWall.hp[main], 1)
  battle.barriers.damage(inner, battle.snapshot().keepGate.hp, undefined, assert.fail)
  for (let i = 0; i < 480; i++) battle.advance()
  const frame = battle.snapshot()
  assert.ok(frame.wartime && frame.keepGate.breached)
  assert.equal(frame.keepGate.hp, 0)
  assert.equal(frame.cityWall.hp[main], 2)
})

test('an Imp breaches each gate separately and only unlocks the corresponding brush area', () => {
  const level = walledTown()
  const battle = createHorde(level, 1, unitCatalogs.demons)
  const [main, secondary] = level.cityWall.gates
  const gate = citySections(level.cityWall)[main]
  const street = { x: 130, y: 30 }, courtyard = { x: 65, y: 0 }
  const hint = point => brushAction(previewDefenses(level, battle.snapshot(), point.x, point.y, 3))
  const initial = battle.snapshot()
  assert.equal(initial.cityWall.open[secondary], true)
  assert.equal(initial.keepGate.open, true)
  assert.equal(battle.spawn(street), undefined)
  assert.equal(battle.spawn(gate), undefined)
  assert.ok(battle.spawn({ x: gate.x + 24, y: gate.y + 18 }))
  const alarm = battle.snapshot()
  assert.equal(alarm.cityWall.open[main], false)
  assert.equal(alarm.cityWall.open[secondary], false)
  assert.equal(alarm.keepGate.open, false)
  for (let i = 0; i < 100 && battle.snapshot().cityWall.hp[main]; i++) battle.advance()
  const breach = battle.snapshot()
  assert.equal(breach.cityWall.hp[main], 0)
  assert.equal(breach.cityWall.hp[secondary], level.cityWall.gateMaxHp)
  assert.equal(hoverChanged(breach, alarm, {}), true)
  assert.equal(hint(street), '')
  assert.ok(battle.spawn(street))
  battle.erase(street)
  assert.equal(hint(courtyard), 'Draw outside')
  assert.equal(battle.spawn(courtyard), undefined)
  for (let i = 0; i < 180 && battle.snapshot().keepGate.hp; i++) battle.advance()
  const entered = battle.snapshot()
  assert.equal(entered.keepGate.hp, 0)
  assert.equal(hint(courtyard), '')
  assert.ok(battle.spawn(courtyard))
  assert.equal(battle.spawn(level.fort.walls[0]), undefined)
  assert.equal(battle.spawn(citySections(level.cityWall)[0]), undefined)
  battle.settle()
  const captured = previewDefenses(level, battle.snapshot(), 0, 0, 3)
  assert.equal(typeof captured, 'object')
  assert.equal(brushAction(captured), '')
})

test('only siege troops can break through the stone Metropolis keep gate', () => {
  const town = walledTown()
  const fort = { ...town.fort, maxHp: 24, materials: { rampart: materialId.stone, gate: materialId.stone } }
  const ward = { split: false, gates: [0, 1, 2, 3].map(side => wardGate(false, side, 1)), material: materialId.stone, maxHp: 28 }
  const cityWall = { ...town.cityWall, profile: 3, bastion: true, ward, columns: 36, rows: 36, gates: [18, 54, 90, 126] }
  const level = { ...town, fort, cityWall, width: 1920, height: 1920 }
  for (const slot of [unit.worker, unit.engineer]) {
    const battle = createHorde(level, 1, unitCatalogs.demons)
    for (const section of citySections(cityWall)) {
      if (section.gate) battle.barriers.damage(fort.walls.length + 1 + section.index, section.maxHp, undefined, assert.fail)
    }
    battle.select(slot)
    assert.ok(battle.spawn({ x: fort.gate.x + 21, y: fort.gate.y + 21 }))
    assert.equal(battle.snapshot().keepGate.open, false)
    for (let tick = 0; tick < 75; tick++) battle.advance()
    assert.equal(battle.snapshot().keepGate.hp, slot === unit.worker ? fort.maxHp : 0)
  }
})

test('an Archer with fire arrows shoots an exposed hut before a nearer one behind the city wall', () => {
  const town = walledTown()
  const buildings = [{ x: 250, y: 0 }, { x: 336, y: 96 }].map(p => ({ ...town.buildings[0], ...p }))
  const battle = createHorde({ ...town, fort: undefined, buildings, upgrades: { 'humans.archer.fireArrows': 1 } }, 1, unitCatalogs.humans)
  battle.select(unit.archer)
  assert.ok(battle.spawn({ x: 336, y: 0 }))
  for (let i = 0; i < 60; i++) battle.advance()
  const { hp } = battle.snapshot()
  assert.equal(hp[0], buildings[0].maxHp)
  assert.ok(hp[1] < buildings[1].maxHp)
})

test('a Catapult bombards a cluster of buildings over an intact wall without hitting the wall', () => {
  const town = walledTown()
  const buildings = [0, 42].map(y => ({ ...town.buildings[0], x: 172, y }))
  const guard = settlementUnit('humans', unit.infantry)
  const level = { ...town, fort: undefined, buildings, guards: [{ creature: guard, x: 172, y: -30 }],
    unitRanks: { [unit.flier]: 2 },
    upgrades: { 'humans.flier.fragments': 1, 'humans.flier.burningShots': 1 } }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  battle.select(unit.flier)
  const position = { x: 380, y: 0 }
  assert.ok(battle.spawn(position))
  assert.ok(battle.spawn({ x: 380, y: -32 }))
  assert.ok(!battle.barriers.clearPath(position.x, position.y, buildings[0], 0))
  const initial = battle.snapshot()
  for (let i = 0; i < 60; i++) battle.advance()
  const frame = battle.snapshot()
  assert.ok(frame.hp[0] < frame.hp[1] && frame.hp[1] < initial.hp[1])
  assert.ok(frame.burning.every(ticks => ticks === 0))
  assert.equal(frame.colossi.filter(effect => effect.kind === 'pitch').length, 2)
  assert.deepEqual(frame.cityWall.hp, initial.cityWall.hp)
  const resumed = createHorde(level, 2, unitCatalogs.humans)
  resumed.restore(structuredClone(battle.save()))
  for (let i = 0; i < 12; i++) resumed.advance()
  assert.equal(resumed.snapshot().guards[0].hp, frame.guards[0].hp - 20)
})

test('troops speed up exactly within the rounded edges of roads and footpaths', () => {
  const width = 60, height = 36
  const terrain = { cells: Array(width * height / 144).fill(ground.grass),
    trail: [{ x: -29.2, y: -8.5 }, { x: 1.5, y: 0 }], paths: [{ x: 17.6, y: 0 }, { x: 30, y: 18 }] }
  const level = { width, height, terrain }
  const road = trailDistances(level)
  const path = roadDistances(terrain.paths, width, height, pathWidth)
  const { pace } = navigation(level, () => true, () => true)
  for (let y = -height / 2 - .25; y <= height / 2 + 1; y++) {
    for (let x = -width / 2 - .25; x <= width / 2 + 1; x++) {
      const fast = road(x, y) <= trailWidth || path(x, y) <= pathWidth
      assert.equal(pace(x, y), fast ? 1.4 : 1, `at ${x}, ${y}`)
    }
  }
})

test('a shared detour reaches farther troops but only bodies that fit through the gap', () => {
  const cells = Array(19 * 11).fill(ground.grass)
  for (let row = 0; row < 11; row++) if (row !== 3) cells[row * 19 + 9] = ground.mountain
  const level = { width: 228, height: 132, terrain: { cells, trail: [] } }
  const nav = navigation(level, assert.fail, assert.fail)
  const detour = (x, size) => nav.reachableApproach(x, 0, { x: 48, y: 0 }, size)
  assert.ok(detour(-24, 4).y < 0)
  const far = detour(-96, 4)
  assert.ok(far.x > -96 && far.y < 0)
  assert.equal(detour(-96, 7), undefined)
  assert.deepEqual(detour(-96, 6), far)
})

test('siege troops target and breach each of four detached yards independently', () => {
  const town = walledTown()
  const yards = [{ x: 660, y: 0 }, { x: -660, y: 0 }, { x: 0, y: 660 }, { x: 0, y: -660 }].map(center => ({
    ...town.cityWall, center, profile: 3, columns: 5, rows: 5, cuts: [0, 0, 0, 0], gates: [2, 12], material: materialId.wood,
  }))
  const cityWall = { ...town.cityWall, profile: 3, outwork: yards[0], additionalOutworks: yards.slice(1) }
  const level = resolveBattleInput({ ...town, fort: undefined, width: 1800, height: 1800, cityWall }, [unit.worker])
  const bodies = { grid: createGrid(), units: new Float32Array(), guards: [] }
  const barriers = defenses.createBarriers(level, point => routes.invalidate(undefined, point), () => bodies)
  const nav = navigation(level, (x, y, size) => !barriers.blocked(x, y, size), (p, x, y) => barriers.clearPath(x, y, p, 0))
  const routes = defenses.createDefenseRoutes(level, level.buildings.map(b => b.maxHp), barriers, nav)
  barriers.updateGates(true)
  const { siege } = routes
  const { body, powers } = level.unitSpecs.player[unit.worker]
  const target = (start, goal) => siege.sectionAhead(start.x, start.y, goal, body.radius, powers[0])
  let access = outside
  for (const [i, yard] of yards.entries()) {
    const { center } = yard
    const next = yards[i + 1]?.center
    const start = { x: center.x * .7, y: center.y * .7 }
    const index = target(start, center)
    assert.equal(barriers.sections[index].zones, outside | outworkZone(i))
    if (next) assert.equal(barriers.sections[target(center, next)].zones, outside | outworkZone(i))
    const side = barriers.sections.findIndex(w => !w.gate && w.zones === (outside | outworkZone(i)))
    assert.equal(barriers.targets[side].wall.resistance, 'wood')
    assert.ok(siege.wallApproach(index, start.x, start.y, body.radius, powers[0]))
    assert.ok(barriers.protectedArea(center.x, center.y, 3))
    barriers.damage(index, 1000, undefined, assert.fail)
    access |= outworkZone(i)
    assert.equal(barriers.snapshot().cityWall.access, access)
    assert.equal(barriers.breached.city, false)
    assert.equal(barriers.protectedArea(center.x, center.y, 3), false)
    assert.equal(target(start, center), -1)
    if (next) assert.equal(barriers.sections[target(center, next)].zones, outside | outworkZone(i + 1))
  }
})

test('a shared wall approach keeps its detour until the end of a multi-building demolition tick', () => {
  const town = walledTown()
  const buildings = [{ x: -240, y: -240 }, { x: 198, y: 156 }, { x: 0, y: 0 }].map(p => ({ ...town.buildings[0], ...p }))
  const level = resolveBattleInput({ ...town, fort: undefined, buildings }, [unit.worker])
  const hp = buildings.map(b => b.maxHp)
  const bodies = { grid: createGrid(), units: new Float32Array(), guards: [] }
  const barriers = defenses.createBarriers(level, point => routes.invalidate(undefined, point), () => bodies)
  const nav = navigation(level, (x, y, size) => !barriers.blocked(x, y, size), (p, x, y) => barriers.clearPath(x, y, p, 0))
  const routes = defenses.createDefenseRoutes(level, hp, barriers, nav)
  barriers.updateGates(true)
  const { siege } = routes
  const { body, powers } = level.unitSpecs.player[unit.worker]
  const section = (x, y) => siege.sectionAhead(x, y, buildings[2], body.radius, powers[0])
  const approach = () => siege.wallApproach(section(222, 204), 222, 204, body.radius, powers[0])
  const detour = approach()
  assert.ok(detour)
  hp[0] = 0
  routes.invalidate(0)
  assert.ok(section(-180, -138) >= 0)
  hp[1] = 0
  routes.invalidate(1)
  assert.deepEqual(approach(), detour)
  routes.finishTick()
  assert.ok(approach().y < detour.y)
})

test('a cached detour through the keep gate disappears when it closes and returns when it reopens', () => {
  const town = { ...walledTown(), cityWall: undefined }
  const level = resolveBattleInput(town, [unit.worker])
  const bodies = { grid: createGrid(), units: new Float32Array(), guards: [] }
  const barriers = defenses.createBarriers(level, point => routes.invalidate(undefined, point), () => bodies)
  const nav = navigation(level, (x, y, size) => !barriers.blocked(x, y, size), (p, x, y) => barriers.clearPath(x, y, p, 0))
  const routes = defenses.createDefenseRoutes(level, level.buildings.map(b => b.maxHp), barriers, nav)
  const goal = { x: 36, y: 36 }
  const approach = () => routes.mixedApproach(-84, 90, goal, 4.5, { range: { min: 0, max: 6 } })
  assert.ok(!barriers.clearPath(-84, 90, goal, 4.5))
  const detour = approach()
  assert.ok(detour)
  barriers.updateGates(true)
  assert.equal(approach(), undefined)
  barriers.updateGates(false)
  assert.deepEqual(approach(), detour)
})

test('one observer sees nearby troops and regains sight across an opened or breached gate', () => {
  const town = walledTown()
  const { barriers } = createHorde(town, 1, unitCatalogs.demons)
  const main = town.cityWall.gates[0]
  const gate = citySections(town.cityWall)[main]
  const observer = { x: gate.x - 24, y: gate.y - 18 }
  const across = () => barriers.clearPath(gate.x + 24, gate.y + 18, observer, 0)
  barriers.updateGates(true)
  assert.ok(!across())
  assert.ok(barriers.clearPath(gate.x - 16, gate.y - 12, observer, 0))
  barriers.updateGates(false)
  assert.ok(across())
  barriers.updateGates(true)
  assert.ok(!across())
  barriers.damage(town.fort.walls.length + 1 + main, gate.maxHp, undefined, assert.fail)
  assert.ok(across())
})

test('learning Sappers mid-assault preserves damage and widens the next breach', () => {
  const level = walledTown()
  const battle = createHorde(level, 1, unitCatalogs.demons)
  const gate = citySections(level.cityWall)[level.cityWall.gates[0]]
  assert.ok(battle.spawn({ x: gate.x + 24, y: gate.y + 18 }))
  for (let i = 0; i < 280 && battle.snapshot().keepGate.hp > 1; i++) battle.advance()
  const before = battle.snapshot()
  assert.ok(before.cityWall.breached)
  assert.equal(before.keepGate.hp, 1)
  assert.deepEqual(before.recentHits, new Set([before.hp.length + level.fort.walls.length]))
  battle.equip(resolveBattleInput({ ...level, abilities: new Set(['sappers']) }, [unit.worker]), 2)
  battle.expand({ width: 960, height: 840 })
  assert.deepEqual(battle.snapshot().cityWall, before.cityWall)
  assert.deepEqual(battle.snapshot().keepGate, before.keepGate)
  for (let i = 0; i < 60 && battle.snapshot().keepGate.hp; i++) battle.advance()
  const after = battle.snapshot()
  assert.equal(after.keepGate.hp, 0)
  assert.equal(after.wallHp.filter(hp => !hp).length, 2)
})

test('peace reopens and repairs surviving gates but never replaces a destroyed section', () => {
  const level = walledTown()
  let battle = createHorde(level, 1, unitCatalogs.demons)
  const [main, secondary] = level.cityWall.gates
  const walls = citySections(level.cityWall)
  const gate = walls[secondary]
  assert.ok(battle.spawn({ x: gate.x - 24, y: gate.y - 18 }))
  for (let i = 0; i < 60 && battle.snapshot().cityWall.hp[secondary] === 2; i++) battle.advance()
  const hit = battle.snapshot()
  assert.equal(hit.cityWall.hp[secondary], 1)
  assert.deepEqual(hit.recentHits, new Set([hit.hp.length + level.fort.walls.length + 1 + secondary]))
  battle.erase(gate)
  battle.select(unit.engineer)
  const flank = walls[23]
  assert.ok(battle.spawn({ x: flank.x + 24, y: flank.y + 18 }))
  for (let i = 0; i < 100 && battle.snapshot().cityWall.hp[23]; i++) battle.advance()
  const damaged = battle.snapshot()
  assert.equal(damaged.cityWall.hp[23], 0)
  assert.ok(damaged.cityWall.hp[main])
  assert.equal(battle.count, 0)
  for (let i = 0; i < quietTicks - 1; i++) battle.advance()
  assert.equal(battle.snapshot().cityWall.open[main], false)
  const saved = structuredClone(battle.save())
  battle = createHorde(level, 2, unitCatalogs.demons)
  battle.restore(saved)
  assert.equal(battle.snapshot().cityWall.hp[23], 0)
  assert.equal(battle.snapshot().cityWall.open[main], false)
  battle.advance()
  const peace = battle.snapshot()
  assert.equal(peace.cityWall.open[main], true)
  assert.equal(peace.keepGate.open, true)
  assert.equal(peace.cityWall.hp[secondary], 1)
  for (let i = 0; i < 60; i++) battle.advance()
  const repaired = battle.snapshot()
  assert.equal(repaired.cityWall.hp[23], 0)
  assert.equal(repaired.cityWall.hp[secondary], 2)
  assert.ok(battle.spawn({ x: 130, y: 30 }))
})

test('only neighboring walls within reach of checked paths invalidate routes', () => {
  const field = { ...walledTown(), fort: undefined, cityWall: undefined }
  const level = resolveBattleInput(field, [unit.worker])
  let resets = 0
  const local = defenses.createBarriers(level, () => resets++, assert.fail)
  const town = createHorde(walledTown(), 1, unitCatalogs.demons).barriers
  const wall = town.sections.find((_, i) => town.solid(i))
  const at = x => ({ x: x - wall.x, y: -wall.y, barriers: town })
  const clear = x => local.clearPath(0, 0, { x, y: 0 }, 4.5)
  assert.ok(clear(60))
  local.connect([{ x: 0, y: 0, barriers: createHorde(field, 2, unitCatalogs.demons).barriers }, at(1000)])
  assert.equal(resets, 0)
  local.connect([at(30)])
  assert.equal(resets, 1)
  assert.ok(!clear(60))
  local.connect([at(1000)])
  assert.equal(resets, 2)
  assert.ok(clear(60))
  assert.ok(!clear(1020))
  local.connect([])
  assert.equal(resets, 3)
})

test('a neighboring army can leave an occupied gate before it shuts and use it again after a breach', () => {
  const town = { ...walledTown(), fort: undefined }
  const neighbor = { ...town, cityWall: undefined, width: 1200 }
  const sites = [{ id: 1, x: 0, y: 0 }, { id: 2, x: 450, y: 0 }]
  const encounters = new Map()
  const region = defenses.battleRegion(encounters, ({ level }) => createHorde(level, 1, unitCatalogs.demons),
    { tick: 0, changes: new Map(), ready: {} })
  const city = region.update({ sites, sessionId: 1, add: [town, neighbor].map((level, i) => ({ id: sites[i].id, level })) })
  const other = encounters.get(2)
  const [main, secondary] = town.cityWall.gates
  const gate = citySections(town.cityWall)[main]
  const x = gate.x - sites[1].x, y = gate.y
  const troop = { slot: unit.worker, flying: false }
  assert.equal(other.spawn({ x: x - 40, y }), undefined)
  assert.ok(other.arrive(x, y, troop))
  assert.ok(city.spawn({ x: gate.x + 24, y: gate.y + 18 }))
  assert.equal(city.snapshot().cityWall.open[secondary], false)
  assert.equal(city.snapshot().cityWall.open[main], true)
  for (let i = 0; i < 20 && city.snapshot().cityWall.open[main]; i++) {
    other.advance()
    city.advance()
  }
  assert.equal(city.snapshot().cityWall.open[main], false)
  assert.equal(other.count, 1)
  region.update({ sites: [sites[1]], sessionId: 1, add: [] })
  const alone = other.snapshot()
  region.frame(alone, [], [])
  assert.deepEqual(alone.departed.get(1).cityWall, city.snapshot().cityWall)
  assert.equal(region.update({ sites, sessionId: 1, add: [] }), city)
  other.erase({ x: other.snapshot().data[0], y: other.snapshot().data[1] })
  assert.equal(other.arrive(x, y, troop), false)
  for (let i = 0; i < 120 && city.snapshot().cityWall.hp[main]; i++) city.advance()
  assert.equal(city.snapshot().cityWall.hp[main], 0)
  assert.ok(other.arrive(x, y, troop))
})

// An ordinary Ram fits the gate. Exercise the widening path with an oversized chassis.
const oversizedRadius = 19
function oversizedRam(level) {
  const catalog = unitCatalogs.humans
  const bySlot = new Map(catalog.bySlot)
  const ram = bySlot.get(unit.engineer)
  bySlot.set(unit.engineer, { ...ram, body: { ...ram.body, radius: oversizedRadius } })
  return createHorde(level, 1, { ...catalog, bySlot })
}

test('an oversized Battering Ram widens a single breach before entering, keeping its entire footprint clear', () => {
  const level = walledTown()
  const battle = oversizedRam(level)
  const walls = citySections(level.cityWall)
  const main = level.cityWall.gates[0]
  const size = oversizedRadius
  let position = { x: walls[main].x + 24, y: walls[main].y + 18 }
  battle.select(unit.engineer)
  assert.ok(battle.spawn(position))
  let frame = battle.snapshot()
  for (let i = 0; i < 400 && frame.hp[0] === level.buildings[0].maxHp; i++) {
    battle.advance()
    const previous = position
    frame = battle.snapshot()
    position = { x: frame.data[0], y: frame.data[1] }
    assert.equal(crossesCityWall(walls.filter(w => frame.cityWall.hp[w.index]), previous, position, size), false)
  }
  assert.equal(frame.cityWall.hp[main], 0)
  assert.ok(!frame.cityWall.hp[main - 1] || !frame.cityWall.hp[main + 1])
  assert.ok(insideCity(level.cityWall, position.x, position.y, size))
  assert.ok(frame.hp[0] < level.buildings[0].maxHp)
})

test('an oversized Battering Ram breaches the flared side of either full-moat bridge and reaches the keep without Sappers', () => {
  const town = walledTown()
  const keep = town.buildings[0]
  const size = oversizedRadius
  for (const offset of [-36, 36]) {
    const fort = { ...enclose(keep, 0, offset, 60), moat: 'full' }
    const moat = moatGeometry(fort, keep)
    const geometry = fortGeometry(fort)
    const gate = { ...fort.gate, vertical: offset > 0 }
    const battle = oversizedRam({ ...town, cityWall: undefined, fort })
    battle.select(unit.engineer)
    let position = { x: gate.x, y: moat.bridge.bottom + 36 }
    assert.ok(battle.spawn(position))
    let frame = battle.snapshot()
    assert.equal(frame.keepGate.open, false)
    for (let i = 0; i < 400 && frame.hp[0] === keep.maxHp; i++) {
      const prior = frame, previous = position
      battle.advance()
      frame = battle.snapshot()
      position = { x: frame.data[0], y: frame.data[1] }
      assert.equal(crossesWater(moat, previous.x, previous.y, position.x, position.y, size), false)
      const crosses = wall => crossesWall(wall, previous, position, size, geometry)
      if (prior.keepGate.hp) {
        assert.equal(crosses(gate), false)
        assert.ok(frame.wallHp.every(hp => hp === fort.maxHp))
      }
      assert.equal(fort.walls.some((wall, j) => prior.wallHp[j] && crosses(wall)), false)
    }
    assert.equal(frame.keepGate.hp, 0)
    const broken = fort.walls.filter((_, i) => !frame.wallHp[i])
    assert.deepEqual(broken, [{ x: gate.x - Math.sign(offset) * 24, y: gate.y + 24, vertical: gate.vertical }])
    const local = fortPoint(keep, position.x, position.y, geometry)
    assert.ok(Math.max(Math.abs(local.x - keep.x), Math.abs(local.y - keep.y)) < geometry.extent)
    assert.ok(frame.hp[0] < keep.maxHp)
  }
})

function barracks() {
  const creature = settlementUnit('humans', unit.infantry)
  return { ...hutBattle(), number: 8, terrain: undefined, buildings: [],
    towers: [{ kind: 'barracks', x: 0, y: 0, maxHp: 1 }],
    guards: [{ creature, x: 0, y: 90, reserveFor: 0 }] }
}

test('reloading preserves seven deployed recruits and the countdown to the eighth', () => {
  const level = barracks()
  const battle = createHorde(level, 1)
  const point = { x: -75, y: 0 }
  assert.ok(battle.spawn(point))
  battle.erase(point)
  const duration = battle.snapshot().training[0]
  for (let i = 0; i < duration * 8 - 1; i++) battle.advance()
  const before = battle.snapshot()
  assert.equal(before.training[0], 1)
  assert.equal(livingGuardCount(before), 7)
  const restored = createHorde(level, 2)
  restored.restore(structuredClone(battle.save()))
  assert.deepEqual(restored.snapshot().guards, before.guards)
  battle.advance()
  restored.advance()
  const after = restored.snapshot()
  assert.equal(livingGuardCount(after), 8)
  assert.deepEqual(after.guards, battle.snapshot().guards)
  assert.deepEqual(after.civilians, battle.snapshot().civilians)
  assert.equal(after.training[0], duration)
})

test('idle and repairing residents yield when a recruit deploys on their street', () => {
  const level = barracks()
  level.seed = 16
  level.towers[0].maxHp = 100
  const { radius } = level.guards[0].creature.body
  const door = recruitDoor(level.race, level.towers[0], radius)
  level.guards[0].y = door.y
  level.terrain = streetTerrain(level, [[-20, door.y, 20, door.y]])
  const battle = createHorde(level, 1)
  const point = { x: 0, y: -40 }
  assert.ok(battle.spawn(point))
  const duration = battle.snapshot().training[0]
  for (let i = 0; i < 30; i++) battle.advance()
  battle.erase(point)
  for (let i = 30; i < duration - 1; i++) battle.advance()
  const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y)
  const clearance = radius + 3
  const before = battle.snapshot()
  const occupants = [...before.civilians.entries()].filter(([, p]) => distance(p, door) < clearance)
  assert.deepEqual(occupants.map(([, p]) => p.activity).sort(), ['idle', 'repair'])
  battle.advance()
  const deployment = battle.snapshot()
  assert.equal(deployment.guards[0].spawnedAt, duration)
  assert.equal(distance(deployment.guards[0], door), 0)
  for (const [i, resident] of occupants) {
    const moved = deployment.civilians[i]
    assert.equal(moved.activity, 'flee')
    assert.ok(distance(moved, door) > distance(resident, door))
  }
  let frame = deployment
  for (let i = 0; i < 7; i++) {
    assert.ok(!frame.civilians.some(p => p.activity === 'repair' && distance(p, frame.guards[0]) < clearance))
    battle.advance()
    frame = battle.snapshot()
  }
  assert.equal(frame.guards.length, 1)
  const [soldier] = frame.guards
  assert.ok(soldier.hp > 0)
  assert.equal(soldier.spawnedAt, duration)
  assert.ok(distance(soldier, door) >= clearance)
  assert.ok(frame.civilians.every(p => distance(p, soldier) >= clearance))
})

function livingGuardCount(frame) {
  return frame.guards.filter(guard => guard.hp > 0).length
}

test('only local hostilities mobilize a settlement, and peace dismisses recruits without kills', () => {
  const level = barracks()
  level.guards.push({ creature: settlementUnit('humans', unit.worker), x: 250, y: 0 })
  const input = resolveCatalogBattle(level, unitCatalogs.humans, [unit.worker, unit.infantry])
  const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} }
  const encounters = new Map()
  const region = defenses.battleRegion(encounters, () => createBattleHorde(input, 1, defenses, summons), summons)
  const site = { id: 1, x: 0, y: 0 }
  const area = { sites: [site], add: [{ id: 1, level: input, captured: false }], sessionId: 1 }
  const battle = region.update(area)
  const saves = defenses.battleSaves(defenses, encounters, summons)
  saves.resume(site.id, battle)
  const advance = ticks => {
    for (let i = 0; i < ticks; i++) region.advance()
  }
  const training = input.towerRules[0].recruitTicks
  advance(training + 1)
  assert.equal(battle.spawn(site), undefined)
  assert.equal(battle.arrive(0, 0, { slot: unit.infantry, flying: false }), false)
  const quiet = battle.snapshot()
  assert.deepEqual(saves.attempts, [])
  assert.equal(quiet.wartime, false)
  assert.equal(quiet.training[0], 0)
  assert.equal(quiet.guards[0].hp, 0)
  assert.equal(battle.touched, false)

  const point = { x: -75, y: 0 }
  assert.deepEqual(region.join([{ ...point, slot: unit.infantry, id: 42 }]), [42])
  battle.erase(point)
  const alarm = battle.snapshot()
  assert.equal(alarm.wartime, true)
  assert.equal(alarm.warChangedAt, alarm.tick)
  assert.equal(alarm.training[0], training)
  region.update({ ...area, sites: [], add: [] })
  advance(quietTicks)
  assert.equal(region.update(area), battle)
  assert.equal(battle.snapshot().tick, alarm.tick)
  advance(quietTicks - 1)
  const deployed = battle.snapshot()
  assert.equal(deployed.guards[0].spawnedAt, alarm.tick + training)
  assert.ok(deployed.guards[0].hp)
  assert.ok(deployed.training[0] > 0 || deployed.training[0] === -1)
  assert.ok(livingGuardCount(deployed) > 7)
  assert.ok(battle.spawn(point))
  battle.erase(point)
  advance(quietTicks - 1)
  assert.equal(battle.wartime, true)
  assert.equal(battle.warChangedAt, alarm.tick)
  assert.equal(battle.snapshot().guards[0].spawnedAt, deployed.guards[0].spawnedAt)
  advance(1)
  const peace = battle.snapshot()
  assert.equal(peace.wartime, false)
  assert.equal(peace.warChangedAt, peace.tick)
  assert.equal(peace.guards.length, level.guards.length)
  assert.deepEqual(peace.guards[0], quiet.guards[0])
  assert.equal(peace.guards[1].hp, quiet.guards[1].hp)
  assert.equal(peace.training[0], 0)
  assert.deepEqual(saves.attempts.splice(0), [{ site: 1, outcome: 'started' }, { site: 1, outcome: 'retreat' }])
  assert.equal(peace.deaths.length, 0)
  assert.ok(![...summons.changes.keys()].some(key => key.startsWith('killed:')))
  assert.ok(hoverChanged(peace, deployed, { reserve: 0 }))
  const neighbor = frame => ({ ...quiet, neighbors: [{ id: 2, frame }] })
  assert.ok(hoverChanged(neighbor(peace), neighbor(deployed), { district: 2 }))
  assert.ok(hoverChanged(neighbor({ ...deployed, hp: [0] }), neighbor(deployed), { district: 2, reserve: 0 }))
  assert.match(previewDefenses(level, peace, 0, 0, 4).action, /idle/)
  assert.ok(battle.spawn(point))
  assert.equal(battle.snapshot().training[0], training)
  battle.settle()
  advance(quietTicks)
  assert.equal(battle.wartime, false)
  assert.ok(isVictory(battle.snapshot()))
  assert.deepEqual(saves.attempts, [{ site: 1, outcome: 'started' }])
})

test('a blocked producer waits for space while its neighbor trains successive waves', () => {
  const level = barracks()
  level.towers.push({ ...level.towers[0], x: 200 })
  level.guards.push({ creature: settlementUnit('humans', unit.archer), x: 200, y: 90, reserveFor: 1 })
  const battle = createHorde(level, 1)
  const { radius } = level.guards[0].creature.body
  const exit = recruitDoor(level.race, level.towers[0], radius)
  const point = { x: -75, y: 0 }
  assert.ok(battle.spawn(point))
  battle.erase(point)
  const duration = battle.snapshot().training[0]
  for (let i = 1; i < duration; i++) battle.advance()
  assert.ok(battle.spawn(exit))
  battle.advance()
  const blocked = battle.snapshot()
  assert.deepEqual(blocked.training, [-1, duration])
  assert.equal(blocked.guards[0].hp, 0)
  assert.ok(blocked.guards[1].hp)
  battle.erase(exit)
  battle.advance()
  const first = battle.snapshot()
  assert.deepEqual(first.training, [duration, duration - 1])
  assert.equal(battle.spawn(exit), undefined)
  for (let i = 0; i < duration; i++) battle.advance()
  const second = battle.snapshot()
  assert.deepEqual(second.training, first.training)
  assert.equal(livingGuardCount(second), 4)
  assert.ok(hoverChanged(second, first, { reserve: 0 }))
  assert.match(previewDefenses(level, second, 0, 0, 4).action, /s left · 2 deployed/)
  for (const [i, recruit] of second.guards.entries()) {
    if (i < level.guards.length || !recruit.hp) continue
    const post = recruit.template
    assert.equal(recruit.spawnedAt, first.guards[post].spawnedAt + duration)
    assert.equal(second.unitSpecs.settlement[i].id, level.guards[post].creature.id)
    assert.ok(Math.hypot(recruit.x - second.guards[post].x, recruit.y - second.guards[post].y) >= 2 * radius)
    assert.match(previewDefenses(level, second, recruit.x, recruit.y, 4), /Draw nearby/)
    assert.equal(battle.spawn(recruit), undefined)
  }
})

test('a neighboring army entering a recruit exit blocks deployment in either district order', () => {
  const town = barracks()
  const { radius } = town.guards[0].creature.body
  const door = recruitDoor(town.race, town.towers[0], radius)
  const contact = radius + unitCatalogs.humans.bySlot.get(unit.engineer).body.radius
  const home = { id: 1, x: 120, y: -70 }, east = { id: 2, x: home.x + 300, y: home.y + door.y }
  for (const sites of [[home, east], [east, home]]) {
    const encounters = new Map()
    const region = defenses.battleRegion(encounters, ({ level }) => createHorde(level, 1),
      { tick: 1, changes: new Map(), ready: {} })
    const city = region.update({ sites: [home], sessionId: 1, add: [{ id: home.id, level: town }] })
    const point = { x: -75, y: 0 }
    assert.ok(city.spawn(point))
    city.erase(point)
    const duration = city.snapshot().training[0]
    for (let i = 1; i < duration; i++) region.advance()
    region.update({ sites, sessionId: 1, add: [{ id: east.id, level: barracks() }] })
    const other = encounters.get(east.id)
    const x = home.x + door.x - east.x
    assert.ok(other.arrive(x - contact, 0, { slot: unit.engineer, flying: false }))
    region.advance()
    const [px, py] = other.snapshot().data
    assert.ok(Math.hypot(px - x, py) < contact)
    assert.equal(city.snapshot().training[0], -1)
    assert.equal(city.snapshot().guards[0].hp, 0)
    other.erase({ x: px, y: py })
    region.advance()
    const deployed = city.snapshot()
    assert.equal(deployed.guards[0].spawnedAt, duration + 1)
    assert.equal(deployed.guards.length, 1)
    assert.equal(deployed.training[0], duration)
  }
})

test('recruits return to separate posts when pursuit starts before or at the second deployment', () => {
  const level = barracks()
  const [home] = level.guards
  const diameter = 2 * home.creature.body.radius
  for (const lead of [12, 0]) {
    const battle = createHorde(level, 1)
    const alarm = { x: -75, y: 0 }
    assert.ok(battle.spawn(alarm))
    battle.erase(alarm)
    const duration = battle.snapshot().training[0]
    for (let i = 0; i < 2 * duration - lead; i++) battle.advance()
    assert.ok(battle.spawn({ x: 80, y: home.y }))
    for (let i = 0; i < 12; i++) battle.advance()
    const { guards, data } = battle.snapshot()
    assert.equal(guards[1].spawnedAt, 2 * duration)
    assert.ok(guards[0].x > diameter)
    if (!lead) assert.ok(guards[1].x > diameter)
    battle.erase({ x: data[0], y: data[1] })
    assert.equal(battle.snapshot().count, 0)

    for (let i = 0; i < 90; i++) battle.advance()
    for (let i = 0; i < 30; i++) {
      battle.advance()
      const [first, second] = battle.snapshot().guards
      assert.equal(Math.hypot(first.x - home.x, first.y - home.y), 0)
      const separation = Math.hypot(second.x - first.x, second.y - first.y)
      assert.ok(separation >= diameter && separation <= 2 * diameter)
      assert.equal(second.runPhase, -1)
    }
  }
})

test('a later wave reuses a fallen recruit’s slot without restarting training or replacing survivors', () => {
  const level = { ...barracks(), spells: new Set(['giantsFist']) }
  const battle = createHorde(level, 1)
  const point = { x: -75, y: 0 }
  assert.ok(battle.spawn(point))
  battle.erase(point)
  const duration = battle.snapshot().training[0]
  for (let i = 0; i < 7 * duration; i++) battle.advance()
  const wave = battle.snapshot()
  const slot = wave.guards.findIndex(g => g.spawnedAt === wave.tick)
  assert.ok(slot >= 0)
  assert.ok(battle.cast('giantsFist', wave.guards[slot]))
  let loss = wave
  while (!loss.deaths.length && loss.tick < 8 * duration) {
    battle.advance()
    loss = battle.snapshot()
  }
  assert.deepEqual([...loss.deathUnits], [slot])
  assert.equal(livingGuardCount(loss), 6)
  assert.equal(loss.training[0], 8 * duration - loss.tick)
  for (let i = 0; i < loss.training[0]; i++) battle.advance()
  const next = battle.snapshot()
  assert.equal(next.guards[slot].spawnedAt, 8 * duration)
  assert.equal(next.guards[slot].hp, level.guards[0].creature.body.maxHp)
  assert.equal(next.guards[slot].hurtUntil, undefined)
  for (const [i, survivor] of loss.guards.entries()) {
    if (survivor.hp) assert.equal(next.guards[i].spawnedAt, survivor.spawnedAt)
  }
  assert.equal(next.training[0], duration)
})

test('a guard raises the alarm when the edge of a ram enters its watch radius', () => {
  const creature = settlementUnit('humans', unit.infantry)
  const level = { ...hutBattle(), terrain: undefined, width: 1200, height: 800,
    guards: [{ creature, x: 220, y: 0 }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  battle.select(unit.engineer)
  assert.ok(battle.spawn({ x: 343, y: 0 }))
  assert.equal(battle.wartime, true)
})

test('a melee guard leaves its post to fight an attacker damaging a distant hut', () => {
  const level = hutBattle()
  const hut = { ...level.buildings[0], garrison: undefined }
  const guard = { creature: settlementUnit('humans', unit.infantry), x: 300, y: 0 }
  const battle = createHorde({ ...level, terrain: undefined, buildings: [hut], guards: [guard] }, 1)
  battle.select(unit.infantry)
  assert.ok(battle.spawn({ x: 50, y: 0 }))
  assert.equal(battle.wartime, true)
  for (let i = 0; i < 260 && !battle.snapshot().wounded?.length; i++) battle.advance()
  const frame = battle.snapshot()
  assert.ok(frame.hp[0] < hut.maxHp)
  assert.ok(frame.guards[0].x < 100)
  assert.equal(frame.wounded?.length, 1)
})

test('a distant approach triggers the alarm only on reaching the local defense range', () => {
  const level = hutBattle()
  const battle = createHorde({ ...level, terrain: undefined, roaming: true }, 1)
  const range = 28 + 96
  assert.ok(battle.spawn({ x: range + 40, y: 0 }))
  assert.equal(battle.wartime, false)
  for (let i = 0; i < 80 && !battle.wartime; i++) {
    assert.ok(battle.snapshot().data[0] > range)
    battle.advance()
  }
  assert.equal(battle.wartime, true)
  assert.ok(battle.snapshot().data[0] <= range)
})

test('deployed waves prevent capture until peace after the producer falls', () => {
  const level = barracks()
  const battle = createHorde(level, 1)
  const attempts = []
  battle.observeAttempts(outcome => attempts.push(outcome))
  const point = { x: -36, y: 0 }
  assert.ok(battle.spawn(point))
  battle.erase(point)
  const training = battle.snapshot().training[0]
  for (let i = 0; i < 2 * training; i++) battle.advance()
  assert.ok(battle.spawn(point))
  for (let i = 0; i < 15; i++) battle.advance()
  battle.erase(point)
  assert.deepEqual(battle.snapshot().hp, [0])
  assert.equal(battle.snapshot().training[0], 0)
  for (let i = 0; i < training; i++) battle.advance()
  assert.equal(livingGuardCount(battle.snapshot()), 2)
  assert.equal(battle.cleared, false)
  for (let i = training; i < quietTicks; i++) battle.advance()
  assert.equal(battle.cleared, true)
  assert.deepEqual(attempts, ['started'])
  assert.ok(isVictory(battle.snapshot()))
})

test('arrows show zero on a hut before any separate fire damage', () => {
  const level = hutBattle()
  const hut = { ...level.buildings[0], garrison: undefined }
  for (const flaming of [false, true]) {
    const upgrades = { 'humans.archer.fireArrows': Number(flaming) }
    const battle = createHorde({ ...level, terrain: undefined, buildings: [hut], upgrades }, 1, unitCatalogs.humans)
    battle.select(unit.archer)
    battle.spawn({ x: 100, y: 0 })
    for (let i = 0; i < 30 && !battle.snapshot().arrows.length; i++) battle.advance()
    const { tick, arrows: [shot], recentHits } = battle.snapshot()
    assert.equal(recentHits, undefined)
    for (let i = tick; i < shot.impact; i++) battle.advance()
    const hit = battle.snapshot()
    assert.deepEqual(hit.impacts.arrowWood, [shot.toX, shot.toY])
    assert.deepEqual(hit.recentHits, new Set([0]))
    const bars = []
    drawHealth(hit, projectSites({ ...level, buildings: [hut] }, { cx: 0, cy: 0 }), [], bars, undefined, 1)
    assert.deepEqual(bars.map(bar => [bar.material, bar.fraction]), [['wood', 1]])
    assert.deepEqual(hit.damage.map(d => [d.kind, d.amount, d.tick]), [['arrow', 0, shot.impact]])
    assert.equal(hit.hp[0], hut.maxHp)
    assert.equal(hit.hits, 0)
    assert.equal(hit.deflections.length, flaming ? 0 : 1)
    if (!flaming) {
      for (let i = 0; i < healthBarTicks && !battle.snapshot().arrows.length; i++) battle.advance()
      const { tick, arrows: [next] } = battle.snapshot()
      battle.recallAll()
      for (let i = tick; i < next.impact + healthBarTicks - 1; i++) battle.advance()
      assert.deepEqual(battle.snapshot().recentHits, new Set([0]))
      battle.advance()
      assert.equal(battle.snapshot().recentHits, undefined)
      continue
    }
    for (let i = 0; i < 30 && battle.snapshot().hp[0] === hut.maxHp; i++) battle.advance()
    const burned = battle.snapshot()
    assert.ok(burned.hp[0] < hut.maxHp)
    assert.deepEqual(burned.damage.filter(d => d.kind === 'fire').map(d => d.amount), [hut.maxHp - burned.hp[0]])
  }
})

test('a protective dome intercepts an incoming bolt without hurting the troop', () => {
  const post = { x: 0, y: 0, maxHp: 1800, garrison: { range: 220, shots: 1, reloadTicks: 30 } }
  const battle = createHorde({ ...hutBattle(), terrain: undefined, buildings: [post],
    spells: new Set(['protectiveDome']) }, 1, unitCatalogs.humans)
  const point = { x: 150, y: 0 }
  battle.spawn(point)
  battle.advance()
  const [shot] = battle.snapshot().bolts
  assert.ok(battle.cast('protectiveDome', point))
  for (let tick = 1; tick < shot.impact; tick++) battle.advance()
  const hit = battle.snapshot()
  assert.equal(hit.bolts.length, 0)
  assert.equal(hit.damage.length, 0)
  assert.equal(hit.casualties, 0)
})

test('fire after a retreat delays peace and only surviving buildings recover gradually', () => {
  const level = hutBattle()
  const hut = { ...level.buildings[0], maxHp: 128, garrison: undefined }
  const battle = createHorde({ ...level, terrain: undefined, upgrades: { 'humans.archer.fireArrows': 1 },
    buildings: [hut, { ...hut, x: -240, maxHp: 1 }] }, 1, unitCatalogs.humans)
  battle.select(unit.archer)
  const positions = [{ x: 100, y: 0 }, { x: -140, y: 0 }]
  for (const point of positions) assert.ok(battle.spawn(point))
  for (let i = 0; i < 20 && battle.snapshot().arrows.length < 2; i++) battle.advance()
  for (const point of positions) battle.erase(point)
  assert.equal(battle.count, 0)
  for (let i = 0; i < 20; i++) battle.advance()
  const burning = battle.snapshot().burning[0]
  assert.ok(burning > 0)
  for (let i = 0; i < burning; i++) battle.advance()
  const damaged = battle.snapshot()
  assert.ok(damaged.hp[0] < hut.maxHp)
  assert.equal(damaged.hp[1], 0)
  for (let i = 0; i < quietTicks - 1; i++) battle.advance()
  assert.equal(battle.wartime, true)
  battle.advance()
  assert.equal(battle.wartime, false)
  const peace = battle.snapshot()
  assert.equal(peace.hp[0], damaged.hp[0] + damaged.repairBudget[0])
  assert.equal(peace.repairBudget[0], 0)
  for (let i = 0; i < 60; i++) battle.advance()
  const repaired = battle.snapshot()
  assert.ok(repaired.hp[0] > peace.hp[0] && repaired.hp[0] < hut.maxHp)
  assert.equal(repaired.hp[1], 0)
  assert.deepEqual(repaired.repairBudget, peace.repairBudget)
})

function simulationWorker(t) {
  const url = new URL('../src/simulation/worker.ts', import.meta.url)
  const bridge = `
    import { parentPort } from 'node:worker_threads'
    globalThis.self = globalThis
    globalThis.postMessage = (message, options) => parentPort.postMessage(message, options?.transfer)
    let tick
    globalThis.setInterval = callback => { tick = callback }
    await import('${url}')
    parentPort.on('message', data => {
      if (data.type === 'tick') tick()
      else self.onmessage({ data })
    })
  `
  const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(bridge)))
  t.after(() => worker.terminate())
  const messages = on(worker, 'message')
  const next = async () => (await messages.next()).value[0]
  function recycle({ data: { buffer } }) {
    worker.postMessage({ type: 'recycle', buffer }, [buffer])
    assert.equal(buffer.byteLength, 0)
  }
  return { worker, next, recycle }
}

test('one brush combines worker placements and delayed country replies, then resets refusal flags', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const peasant = armySlot('humans', unit.worker), judge = armySlot('humans', unit.legendary)
  const roster = [peasant, judge]
  const level = resolveBattleInput({ ...hutBattle(), terrain: undefined, roster }, roster)
  worker.postMessage({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  worker.postMessage({ type: 'load', site: 1, sessionId: 1, level, paused: false })
  recycle(await next())
  worker.postMessage({ type: 'select', tool: judge })
  const results = []
  const metrics = createGameMetrics((event, properties) => results.push([event, properties]), assert.fail)
  function start() {
    const complete = Promise.withResolvers()
    const draw = measureBrush({ generation: 0, brush(value) { metrics.brush(value); complete.resolve() } })
    return { draw, async end() {
      const reply = draw.end()
      worker.postMessage({ type: 'brush-result', reply }, [reply])
      await complete.promise
    } }
  }
  const first = start()
  const country = createStrays(assert.fail, () => false, assert.fail, () => {}, worldGrid(42, 4))
  const ground = Promise.withResolvers()
  country.equip(roster[0])
  country.connect({ openGround: () => ground.promise })
  for (const type of ['down', 'up']) country.sample({ type, x: 2000, y: 0 }, peasant, first.draw)
  for (const x of [-200, -100]) {
    worker.postMessage({ type: 'down', x, y: 120 })
    worker.postMessage({ type: 'stop' })
    recycle(await next())
  }
  const pending = first.end()
  const second = start()
  worker.postMessage({ type: 'recallAll' })
  worker.postMessage({ type: 'down', x: -180, y: 120 })
  worker.postMessage({ type: 'stop' })
  worker.postMessage({ type: 'select', tool: peasant })
  worker.postMessage({ type: 'wizard', point: { x: 8000, y: 0 }, vulnerable: false })
  worker.postMessage({ type: 'down', x: -180, y: 120 })
  worker.postMessage({ type: 'stop' })
  await second.end()
  assert.equal(second.draw.result.range, true)
  assert.equal(second.draw.result.cap, false)
  ground.resolve(true)
  await pending
  metrics.flush()
  assert.deepEqual(results, [['brush_totals', { attempts: 2, empty: 1, summoned: 2, range: 1, cap: 1,
    cooldown: 1, durationMs: first.draw.result.durationMs + second.draw.result.durationMs }]])
})

test('open-country reservations and sleeping troops share a limit with the current district', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const slot = armySlot('humans', unit.fast)
  const roster = [armySlot('humans', unit.worker), slot]
  const level = resolveBattleInput({ ...hutBattle(), terrain: undefined, roster }, roster)
  const cap = level.unitSpecs.player[slot].summonLimit
  const send = command => worker.postMessage(command)
  const strays = createStrays(assert.fail, () => false, send, assert.fail, worldGrid(42, 4))
  strays.equip(roster[0])
  strays.restore(new Float64Array([2000, 0, slot, 2000, 0, 1]))
  send({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  async function load(site) {
    send({ type: 'load', site, sessionId: site, level, paused: false })
    recycle(await next())
    send({ type: 'select', tool: slot })
  }
  async function place(x) {
    send({ type: 'down', x, y: 120 })
    send({ type: 'stop' })
    const frame = await next()
    recycle(frame)
    return frame.count
  }
  await load(1)
  assert.equal(await place(-200), 1)
  await load(2)
  async function reserve(request) {
    const { port1, port2 } = new MessageChannel()
    worker.postMessage({ type: 'summon', request, slot, reply: port2 }, [port2])
    return (await once(port1, 'message'))[0]
  }
  for (let request = 2; request < cap; request++) assert.equal(await reserve(request), true)
  assert.equal(await reserve(cap), false)
  assert.equal(await place(-160), 0)
  for (let request = 2; request < cap; request++) send({ type: 'finish-summon', request, slot, placed: request, ticks: 0 })
  assert.equal(await place(-160), 0)
  strays.recallAll()
  assert.equal(await place(-160), 1)
  assert.equal(await place(-100), 1)
})

test('replacing or recalling a pending legendary summon releases its reservation before the delayed reply', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.demons
  const roster = [catalog.opening.starter, unit.legendary]
  const level = resolveBattleInput({ ...hutBattle(), roster }, roster)
  worker.postMessage({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  worker.postMessage({ type: 'load', site: 0, sessionId: 1, level, paused: false })
  recycle(await next())
  worker.postMessage({ type: 'select', tool: unit.legendary })
  async function tryDistrict() {
    worker.postMessage({ type: 'down', x: -180, y: 48 })
    worker.postMessage({ type: 'stop' })
    const frame = await next()
    recycle(frame)
    assert.equal(frame.count, 0)
    return frame.spawnReadyAt[unit.legendary]
  }

  let delayed
  const strays = createStrays(assert.fail, () => false, command => {
    if (command.type !== 'summon') return worker.postMessage(command)
    const { port1, port2 } = new MessageChannel()
    worker.postMessage({ ...command, reply: port2 }, [port2])
    t.after(() => command.reply.close())
    delayed.resolve({ reply: command.reply, result: once(port1, 'message') })
  }, () => {}, worldGrid(42, 4))
  strays.equip(roster[0])
  const ground = Promise.withResolvers()
  strays.connect({ openGround: async ({ x }) => x === 2001 ? ground.promise : true })
  const live = () => strays.troops.filter(t => t.erased === undefined).map(t => t.slot)
  function tap(x, tool) {
    for (const type of ['down', 'up']) strays.sample({ type, x, y: 0 }, tool)
  }
  async function reserve(x, expected) {
    delayed = Promise.withResolvers()
    tap(x, unit.legendary)
    const { reply, result } = await delayed.promise
    const [ready] = await result
    assert.equal(ready, expected)
    return async () => {
      reply.postMessage(ready)
      await once(reply, 'close')
    }
  }

  const beyond = await reserve(2000, true)
  strays.setWizard({ x: 1999 - wizardRadius, y: 0 })
  strays.setWizard({ x: 2000, y: 0 })
  await beyond()
  assert.deepEqual(live(), [])
  tap(2100, unit.worker)
  const recalled = await reserve(2000, true)
  assert.deepEqual(live(), [unit.worker])
  strays.recallAll()
  await recalled()
  assert.deepEqual(live(), [])
  assert.equal(strays.troops.length, 1)
  const interrupted = await reserve(2000, true)
  strays.move(false)
  await interrupted()
  assert.equal(strays.troops.length, 0)
  strays.move(true)
  const superseded = await reserve(2000, true)
  tap(2000, unit.worker)
  const original = await reserve(2000, true)
  await superseded()
  assert.deepEqual(live(), [unit.worker])
  const competing = await reserve(2100, false)
  tap(2100, 'eraser')
  assert.equal(await tryDistrict(), undefined)
  tap(2000, 'eraser')
  tap(2001, unit.worker)
  const retry = await reserve(2000, true)
  ground.resolve(true)
  worker.postMessage({ type: 'tick' })
  recycle(await next())
  assert.deepEqual(live(), [unit.worker])
  await retry()
  assert.deepEqual(live(), [unit.legendary])
  await original()
  await competing()
  strays.setWizard({ x: 2000 - wizardRadius, y: 0 })
  tap(2001, 'eraser')
  assert.deepEqual(live(), [unit.legendary])
  tap(2000, 'eraser')
  const cooldown = catalog.bySlot.get(unit.legendary).spawnCooldownTicks
  assert.equal(await tryDistrict(), 1 + cooldown)
  assert.deepEqual(live(), [])
  assert.equal(strays.troops.length, 3)
  tap(2000, unit.worker)
  await new Promise(setImmediate)
  assert.deepEqual(live(), [unit.worker])
  strays.setWizard({ x: 1999 - wizardRadius, y: 0 })
  assert.deepEqual(live(), [])
})

async function handoffWorker(t, health, spells) {
  const { worker, next, recycle } = simulationWorker(t)
  const send = command => worker.postMessage(command)
  const roster = [armySlot('humans', unit.worker)]
  const arena = hutBattle()
  const sites = health.map((_, i) => ({ id: i + 1, x: i * 4000, y: 0, difficulty: 2 }))
  const entries = sites.map(({ id }) => {
    const buildings = arena.buildings.map(b => ({ ...b, maxHp: health[id - 1], garrison: undefined }))
    const level = resolveBattleInput({ ...arena, buildings, terrain: undefined, roster, spells }, roster)
    return { id, level: { ...level, roaming: true }, captured: false }
  })
  const visit = (ids, visible) => send({ type: 'region', visible, sites: ids.map(id => sites[id - 1]),
    add: ids.map(id => entries[id - 1]), sessionId: 7 })
  function attack(id) {
    send({ type: 'down', x: sites[id - 1].x + 55, y: 0 })
    send({ type: 'stop' })
  }
  send({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  async function blockPublication() {
    send({ type: 'tick' })
    send({ type: 'tick' })
    const first = await next()
    await next()
    await next()
    return first
  }
  function fight() {
    attack(1)
    for (let i = 0; i < 80; i++) send({ type: 'tick' })
  }
  return { worker, sites, send, next, recycle, visit, attack, level: entries[0].level, blockPublication, fight }
}

test('distant armies release their grids and Recall All preserves unfinished fights across saves', () => {
  const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} }
  const input = resolveCatalogBattle(barracks(), unitCatalogs.humans, [unit.worker, unit.infantry])
  const create = () => createBattleHorde(input, 1, defenses, summons)
  const primary = create(), fight = create(), captured = create()
  const live = new Map([[1, primary], [2, fight], [3, captured]])
  const saves = defenses.battleSaves(defenses, live, summons)
  for (const battle of [fight, captured]) {
    battle.select(unit.infantry)
    assert.ok(battle.spawn({ x: -75, y: 0 }))
  }
  captured.settle()
  fight.advance()
  saves.compact(primary, [{ battle: primary }])
  assert.deepEqual([...live.keys()], [1])
  assert.equal(saves.save().army, 2)
  assert.equal(saves.dismiss(), 2)
  assert.equal(summons.deployed[unit.infantry], 0)
  const saved = saves.save()
  assert.deepEqual(saved.sites, [2])
  assert.equal(saved.army, 0)
  assert.equal(saved.encounters.get(2).dismissed, 1)
  const conquered = create()
  saves.resume(3, conquered)
  assert.ok(conquered.cleared)
  const resumed = create()
  saves.resume(2, resumed)
  live.set(2, resumed)
  fight.recallAll()
  assert.deepEqual(saves.save().encounters.get(2), fight.save())
  for (let i = 0; i < input.towerRules[0].recruitTicks; i++) {
    resumed.advance()
    fight.advance()
  }
  assert.equal(livingGuardCount(resumed.snapshot()), 1)
  assert.deepEqual(resumed.save(), fight.save())
})

test('raising a town on sleeping ruins and upgrading it replaces the garrison but keeps the army exactly once', () => {
  const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {} }
  const create = level => createBattleHorde(resolveCatalogBattle(level, unitCatalogs.humans, [unit.worker, unit.infantry]), 1, defenses, summons)
  const primary = create(barracks()), ruins = create(barracks())
  const live = new Map([[1, primary], [2, ruins]])
  const saves = defenses.battleSaves(defenses, live, summons)
  ruins.select(unit.infantry)
  assert.ok(ruins.spawn({ x: -75, y: 0 }))
  ruins.settle()
  saves.compact(primary, [{ battle: primary }])
  const army = saves.save().encounters.get(2)
  for (const level of [1, 2]) {
    const town = { id: 2, race: 'humans', level }
    const next = create({ ...barracks(), town, guards: Array.from({ length: level }, (_, i) =>
      ({ creature: settlementUnit('humans', unit.worker), x: 80, y: i * 50 })) })
    saves.rebuild(2, next)
    live.set(2, next)
    assert.equal(next.cleared, false)
    assert.equal(livingGuardCount(next.snapshot()), level)
    assert.equal(summons.deployed[unit.infantry], 1)
    const saved = saves.save()
    assert.equal(saved.army, 1)
    const district = saved.encounters.get(2)
    assert.deepEqual(district.town, town)
    assert.deepEqual(district.health, army.health)
    assert.deepEqual(district.troopIds, army.troopIds)
    assert.deepEqual(district.hp, [1])
    assert.equal(saves.save().encounters.size, 0)
  }
  saves.compact(primary, [{ battle: primary }])
  assert.equal(saves.dismiss(), 1)
  assert.deepEqual(saves.save().sites, [])
})

test('a fresh worker restores active and sleeping armies and exports only changed districts', { timeout: 5000 }, async t => {
  const first = await handoffWorker(t, [500, 500, 500])
  first.visit([1, 2, 3])
  first.recycle(await first.next())
  for (const id of [1, 2]) {
    first.attack(id)
    const frame = await first.next()
    assert.deepEqual(frame.attempts, [{ site: id, outcome: 'started' }])
    first.recycle(frame)
  }
  first.visit([1])
  first.recycle(await first.next())
  let damaged
  for (let i = 0; i < 80; i++) {
    first.send({ type: 'tick' })
    const frame = await first.next()
    if (frame.hits) {
      damaged = frame
      break
    }
    first.recycle(frame)
  }
  assert.ok(damaged)
  first.send({ type: 'save' })
  const { state } = await first.next()
  assert.deepEqual(new Set(state.sites), new Set([1, 2]))
  assert.equal(state.army, 2)
  assert.deepEqual(state.conditions.get(1).hp, damaged.hp)

  const second = await handoffWorker(t, [500, 500, 500])
  second.send({ type: 'restore', state, captured: [] })
  second.send({ type: 'load', site: 1, sessionId: 7, level: second.level, paused: true })
  const restored = await second.next()
  assert.equal(restored.attempts, undefined)
  assert.deepEqual(new Set(restored.fighting), new Set([1, 2]))
  assert.deepEqual(new Set(restored.wars), new Set([1, 2]))
  assert.equal(restored.deployed[second.level.starter], 2)
  assert.deepEqual(restored.changes, new Map([['army', 2]]))
  assert.equal(restored.summonTick, damaged.summonTick)
  assert.equal(restored.tick, damaged.tick)
  assert.deepEqual(restored.hp, damaged.hp)
  assert.deepEqual(restored.data, damaged.data)
  second.recycle(restored)
  second.send({ type: 'save' })
  assert.equal((await second.next()).state.encounters.size, 0)
  second.send({ type: 'resume' })
  second.send({ type: 'tick' })
  second.recycle(await second.next())
  second.send({ type: 'pause' })
  second.send({ type: 'save' })
  assert.deepEqual([...(await second.next()).state.encounters.keys()], [1])
  second.send({ type: 'invalidate-save' })
  second.send({ type: 'save' })
  assert.equal((await second.next()).state.encounters.size, 2)

  second.send({ type: 'wizard', point: second.sites[0], vulnerable: false })
  const dismissed = await second.next()
  assert.deepEqual(dismissed.changes, new Map([['army', -1]]))
  second.recycle(dismissed)
  second.visit([1, 2])
  const region = await second.next()
  assert.equal(region.attempts, undefined)
  assert.equal(region.count, 1)
  assert.equal(region.neighbors[0].frame.count, 0)
  second.recycle(region)
  second.send({ type: 'restart', site: 1, sessionId: 8, level: second.level, paused: true })
  second.recycle(await second.next())
  second.send({ type: 'save' })
  assert.equal((await second.next()).state.sites.includes(1), false)
})

test('a newer capture supersedes saved defenses and Recall All keeps the restored cooldowns', { timeout: 5000 }, async t => {
  const first = await handoffWorker(t, [500, 500])
  const catalog = unitCatalogs.humans
  const judge = armySlot('humans', unit.legendary)
  const roster = [first.level.starter, judge]
  const level = resolveBattleInput({ ...hutBattle(), roster, spells: new Set(['healing']) }, roster)
  const load = { type: 'load', site: 1, sessionId: 7, level, paused: false }
  first.send(load)
  first.recycle(await first.next())
  first.send({ type: 'select', tool: judge })
  first.attack(1)
  first.recycle(await first.next())
  first.send({ type: 'cast', spell: 'healing', target: { x: 55, y: 0 } })
  first.send({ type: 'tick' })
  const healed = await first.next()
  assert.deepEqual(healed.casts, ['healing'])
  first.recycle(healed)
  first.visit([2])
  first.recycle(await first.next())
  first.attack(2)
  first.recycle(await first.next())
  first.send({ type: 'save' })
  const { state } = await first.next()
  assert.equal(state.army, 2)

  const second = await handoffWorker(t, [500, 500])
  second.send({ type: 'restore', state, captured: [1] })
  second.send({ type: 'save' })
  const dormant = (await second.next()).state
  assert.ok(dormant.encounters.get(1).cleared)
  assert.equal(dormant.conditions.size, 0)
  second.send({ ...load, captured: true, paused: true })
  const captured = await second.next()
  assert.ok(isVictory(captured))
  assert.equal(captured.count, 1)
  assert.equal(captured.captures, undefined)
  second.recycle(captured)
  second.send({ type: 'recallAll' })
  const recalled = await second.next()
  assert.deepEqual(recalled.changes, new Map([['army', -2]]))
  assert.equal(recalled.deployed[judge], 0)
  assert.equal(recalled.deployed[level.starter], 0)
  assert.equal(recalled.castAt.healing, 0)
  assert.equal(recalled.spawnReadyAt[judge], catalog.bySlot.get(unit.legendary).spawnCooldownTicks)
  second.recycle(recalled)
  second.send({ type: 'save' })
  const saved = (await second.next()).state
  assert.equal(saved.army, 0)
  assert.ok(!saved.sites.includes(1))
  second.visit([2])
  assert.equal((await second.next()).count, 0)
})

test('the wand follows an empty stroke and keeps the last cast direction until the wizard walks', () => {
  const wand = createWand()
  const idle = { x: 10, y: 20, facing: 2, frame: 0 }
  wand.cast({ x: 30, y: 28 }, 0)
  assert.equal(wand.pose(idle, 25, false, false).frame, 3)
  assert.deepEqual(wand.pose(idle, 80, false, false), { ...idle, facing: 1, frame: 10, castPhase: undefined })
  assert.equal(wand.pose(idle, 120, false, false).frame, 5)
  assert.equal(wand.pose(idle, 180, false, false).frame, 4)
  assert.equal(wand.pose(idle, 280, false, false).frame, 11)
  assert.equal(wand.pose(idle, 280, false, true).frame, 4)
  assert.equal(wand.pose(idle, 370, false, false).frame, 12)
  assert.deepEqual(wand.pose(idle, 480, false, false), { ...idle, facing: 1, frame: 0 })
  wand.cast({ x: 10, y: 30 }, 500)
  assert.equal(wand.pose(idle, 1300, true, false).frame, 11)
  wand.cast({ x: -40, y: 20 }, 1310)
  assert.equal(wand.pose(idle, 1320, true, false).facing, 8)
  assert.equal(wand.pose(idle, 1330, false, false).frame, 12)
  assert.deepEqual(wand.pose(idle, 1460, false, false), { ...idle, facing: 8, frame: 0 })
  assert.equal(wand.pose(idle, 2000, false, false).facing, 8)
  const walking = { ...idle, x: 11, facing: 0, frame: 1 }
  assert.equal(wand.pose(walking, 2100, false, false).facing, 0)
  const stopped = { ...walking, frame: 0 }
  wand.cast({ x: stopped.x, y: stopped.y }, 2200)
  assert.equal(wand.pose(stopped, 2300, false, true).facing, 0)
  assert.equal(wand.pose(stopped, 2700, false, true).facing, 0)
})

test('casting keeps the wizard in stride through turns and resumes aiming on arrival', () => {
  const wand = createWand()
  const step = { x: 0, y: 0, facing: 0, frame: 6, strideTips: strideTips[6] }
  wand.cast({ x: -40, y: 0 }, 0)
  assert.equal(wand.pose(step, 80, true, false).facing, 0)
  assert.deepEqual(wand.pose(step, 150, true, false), { ...step, castPhase: 0 })
  const turn = { ...step, facing: 4, frame: 0, strideTips: strideTips[0] }
  assert.deepEqual(wand.pose(turn, 245, true, false), { ...turn, facing: 4, castPhase: .5 })
  assert.deepEqual(wand.pose(turn, 370, true, true), turn)
  const stop = { ...turn, strideTips: undefined }
  assert.deepEqual(wand.pose(stop, 725, true, false), { ...stop, facing: 8, frame: 11, castPhase: .5 })
})

test('the wand turns through every heading without flickering at boundaries', () => {
  const wand = createWand()
  const idle = { x: 0, y: 0, facing: 2, frame: 0 }
  let time = 0
  function aim(sectors) {
    const angle = sectors * 2 * Math.PI / directions
    time += 100
    wand.cast({ x: Math.cos(angle), y: Math.sin(angle) }, time)
    return wand.pose(idle, time, true, false).facing
  }
  for (let i = 0; i < directions; i++) {
    assert.equal(aim(i), i)
    assert.equal(aim(i + .55), i)
    assert.equal(aim(i + 1), (i + 1) % directions)
    assert.equal(aim(i + .45), (i + 1) % directions)
  }
  assert.equal(wand.pose(idle, time + 480, false, false), idle)
  time += 480
  assert.equal(aim(.55), 1)
})

test('a lone wizard can draw pursuit, retreat to recover and die without losing a summoned troop', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const send = command => worker.postMessage(command)
  const origin = { x: 4000, y: -2000 }
  const move = (x, vulnerable) => send({ type: 'wizard', point: { x: origin.x + x, y: origin.y }, vulnerable })
  const arena = hutBattle()
  const level = resolveBattleInput({ ...arena, terrain: undefined,
    buildings: [{ ...arena.buildings[0], x: -250, garrison: undefined }],
    guards: [{ creature: settlementUnit('humans', unit.infantry), x: 0, y: 0 }],
  }, [unit.worker])
  send({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  move(80, false)
  send({ type: 'load', site: 1, sessionId: 1, origin, level, paused: false })
  recycle(await next())
  async function advance(ticks) {
    let frame
    for (let i = 0; i < ticks; i++) {
      send({ type: 'tick' })
      frame = await next()
      recycle(frame)
      if (frame.wizardHp === 0) break
    }
    return frame
  }
  assert.equal((await advance(60)).wartime, false)
  move(600, true)
  assert.equal((await advance(10)).wartime, false)
  move(80, true)
  const pursuit = await advance(20)
  assert.equal(pursuit.wartime, true)
  assert.ok(pursuit.guards[0].x > 20)
  assert.equal(pursuit.wizardHp, wizardMaxHp)
  const wounded = await advance(40)
  assert.ok(wounded.wizardHp > 0 && wounded.wizardHp < wizardMaxHp)
  move(600, true)
  assert.equal((await advance(30)).wizardHp, wounded.wizardHp)
  assert.ok((await advance(210)).wizardHp > wounded.wizardHp)
  move(80, true)
  const attack = level.guards[0].creature.powers[0]
  const lost = await advance(60 + Math.ceil(wizardMaxHp / attack.damage) * attack.ticks)
  assert.equal(lost.wizardHp, 0)
  assert.equal(lost.count + lost.casualties, 0)
  send({ type: 'resume' })
  send({ type: 'down', x: 120, y: 0 })
  send({ type: 'tick' })
  send({ type: 'drain' })
  assert.equal((await next()).type, 'drained')
})

test('Second Life trades a sleeping capital for the wizard and preserves its visiting army on reload', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const send = command => worker.postMessage(command)
  const abilities = new Set(['secondLife', 'phoenix', 'vitality'])
  const point = { x: 500, y: 0 }
  const origin = { x: 0, y: 0 }
  const prepare = arena => resolveBattleInput({ ...arena, abilities }, [unit.worker])
  const town = { id: 0, race: 'humans', level: 1, capital: true }
  const capital = prepare({ ...hutBattle(), terrain: undefined, town })
  const enemy = prepare({ ...hutBattle(), terrain: undefined, buildings: [{ ...hutBattle().buildings[0], x: -250, garrison: undefined }],
    guards: [{ creature: settlementUnit('humans', unit.infantry), x: 24, y: 0 }] })
  send({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  send({ type: 'load', site: 0, sessionId: 1, origin, level: capital, paused: false })
  recycle(await next())
  send({ type: 'down', x: -180, y: 0 })
  send({ type: 'stop' })
  const visiting = await next()
  assert.equal(visiting.count, 1)
  const survivor = visiting.troopIds[0]
  recycle(visiting)
  send({ type: 'region', sites: [{ id: 1, ...point }], add: [{ id: 1, level: enemy }], sessionId: 1 })
  recycle(await next())
  send({ type: 'wizard', point, hp: 1, vulnerable: true, phoenixUsed: true })
  for (let i = 0; i < 80; i++) {
    send({ type: 'tick' })
    const frame = await next()
    recycle(frame)
    if (!frame.wizardHp) break
  }
  send({ type: 'region', sites: [], add: [], sessionId: 1 })
  const lethal = await next()
  assert.equal(lethal.wizardHp, 0)
  recycle(lethal)
  send({ type: 'save' })
  assert.equal((await next()).state.wizardLife.hp, 0)
  const level = prepare(firstBattle(42, 4))
  const landing = { x: 24, y: -12 }
  send({ type: 'rebuild', origin, entry: { id: 0, level, captured: true }, troops: [], sessionId: 1, landing })
  const revived = await next()
  assert.equal(revived.wizardHp, wizardMaxHp * 2)
  assert.equal(revived.phoenixUsed, true)
  recycle(revived)
  send({ type: 'save' })
  const { state } = await next()
  assert.deepEqual(state.wizard, landing)
  assert.equal(state.wizardLife.hp, wizardMaxHp * 2)
  assert.equal(state.encounters.get(1).alarm.wartime, true)
  const ruins = createBattleHorde(level, 2, defenses, undefined, origin)
  ruins.restore(state.encounters.get(0))
  assert.ok(ruins.cleared)
  assert.equal(ruins.town, undefined)
  assert.deepEqual([...ruins.snapshot().troopIds], [survivor])
})

test('a castle and a bombard tower can each aim at and hit the wizard alone', () => {
  const castle = { ...hutBattle(), buildings: [{ x: 0, y: 0, maxHp: 100, buildingId: buildingCatalogs.humans.strongholds.keep[0].contentId }] }
  for (const arena of [castle, { ...castle, buildings: [], towers: [{ x: 0, y: 0, maxHp: 100 }] }]) {
    const level = resolveBattleInput({ ...arena, terrain: undefined }, [unit.worker])
    const wizardLife = { hp: wizardMaxHp, vulnerable: true, recoverAt: 0 }
    const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {}, wizard: { x: 90, y: 0 }, wizardLife }
    const battle = createBattleHorde(level, 1, defenses, summons)
    battle.advance()
    const { shells, bolts } = battle.snapshot()
    const [shot] = arena.towers.length ? shells : bolts
    assert.ok(shot)
    if (shells.length) summons.wizard = { x: 110, y: 0 }
    for (let tick = 1; tick < shot.impact; tick++) battle.advance()
    assert.ok(wizardLife.hp < wizardMaxHp)
    assert.equal(battle.count, 0)
  }
})

test('raising a friendly town preserves survivors and moves a wounded country troop clear of its new hut', { timeout: 5000 }, async t => {
  const { send, next, recycle, visit, attack, sites, level } = await handoffWorker(t, [500, 500])
  visit([1])
  recycle(await next())
  attack(1)
  const placed = await next()
  const survivor = placed.troopIds[0]
  recycle(placed)
  send({ type: 'settle', site: 1 })
  recycle(await next())
  visit([2])
  recycle(await next())
  send({ type: 'pause' })
  visit([])
  recycle(await next())
  const town = { id: 1, race: 'humans', level: 1 }
  const hut = { ...level.buildings[0], x: 55, y: 0 }
  const entry = { id: 1, level: { ...level, town, buildings: [hut] }, captured: false }
  const troops = [{ id: 45, slot: level.starter, x: 55, y: 0, damage: 1 }]
  send({ type: 'rebuild', origin: sites[0], entry, troops, sessionId: 7 })
  const moved = await next()
  assert.deepEqual(moved.joined, [45])
  assert.deepEqual(moved.changes, new Map([['army', 1]]))
  recycle(moved)
  send({ type: 'region', sites: [sites[0]], add: [entry], sessionId: 7 })
  const townFrame = await next()
  assert.equal(townFrame.troopIds[0], survivor)
  assert.equal(townFrame.hp[0], hut.maxHp)
  assert.equal(townFrame.count, 2)
  assert.equal(townFrame.wartime, false)
  assert.equal(townFrame.captures, undefined)
  const body = level.unitSpecs.player[level.starter].body
  for (const i of [0, stride]) {
    assert.ok(Math.hypot(townFrame.data[i] - hut.x, townFrame.data[i + 1]) >= body.radius + level.sites[0].radius)
  }
  recycle(townFrame)
  send({ type: 'save' })
  const { state } = await next()
  assert.equal(state.army, 2)
  assert.deepEqual([...state.encounters.get(1).health], [body.maxHp, body.maxHp - 1])

  // Upgrading the current camera anchor must retain the expanded approach through load.
  visit([])
  recycle(await next())
  const field = { width: level.width + 256, height: level.height + 256 }
  const grown = { ...entry.level, town: { ...town, level: 2 } }
  send({ type: 'rebuild', origin: sites[0], entry: { ...entry, level: grown, field }, troops: [], sessionId: 7 })
  recycle(await next())
  send({ type: 'load', site: 1, origin: sites[0], level: grown, paused: true, sessionId: 8 })
  recycle(await next())
  send({ type: 'save' })
  const upgraded = (await next()).state
  assert.equal(upgraded.army, 2)
  assert.equal(upgraded.encounters.get(1).width, field.width)
})

test('the wizard limits strokes and dissolves departing troops even when their district sleeps', { timeout: 5000 }, async t => {
  const { send, next, recycle, visit, sites, attack, level } = await handoffWorker(t, [500, 500], new Set(['healing']))
  const boundary = { x: sites[1].x + 55, y: 0 }
  const point = { x: boundary.x + wizardRadius, y: 0 }
  send({ type: 'wizard', point })
  send({ type: 'load', site: 2, origin: sites[1], sessionId: 7, level, paused: false })
  recycle(await next())
  function tap(x) {
    send({ type: 'down', x, y: 0 })
    send({ type: 'stop' })
  }
  tap(54)
  const rejected = await next()
  assert.equal(rejected.count, 0)
  recycle(rejected)
  tap(55)
  const placed = await next()
  assert.equal(placed.count, 1)
  recycle(placed)
  send({ type: 'select', tool: 'eraser' })
  tap(54)
  const guarded = await next()
  assert.equal(guarded.count, 1)
  recycle(guarded)
  send({ type: 'cast', spell: 'healing', target: boundary })
  send({ type: 'tick' })
  const departed = await next()
  assert.equal(departed.castAt.healing, 0)
  assert.equal(departed.count, 0)
  assert.equal(departed.erasures.length, 1)
  assert.equal(departed.erasedByBrush + departed.casualties, 0)
  assert.deepEqual(departed.changes, new Map([['army', -1]]))
  recycle(departed)
  visit([2])
  recycle(await next())
  attack(2)
  const world = await next()
  assert.equal(world.count, 1)
  recycle(world)
  visit([1])
  const other = await next()
  assert.equal(other.castAt.healing, 0)
  recycle(other)
  send({ type: 'pause' })
  send({ type: 'wizard', point: { ...point, x: point.x + 1 } })
  const dismissed = await next()
  assert.deepEqual(dismissed.changes, new Map([['army', -1]]))
  recycle(dismissed)
  visit([2])
  assert.equal((await next()).count, 0)
})

test('Recall All clears sleeping armies and lets the held brush restart at the cursor without losses or brush credit', { timeout: 5000 }, async t => {
  const { send, next, recycle, visit, attack, sites } = await handoffWorker(t, [500, 500])
  visit([1, 2])
  recycle(await next())
  attack(1)
  recycle(await next())
  visit([2])
  recycle(await next())
  const cursor = { x: sites[1].x + 55, y: 0 }
  send({ type: 'down', ...cursor })
  const original = await next()
  const id = original.troopIds[0], slot = original.data[5]
  recycle(original)
  send({ type: 'recallAll' })
  const recalled = await next()
  assert.equal(recalled.count + recalled.erasedByBrush + recalled.casualties, 0)
  assert.equal(recalled.erasures.length, 1)
  assert.deepEqual(recalled.changes, new Map([['army', -2]]))
  recycle(recalled)
  send({ type: 'tick' })
  const released = await next()
  assert.equal(released.count, 0)
  recycle(released)
  send({ type: 'down', ...cursor })
  const resumed = await next()
  assert.equal(resumed.count, 1)
  assert.deepEqual([resumed.data[0], resumed.data[1], resumed.data[5]], [55, 0, slot])
  recycle(resumed)
  send({ type: 'move', x: cursor.x + troopSpacing, y: 0 })
  send({ type: 'up', x: cursor.x + 2 * troopSpacing, y: 0 })
  send({ type: 'tick' })
  const drawn = await next()
  assert.equal(drawn.count, 3)
  assert.ok(!drawn.troopIds.includes(id))
  recycle(drawn)
  visit([1])
  const awakened = await next()
  assert.equal(awakened.count + awakened.erasedByBrush + awakened.casualties + awakened.erasures.length, 0)
  recycle(awakened)
  attack(1)
  assert.equal((await next()).count, 1)
})

test('coalesced departures keep final district damage through a skipped focus and empty region', { timeout: 5000 }, async t => {
  const { send, next, recycle, visit, attack } = await handoffWorker(t, [500, 1000, 1500])
  visit([1, 2])
  attack(1)
  attack(2)
  const previews = settlementPreviews([], () => {})
  const outstanding = [await next(), await next(), await next()]
  for (const frame of outstanding) previews.present(1, frame)
  for (let i = 0; i < 80; i++) send({ type: 'tick' })
  visit([3])
  attack(3)
  for (let i = 0; i < 80; i++) send({ type: 'tick' })
  visit([])
  recycle(outstanding[0])
  const empty = await next()
  assert.equal(empty.district, undefined)
  assert.deepEqual(empty.neighbors, [])
  previews.present(1, empty)
  assert.deepEqual(empty.hp, previews.get(1).hp)
  recycle(empty)
  visit([1, 2, 3])
  const back = await next()
  assert.equal(back.departed, undefined)
  for (const { id, frame } of [{ id: back.district, frame: back }, ...back.neighbors]) {
    assert.ok(frame.hp[0] < id * 500)
    assert.deepEqual(previews.get(id).hp, frame.hp)
    assert.ok(!('data' in empty.departed.get(id)))
  }
})

for (const hp of [500, 1]) {
  test(`an empty region draws the recreated primary after ${hp === 1 ? 'capture and Recall All' : 'damage'}`, { timeout: 5000 }, async t => {
    const { send, next, recycle, visit, blockPublication, fight } = await handoffWorker(t, [hp, 1000])
    visit([1])
    const blocked = await blockPublication()
    visit([])
    visit([1])
    fight()
    if (hp === 1) send({ type: 'recallAll' })
    visit([])
    recycle(blocked)
    const empty = await next()
    assert.equal(empty.district, undefined)
    assert.equal(empty.tick, 80)
    assert.ok(empty.hp[0] < hp)
    if (hp === 1) {
      assert.deepEqual(empty.captures, [1])
      assert.equal(empty.count, 0)
    } else assert.deepEqual(empty.hp, empty.departed.get(1).hp)
    recycle(empty)
    visit([2])
    const second = await next()
    assert.equal(second.district, 2)
    assert.equal(second.captures, undefined)
    recycle(second)
    visit([])
    const away = await next()
    assert.deepEqual(away.hp, second.hp)
    if (hp === 1) {
      visit([1])
      recycle(away)
      const back = await next()
      assert.equal(back.captures, undefined)
      assert.ok(isVictory(back))
    }
  })

  for (const id of [1, 2]) {
    test(`standalone ${hp === 1 ? 'victory' : 'damage'} survives a blocked handoff to district ${id}`, { timeout: 5000 }, async t => {
      const { send, next, recycle, visit, blockPublication, fight, level } = await handoffWorker(t, [hp, 1000])
      send({ type: 'load', sessionId: 7, site: 1, level, paused: false })
      const blocked = await blockPublication()
      fight()
      visit([id])
      recycle(blocked)
      // Queue a stale view before the main thread has received the capture.
      if (id === 2) visit([1])
      const first = await next()
      assert.equal(first.sessionId, 7)
      assert.equal(first.district, id)
      assert.deepEqual(first.captures, hp === 1 ? [1] : undefined)
      if (id === 1) assert.equal(isVictory(first), hp === 1)
      if (id === 1 || hp === 1) assert.equal(first.departed, undefined)
      else assert.ok(first.departed.get(1).hp[0] < hp)
      recycle(first)
      if (id === 1) send({ type: 'tick' })
      const back = await next()
      assert.equal(back.captures, undefined)
      assert.equal(back.departed, undefined)
      assert.ok(back.hp[0] < hp)
      assert.equal(isVictory(back), hp === 1)
      assert.equal(back.count, 1)
      if (id === 2 && hp > 1) assert.deepEqual(back.hp, first.departed.get(1).hp)
    })
  }
}

test('published and superseded standalone victories do not grant regional rewards', { timeout: 5000 }, async t => {
  const { send, next, recycle, visit, fight, level } = await handoffWorker(t, [1, 1000])
  const load = { type: 'restart', sessionId: 7, site: 1, level, paused: false }
  send(load)
  fight()
  const outstanding = [await next(), await next(), await next()]
  recycle(outstanding[0])
  const victory = await next()
  assert.ok(isVictory(victory))
  send({ type: 'pause' })
  visit([2])
  recycle(victory)
  const region = await next()
  assert.equal(region.captures, undefined)
  visit([1])
  recycle(region)
  const back = await next()
  assert.equal(back.captures, undefined)
  assert.ok(isVictory(back))
  assert.equal(back.count, 1)
  send({ ...load, sessionId: 8 })
  fight()
  send({ ...load, sessionId: 9 })
  send({ type: 'region', sessionId: 9, sites: [], add: [] })
  recycle(back)
  const fresh = await next()
  assert.equal(fresh.sessionId, 9)
  assert.equal(fresh.captures, undefined)
  assert.equal(isVictory(fresh), false)
})

for (const blocked of [false, true]) {
  test(`buying during the fifth capture preserves a ${blocked ? 'buffer-blocked' : 'posted'} sixth victory`, { timeout: 5000 }, async t => {
    const hooks = registerHooks({
      resolve(specifier, context, next) {
        if (!specifier.includes('.webp')) return next(specifier, context)
        return { shortCircuit: true, url: 'data:text/javascript,export default "' + specifier.split('/').at(-1) + '"' }
      },
    })
    t.after(() => hooks.deregister())
    const { createBattlefield } = await import('../src/world-battles.ts')
    const { worker, sites, send, next, recycle, visit, attack, level } = await handoffWorker(t, [1, 1])
    const owned = new Map([3, 4, 5, 6].map(id => [id, { id }]))
    const rewards = [{ kind: 'unit', troop: level.roster[0] }]
    let session = 7, points = 0, checkpoint = 2
    const infantry = { kind: 'unit', troop: armySlot('humans', unit.infantry) }
    async function openUpgrades() {
      send({ type: 'pause' })
      await client.drain()
      return prepareUpgrades(rewards, points, [infantry], openingMilestones.expeditionAvailable)
    }
    const field = createBattlefield({
      world: { plan: { sites } }, owned,
      capture(site) {
        assert.ok(!owned.has(site.id))
        points += victoryPoints(site, owned)
        owned.set(site.id, site)
        if (site.id === checkpoint) checkpoint = null
      },
    })
    const client = bindSimulation(worker, data => {
      if (data.sessionId === session && data.neighbors) field.record(data, checkpoint)
    }, assert.fail)
    visit([1, 2])
    recycle(await next())
    attack(1)
    recycle(await next())
    send({ type: 'tick' })
    recycle(await next())
    attack(2)
    recycle(await next())
    const retained = []
    for (let i = 0; i < 80; i++) {
      send({ type: 'tick' })
      const frame = await next()
      retained.push(frame)
      if (frame.captures) break
      if (retained.length > (blocked ? 2 : 0)) recycle(retained.shift())
    }
    const fifth = retained.at(-1)
    assert.deepEqual(fifth.captures, [1])
    send({ type: 'tick' })
    let purchase
    if (blocked) purchase = openUpgrades()
    worker.onmessage({ data: fifth })
    if (!blocked) purchase = openUpgrades()
    assert.equal(owned.size, 5)
    assert.equal(points, 2)
    assert.equal(checkpoint, 2)
    for (const frame of retained) recycle(frame)
    const sixth = await next()
    assert.deepEqual(sixth.captures, [2])
    worker.onmessage({ data: sixth })
    recycle(sixth)
    const reply = await next()
    assert.equal(reply.type, 'drained')
    worker.onmessage({ data: reply })
    assert.equal(owned.size, 6)
    assert.equal(points, 3)
    assert.equal(checkpoint, null)
    const { draft, remaining } = await purchase
    assert.deepEqual(draft, [...rewards, infantry])
    const saved = campaignCodec.encode({
      ...freshCampaign(42, true), runId: 'purchase', revision: 1,
      owned: Array.from(owned.keys(), col => ({ col, row: 0 })), lastVictory: { col: 2, row: 0 }, battle: checkpoint,
      rewards: draft, points: remaining, openingMilestone: openingMilestones.expeditionAvailable,
    })
    const { campaign } = campaignCodec.decode(structuredClone(saved))
    assert.deepEqual(campaign.rewards, draft)
    assert.equal(campaign.points, 1)
    const army = armyFor(campaign.rewards)
    const equipped = resolveBattleInput({ ...level, ...army }, army.roster)
    send({ type: 'load', sessionId: ++session, site: 1, level: equipped, paused: true, captured: true })
    const loaded = await next()
    assert.equal(loaded.sessionId, 8)
    recycle(loaded)
    send({ type: 'region', sites, sessionId: session, add: sites.map(({ id }) => ({ id, level: equipped, captured: owned.has(id) })) })
    const back = await next()
    assert.equal(back.captures, undefined)
    assert.ok(isVictory(back.neighbors[0].frame))
    send({ type: 'resume' })
    send({ type: 'tick' })
    assert.equal((await next()).summonTick, back.summonTick + 1)
  })
}

test('a stopped worker rejects pending and future drains with the same fatal error', { timeout: 5000 }, async t => {
  const { worker } = simulationWorker(t)
  let failure
  const client = bindSimulation(worker, assert.fail, (_, error) => { failure = error })
  const pending = client.drain()
  worker.onerror({ message: 'Worker stopped.' })
  assert.match(failure.message, /Worker stopped.*Reload/)
  await assert.rejects(pending, error => error === failure)
  await assert.rejects(client.drain(), error => error === failure)
})

test('the worker pauses a live stroke, resumes the same army, delivers victory and resets on replay', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.humans
  const roster = [catalog.opening.starter]
  const level = resolveCatalogBattle({ ...hutBattle(), roster }, catalog, roster)
  if (needsDefenses(level)) {
    worker.postMessage({ type: 'prepare-defenses' })
    assert.equal((await next()).type, 'defenses-ready')
  }
  worker.postMessage({ type: 'load', sessionId: 7, level, paused: true })
  const initial = await next()
  const startingFrame = structuredClone(initial)
  worker.postMessage({ type: 'down', x: -180, y: 48 })
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'pause', request: 1 })
  const waiting = await next()
  assert.equal(waiting.pauseRequest, 1)
  assert.equal(waiting.tick, 0)
  assert.equal(waiting.count, 0)

  worker.postMessage({ type: 'resume' })
  worker.postMessage({ type: 'down', x: -180, y: 48 })
  const drawn = await next()
  assert.equal(drawn.count, 1)
  worker.postMessage({ type: 'move', x: -100, y: 48 })
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'pause' })
  worker.postMessage({ type: 'tick' })
  worker.postMessage({ type: 'down', x: -250, y: 48 })
  worker.postMessage({ type: 'pause', request: 2 })
  worker.postMessage({ type: 'pause', request: 3 })
  recycle(initial)

  const paused = await next()
  assert.equal(paused.sessionId, 7)
  assert.equal(paused.pauseRequest, 3)
  assert.equal(paused.tick, 1)
  assert.ok(paused.count > 1)
  const army = [...paused.troopIds]
  for (let i = 0; i < paused.data.length; i += stride) assert.ok(paused.data[i] >= -180)

  recycle(waiting)
  recycle(drawn)
  worker.postMessage({ type: 'resume' })
  for (let tick = 0; tick < 8; tick++) {
    worker.postMessage({ type: 'tick' })
    const resumed = await next()
    assert.equal(resumed.sessionId, paused.sessionId)
    assert.equal(resumed.tick, paused.tick + tick + 1)
    assert.deepEqual([...resumed.troopIds], army)
    assert.notDeepEqual(resumed.data, paused.data)
    recycle(resumed)
  }
  recycle(paused)

  worker.postMessage({ type: 'down', x: -180, y: 70 })
  for (let tick = 0; tick < 1500; tick++) {
    if (tick % 20 === 0) worker.postMessage({ type: 'move', x: tick % 40 ? -180 : 180, y: 70 })
    worker.postMessage({ type: 'tick' })
  }
  const buffered = [await next(), await next(), await next()]
  assert.ok(buffered.every(frame => !isVictory(frame)))
  recycle(buffered[0])
  const victory = await next()
  assert.equal(victory.sessionId, 7)
  assert.ok(isVictory(victory), `Opening farm reached tick ${victory.tick} with ${victory.hp[0]} HP left`)

  worker.postMessage({ type: 'load', sessionId: 8, level, paused: true })
  recycle(buffered[1])
  assert.deepEqual(await next(), { ...startingFrame, sessionId: 8 })
})

test('roaming preserves idle troops, attackers and building damage across a trip to the overview', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.demons
  const roster = [catalog.opening.starter]
  const level = { ...resolveBattleInput({ ...hutBattle(), roster }, roster), roaming: true }
  async function frame(command) {
    worker.postMessage(command)
    const snapshot = await next()
    const result = structuredClone(snapshot)
    recycle(snapshot)
    return result
  }
  const load = { type: 'load', site: 0, sessionId: 1, level, paused: false }
  if (needsDefenses(level)) {
    worker.postMessage({ type: 'prepare-defenses' })
    assert.equal((await next()).type, 'defenses-ready')
  }
  const opening = await frame(load)
  const far = await frame({ type: 'down', x: -370, y: 120 })
  assert.equal(far.count, 1)
  worker.postMessage({ type: 'expand', field: { width: 3000, height: 3000, terrain: undefined } })
  const limit = 600 + level.sites[0].radius
  const outside = await frame({ type: 'down', x: limit + 20, y: 0 })
  assert.equal(outside.count, 2)
  assert.equal(outside.wartime, false)
  await frame({ type: 'down', x: -limit, y: 0 })
  for (let x = 45; x <= 95; x += 10) await frame({ type: 'down', x, y: 0 })
  worker.postMessage({ type: 'stop' })
  let damaged
  for (let i = 0; i < 80; i++) {
    damaged = await frame({ type: 'tick' })
    if (damaged.hp[0] < opening.hp[0]) break
  }
  assert.ok(damaged.hp[0] < opening.hp[0])
  assert.ok(Math.hypot(...damaged.data.slice(0, 2)) < Math.hypot(-370, 145))
  assert.notDeepEqual(damaged.data.slice(stride, stride + 2), outside.data.slice(stride, stride + 2))
  assert.ok(Math.hypot(damaged.data[stride] - limit - 20, damaged.data[stride + 1]) <= 16)
  assert.ok(damaged.data[2 * stride] > -limit)
  worker.postMessage({ type: 'pause' })
  worker.postMessage({ type: 'tick' })
  const zoomed = await frame({ type: 'pause', request: 17 })
  assert.equal(zoomed.tick, damaged.tick)
  assert.equal(zoomed.count, damaged.count)
  assert.deepEqual(zoomed.data, damaged.data)
  assert.deepEqual(zoomed.erasures, [])
  assert.equal(zoomed.changes, undefined)
  assert.equal(zoomed.casualties, damaged.casualties)
  const other = await frame({ ...load, site: 34, sessionId: 2 })
  assert.deepEqual(other.hp, opening.hp)
  const restored = await frame({ ...load, sessionId: 3 })
  assert.deepEqual(restored.hp, damaged.hp)
  assert.equal(restored.tick, damaged.tick)
  assert.deepEqual(restored.data, zoomed.data)
  assert.equal(restored.sessionId, 3)
  const humans = unitCatalogs.humans
  const recruits = [humans.opening.starter, humans.opening.frontline].map(slot => armySlot('humans', slot))
  const equipped = resolveBattleInput({ ...hutBattle(), roster: recruits }, recruits)
  const switched = await frame({ ...load, sessionId: 4, level: { ...equipped, roaming: true } })
  assert.equal(switched.count, restored.count)
  assert.deepEqual(switched.hp, restored.hp)
  worker.postMessage({ type: 'select', tool: recruits[1] })
  const reinforced = await frame({ type: 'down', x: -1100, y: 0 })
  assert.equal(reinforced.count, switched.count + 1)

  const wonElsewhere = await frame({ type: 'settle', site: 34 })
  assert.deepEqual(wonElsewhere.hp, reinforced.hp)
  const restarted = await frame({ ...load, type: 'restart', sessionId: 5 })
  assert.deepEqual(restarted.hp, opening.hp)
  assert.equal(restarted.count, 0)
  assert.equal(restarted.changes.get('army'), -reinforced.count)
  assert.ok(isVictory(await frame({ ...load, site: 34, sessionId: 6 })))
})

function openingRaid() {
  const arena = firstBattle(42, 4)
  const plan = planWorld(42, 4)
  const battle = createHorde({ ...arena, roaming: true }, 1, unitCatalogs.demons)
  for (let i = 0; i < 20; i++) battle.spawn({ x: -90 + i * 10, y: 50 })
  battle.expand(approachGround(materializeWorld(atlasPlan(plan)), plan.capital, arena))
  const view = levelViewport(1728, 997, arena)
  battle.raid(defenses, view)
  return { battle, view, roads: arena.terrain.world.roads }
}

test('health bars retain a visible last HP and move capped damage digits aside across zoom levels', () => {
  const view = { cx: 100, cy: 100, w: 240, h: 200 }
  const hit = { view, time: 0, damage: [{ tick: 0, amount: 0, kind: 'melee', x: 0, y: 0 }] }
  for (const [zoom, density] of [[.224, .375], [.6, 1], [1, 1], [2, 1], [4, 2], [8, 4], [32, 4]]) {
    function render(target) {
      const labels = []
      drawLabels([{ x: 100, bottom: 87, fraction: .001, ...target }], [hit], zoom, density, false, labels)
      const [digitX, , , , digitWidth, digitHeight, , , barX, barY, , , width, height] = labels
      assert.ok(digitWidth * zoom <= 18 && digitHeight * zoom <= 24)
      assert.ok(digitX + digitWidth <= barX || digitX >= barX + width)
      const fill = labels.slice(24, 32)
      assert.equal(fill[4] * density, 1)
      assert.ok(fill[5] > 0)
      if (target.material) {
        const [x, y, u, v, size] = labels.splice(-8)
        assert.deepEqual({ u, v: -v }, materialTile(target.material))
        assert.equal(x, barX)
        assert.ok(y + size < barY)
      }
      return { width: width * zoom, height: height * zoom, color: fill[2], ticks: (labels.length - 32) / 8 }
    }
    const imp = render({ kind: 'unit', poseHeight: 19, team: 0 })
    const guard = render({ kind: 'unit', poseHeight: 46, team: 1 })
    const wall = render({ kind: 'wall', team: 1, material: 'wood' })
    const keep = render({ kind: 'building', radius: 43, team: 1, material: 'stone' })
    assert.ok(imp.width >= 15 && imp.width <= 36 && imp.height > 0 && imp.height <= 8)
    assert.notEqual(imp.color, guard.color)
    assert.equal(wall.color, guard.color)
    assert.equal(keep.color, guard.color)
    if (zoom === 8) {
      assert.ok(guard.width > imp.width && guard.height > imp.height)
      assert.ok(wall.width < guard.width && keep.width > guard.width)
      assert.equal(keep.ticks, 3)
      assert.equal(wall.ticks, 0)
    }
  }
})

test('damage clears adjacent bars and the training meter stays above building HP', () => {
  const view = { cx: 100, cy: 100, w: 240, h: 200 }
  const hit = { view, time: 0, damage: [{ tick: 0, amount: 2, kind: 'melee', x: 0, y: 0 }] }
  const site = { kind: 'building', x: 100, bottom: 87, radius: 30, team: 1, fraction: .7, material: 'wood' }
  const labels = []
  drawLabels([{ ...site, x: 68 }, { ...site, x: 132 }, { kind: 'training', x: 132, bottom: 87, fraction: .4, withHealth: true }],
    [hit], 1, 1, false, labels)
  const [digitX, , , , digitWidth, , , , left, , , , width] = labels
  assert.ok(digitX + digitWidth <= left || digitX >= left + 2 * width)
  const icon = labels.slice(-32, -24), helmet = labels.slice(-24)
  assert.ok(helmet[1] + helmet[5] < icon[1])
})

test('a damaged building keeps its bar after a fully healed defender loses theirs', () => {
  const buildings = [-100, 0, 100].map(x => ({ x, y: 0, kind: 'hut', maxHp: 100 }))
  const guards = [unit.infantry, unit.medic].map((id, i) => ({ x: i * 26, y: 50, creature: settlementUnit('humans', id) }))
  const level = { ...hutBattle(), buildings, guards, terrain: undefined }
  const sites = projectSites(level, { cx: 200, cy: 100 })
  const battle = createHorde(level, 1, unitCatalogs.humans)
  const saved = battle.save()
  saved.guards.slots[0].hp--
  saved.hp[1] = 50
  saved.hp[2] = 0
  battle.restore(saved)
  function visible() {
    const bars = []
    drawHealth(battle.snapshot(), sites, guards, bars, undefined, 1)
    return bars.map(({ kind, fraction }) => [kind, fraction])
  }
  assert.deepEqual(visible(), [['building', .5]])
  for (let i = 0; i < healthBarTicks && !battle.snapshot().unitHeals.length; i++) battle.advance()
  assert.deepEqual(visible(), [['building', .5], ['unit', 1]])
  for (let i = 0; i < healthBarTicks; i++) battle.advance()
  assert.deepEqual(visible(), [['building', .5]])
})

test('each medic heal keeps the troop HP bar visible for six seconds, even at full health', () => {
  const level = { ...hutBattle(), terrain: undefined, buildings: [{ x: 0, y: 0, kind: 'hut', maxHp: 1000 }] }
  const battle = createHorde(level, 1, unitCatalogs.humans)
  const damage = unitCatalogs.humans.bySlot.get(unit.medic).powers[0].amount + 1
  assert.ok(battle.arrive(50, 0, { slot: unit.infantry, damage, flying: false }))
  assert.ok(battle.arrive(68, 0, { slot: unit.medic, flying: false }))
  const maxHp = battle.snapshot().unitSpecs.player[unit.infantry].body.maxHp
  const fractions = []
  for (let i = 0; i < 120 && fractions.length < 2; i++) {
    battle.advance()
    const frame = battle.snapshot()
    if (frame.unitHeals.some(heal => heal.tick === frame.tick)) fractions.push(frame.wounded?.[0].fraction)
  }
  assert.deepEqual(fractions, [(maxHp - 1) / maxHp, 1])
  for (let i = 1; i < Math.round(6000 / stepMs); i++) battle.advance()
  assert.deepEqual(battle.snapshot().wounded, [{ offset: 0, fraction: 1 }])
  battle.advance()
  assert.equal(battle.snapshot().wounded, undefined)
})

test('the opening raid tracks recent HP loss through troop removals and lets wounded survivors hide their bars', () => {
  const { battle } = openingRaid()
  const initial = battle.snapshot()
  assert.equal(initial.wounded, undefined)
  assert.ok(initial.guards.every(guard => guard.hurtUntil === undefined))
  let sawBoth = false
  let frame = initial
  for (let i = 0; i < 500 && frame.count; i++) {
    battle.advance()
    frame = battle.snapshot()
    for (const { offset, fraction } of frame.wounded ?? []) {
      const troop = battle.inspect(frame.troopIds[offset / stride])
      assert.equal(fraction, troop.hp / frame.unitSpecs.player[troop.tool].body.maxHp)
    }
    if (frame.wounded?.length && frame.guards.some(g => g.hp && g.hurtUntil === frame.tick + healthBarTicks)) sawBoth = true
  }
  assert.ok(sawBoth)
  assert.equal(frame.count, 0)
  assert.equal(frame.wounded, undefined)
  assert.ok(frame.guards.some(g => g.hp && g.hurtUntil > frame.tick))
  for (let i = 0; i < healthBarTicks; i++) battle.advance()
  const quiet = battle.snapshot()
  assert.ok(quiet.guards.every(g => !g.hurtUntil || g.hurtUntil <= quiet.tick))
})

test('Peasants form loose squads on the western trail and both sides face down the route during the opening march', () => {
  const { battle, view, roads } = openingRaid()
  assert.ok(battle.snapshot().guards.every(g => g.x + view.cx < 0))
  const entries = new Map()
  const flips = new Map()
  const mirrored = new Map()
  let formed = false
  function observe(id, angle) {
    const heading = direction(angle)
    // North and south have no horizontal facing. Compare the poses on either side of them.
    if (heading === directions / 4 || heading === 3 * directions / 4) return
    const left = heading > directions / 4 && heading < 3 * directions / 4
    if (mirrored.has(id) && mirrored.get(id) !== left) {
      flips.set(id, (flips.get(id) ?? 0) + 1)
      assert.ok(flips.get(id) < 5, `${id} repeatedly mirrored during the march`)
    }
    mirrored.set(id, left)
  }
  for (let tick = 0; tick < 100; tick++) {
    battle.advance()
    const { guards, troopIds, data } = battle.snapshot()
    if (tick === 40 || tick === 90) {
      formed ||= !!battle.save().guards.formations?.groups.length
      const visible = guards.filter(g => g.x + view.cx > 0 && g.runPhase >= 0)
      const following = visible.filter(g => Math.cos(g.facing) > 0
        && roads.some(({ a, b, radius }) => distanceToSegmentSquared(g, a, b) <= (2 * radius) ** 2))
      assert.ok(following.length > visible.length / 2)
    }
    guards.forEach((g, k) => {
      if (g.x + view.cx > 0 && !entries.has(k)) entries.set(k, tick)
      observe(`Peasant ${k}`, g.facing)
    })
    troopIds.forEach((id, i) => observe(`Imp ${id}`, data[i * stride + 2]))
  }
  assert.ok(formed)
  assert.ok(new Set(entries.values()).size > 10)
  assert.equal(mirrored.size, 70)
})

test('idle Peasants can look around when standing but hold their facing when a walk is blocked', () => {
  const level = { ...firstBattle(42, 4), number: 2 }
  const battle = createHorde(level, 1)
  let previous = battle.snapshot()
  const activities = []
  const blockedUntil = level.guards.map(() => 0)
  assert.ok(new Set(previous.guards.map(g => direction(g.facing))).size > 1)
  let resumed = false, turned = false
  for (let tick = 1; tick <= 600; tick++) {
    battle.advance()
    const current = battle.snapshot()
    for (const [k, g] of current.guards.entries()) {
      const last = previous.guards[k]
      if (!activities[k] || tick >= activities[k].until) {
        activities[k] = nextActivity(level.guards[k], last, k + 1, tick, activities[k], 'guard')
      }
      const { walk: goal, start, pose } = activities[k]
      if (!goal || tick < start) {
        assert.equal(g.runPhase, -1)
        if (!goal && start === tick && pose === rest.stand) {
          if (direction(g.facing) !== direction(last.facing)) turned = true
        } else assert.equal(g.facing, last.facing)
        continue
      }
      const dx = goal.x - last.x, dy = goal.y - last.y
      if (g.runPhase < 0) {
        assert.equal(g.facing, last.facing)
        if (Math.hypot(dx, dy) > 1) blockedUntil[k] = goal.until
      } else {
        assert.ok(tick >= blockedUntil[k])
        if (blockedUntil[k]) resumed = true
        assert.ok(Math.cos(g.facing - Math.atan2(dy, dx)) > .999, `Peasant ${k} sidestepped at tick ${tick}`)
      }
    }
    previous = current
  }
  assert.ok(resumed)
  assert.ok(turned)
})

test('ice and time markers keep moving on the overview until the spell ends', () => {
  const start = { x: 0, y: 0, tick: 0, until: 180 }
  for (const field of [
    { ...start, kind: 'timeStop', radius: 175 },
    { ...start, kind: 'iceWall', radius: 7, end: { x: 96, y: -84 } },
  ]) {
    function paint(tick, zoom, reduced, effects) {
      const view = { cx: 300, cy: 200, w: 600, h: 400, zoom }
      const labels = []
      drawMapMagic(view, [field], tick, reduced, effects, labels, { x: view.w, y: 0 })
      return labels
    }
    const near = paint(45, .2, false, true)
    const far = paint(45, .05, false, true)
    assert.equal(far.at(-6), sigilX.star)
    assert.equal(near.at(-4) * .2, far.at(-4) * .05)
    const later = paint(90, .05, false, true)
    assert.ok(far.at(-8) + far.at(-4) / 2 > later.at(-8) + later.at(-4) / 2)
    for (const [reduced, effects] of [[true, true], [false, false]]) {
      assert.deepEqual(paint(45, .05, reduced, effects), paint(90, .05, reduced, effects))
    }
    assert.deepEqual(paint(field.until, .05, false, true), [])
  }
})

test('spells use world coordinates and one clock across empty land, captured districts and reload', { timeout: 5000 }, async t => {
  const spells = new Set(['arrowStorm', 'iceWall', 'tornado'])
  const first = await handoffWorker(t, [500, 500], spells)
  const origin = first.sites[1]
  const load = { type: 'load', site: origin.id, sessionId: 7, level: first.level, origin, captured: true, paused: false }
  async function frame(worker) {
    const snapshot = await worker.next()
    worker.recycle(snapshot)
    return snapshot
  }
  first.send(load)
  await frame(first)
  first.visit([], 0)
  const empty = await frame(first)
  assert.equal(empty.background, true)
  assert.equal(empty.district, undefined)
  const target = { x: origin.x + 2 * wizardRadius, y: 45 }
  const storm = { type: 'cast', spell: 'arrowStorm', target }
  first.send({ type: 'wizard', point: target })
  first.send({ type: 'pause' })
  first.send(storm)
  first.send({ type: 'resume' })
  first.send({ ...storm, target: { x: target.x + wizardRadius + 1, y: target.y } })
  first.send({ type: 'tick' })
  const ready = await frame(first)
  assert.equal(ready.castAt.arrowStorm, undefined)
  first.send(storm)
  first.send({ type: 'tick' })
  const rain = await frame(first)
  assert.equal(rain.tick, empty.tick + 2)
  assert.equal(rain.summonTick, ready.summonTick + 1)
  assert.equal(rain.castAt.arrowStorm, ready.summonTick)
  assert.deepEqual(rain.worldMagic.map(({ kind, x, y }) => ({ kind, x, y })), [{ kind: 'arrowStorm', ...target }])
  assert.equal(spellStatus('arrowStorm', rain).seconds, 2)
  const view = { cx: 300 + origin.x - target.x, cy: 200 + (origin.y - target.y) * projection, w: 600, h: 400 }
  const labels = []
  drawMagic(view, rain, [], .5, 0, false, true, labels, { x: view.w, y: 0 }, origin)
  assert.ok(labels.length > 8)
  assert.equal(Math.round(labels[0] + labels[4] / 2), 300)
  assert.equal(Math.round(labels[1] + labels[5] / 2), 200)
  const overview = []
  drawMapMagic({ ...view, cx: view.cx - origin.x, cy: view.cy - origin.y * projection },
    rain.worldMagic, rain.summonTick + .5, false, true, overview, { x: view.w, y: 0 })
  assert.deepEqual(overview, labels)

  first.send({ type: 'wizard', point: origin })
  first.visit([origin.id])
  const back = await frame(first)
  assert.ok(isVictory(back))
  assert.deepEqual(back.worldMagic, rain.worldMagic)
  const start = { x: origin.x + 30, y: 45 }
  first.send({ ...storm, target: start })
  const end = { x: start.x + 75, y: start.y }
  const path = [start, { x: start.x + 35, y: start.y - 40 }, end]
  first.send({ type: 'cast', spell: 'tornado', target: start, end, path: [start, target, end] })
  first.send({ type: 'cast', spell: 'iceWall', target: start, end, path })
  first.send({ type: 'cast', spell: 'iceWall', target: start, end, path })
  first.send({ type: 'tick' })
  const wall = await frame(first)
  assert.deepEqual(wall.worldMagic.map(f => f.kind), ['arrowStorm', 'iceWall'])
  assert.deepEqual(wall.worldMagic[1].path, path)
  assert.deepEqual(wall.casts, ['iceWall'])
  assert.equal(wall.changes.get('freehand:iceWall'), 1)
  assert.equal(wall.changes.has('freehand:tornado'), false)
  assert.equal(wall.castAt.arrowStorm, rain.castAt.arrowStorm)
  first.visit([])
  await frame(first)
  first.send({ type: 'save' })
  const { state } = await first.next()
  assert.deepEqual(state.sites, [])
  const second = await handoffWorker(t, [500, 500], spells)
  second.send({ type: 'restore', state, captured: [origin.id] })
  second.send(load)
  const restored = await frame(second)
  assert.deepEqual(restored.worldMagic, wall.worldMagic)
  assert.deepEqual(restored.castAt, wall.castAt)
  second.visit([], 0)
  let away = await frame(second)
  for (let i = away.summonTick; i < rain.worldMagic[0].until; i++) {
    second.send({ type: 'tick' })
    away = await frame(second)
  }
  assert.deepEqual(away.worldMagic.map(f => f.kind), ['iceWall'])
  second.send({ type: 'cast', spell: 'tornado', target: start, end })
  second.send({ type: 'tick' })
  const tapped = await frame(second)
  assert.deepEqual(tapped.casts, ['tornado'])
  assert.deepEqual(tapped.worldMagic.at(-1).end, end)
  assert.ok(!tapped.changes?.has('freehand:tornado'))
})

test('a captured clearing accepts the first Fireball without a raid or reload', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.demons, roster = [catalog.opening.starter]
  const level = resolveBattleInput({ ...firstBattle(42, 4), roaming: true, roster }, roster)
  const origin = { x: 120, y: 180 }
  const load = { type: 'load', sessionId: 1, site: 0, level, origin, captured: true, paused: false }
  const send = command => worker.postMessage(command)
  async function frame(command) {
    send(command)
    const snapshot = await next()
    recycle(snapshot)
    return snapshot
  }
  await frame(load)
  send({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  await frame({ ...load, sessionId: 2, level: { ...level, spells: new Set(['fireball']) } })
  send({ type: 'wizard', point: origin })
  const cast = { type: 'cast', spell: 'fireball', target: origin }
  send({ ...cast, target: { x: 1e6, y: 0 } })
  const rejected = await frame({ type: 'tick' })
  assert.ok(!rejected.fireballCast)
  assert.equal(rejected.casts, undefined)
  const shot = await frame(cast)
  assert.equal(shot.fireballCast, true)
  assert.deepEqual(shot.casts, ['fireball'])
  assert.equal(shot.countryHits, undefined)
  let impact
  for (let i = shot.summonTick; i < shot.worldMagic[0].tick; i++) impact = await frame({ type: 'tick' })
  assert.equal(impact.fireballCast, undefined)
  assert.equal(impact.casts, undefined)
  assert.equal(impact.countryHits.length, 1)
  assert.equal(impact.countryHits[0].kind, 'fireball')
  assert.equal(impact.countryHits[0].x, origin.x)
  assert.equal(impact.countryHits[0].y, origin.y)
  const sounds = []
  const play = (...cue) => sounds.push(cue)
  spellCues(shot, rejected, origin, false, play)
  assert.deepEqual(sounds, [['flight', origin, false]])
  spellCues(impact, shot, origin, false, play)
  spellCues(impact, impact, origin, false, play)
  assert.deepEqual(sounds.slice(1), [['fireball', origin, false]])
})

test('the clearing stays live through drawing and erasing, then the raid needs reinforcements', { timeout: 20000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.demons
  const roster = [catalog.opening.starter]
  const arena = firstBattle(42, 4)
  assert.equal(arena.buildings.length, 0)
  const saved = recordBattleArena({ seed: 42, layout: 4, battle: { col: 0, row: 0 } }, arena)
  const level = resolveBattleInput({ ...restoreBattleArena(saved), roaming: true, roster }, roster)
  const send = command => worker.postMessage(command)
  const stats = createKingdomStats(undefined)
  async function frame(command) {
    send(command)
    const snapshot = await next()
    if (snapshot.changes) stats.receive(snapshot.changes)
    const result = structuredClone(snapshot)
    recycle(snapshot)
    return result
  }
  const tick = () => frame({ type: 'tick' })
  const width = 390, height = 844
  send({ type: 'wizard', point: openingWizard(width, height, arena.version) })
  const start = await frame({ type: 'load', sessionId: 1, site: 0, level, paused: false })
  assert.deepEqual(openingAssets(arena, undefined), { starter: true, battleUi: false })
  assert.equal(start.guards.length, 0)
  assert.equal(isVictory(start), false)
  send({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  for (const y of [-50, 50]) {
    await frame({ type: 'down', x: -90, y })
    send({ type: 'up', x: -90 + 19 * troopSpacing, y })
  }
  const line = await tick()
  assert.equal(line.count, drawGoal)
  send({ type: 'select', tool: 'eraser' })
  let idle
  for (let i = 0; i < 140; i++) idle = await tick()
  assert.equal(idle.count, drawGoal)
  assert.equal(idle.guards.length, 0)
  assert.notDeepEqual(idle.data, line.data)
  for (let i = 0; i < idle.data.length; i += stride) {
    assert.ok(Math.hypot(line.data[i] - idle.data[i], line.data[i + 1] - idle.data[i + 1]) < 17)
  }
  send({ type: 'pause' })
  send({ type: 'down', x: 0, y: -50 })
  send({ type: 'resume' })
  const miss = await frame({ type: 'down', x: -150, y: -50 })
  assert.equal(miss.erasedByBrush, 0)
  send({ type: 'up', x: -30, y: -50 })
  const partial = await tick()
  assert.ok(partial.erasedByBrush > 0 && partial.erasedByBrush < eraseGoal)
  assert.equal(partial.brushErasures, partial.erasedByBrush)
  send({ type: 'select', tool: roster[0] })
  const extra = await frame({ type: 'down', x: 140, y: -50 })
  assert.equal(extra.brushErasures, undefined)
  assert.equal(extra.count, partial.count + 1)
  send({ type: 'stop' })
  send({ type: 'select', tool: 'eraser' })
  await frame({ type: 'down', x: -30, y: -50 })
  send({ type: 'up', x: 170, y: -50 })
  const erased = await tick()
  assert.equal(erased.erasedByBrush, eraseGoal + 1)
  assert.equal(erased.casualties, 0)
  assert.equal(erased.count, 20)
  assert.equal(stats.alive, erased.count)
  assert.deepEqual([...stats.totals()], [['summoned:18792', drawGoal + 1]])
  assert.equal(isVictory(erased), false)
  const plan = planWorld(42, 4)
  const view = levelViewport(width, height, arena)
  send({ type: 'expand', field: approachGround(materializeWorld(atlasPlan(plan)), plan.capital, arena) })
  send({ type: 'raid', view })
  const attack = await tick()
  assert.deepEqual(attack.attempts, [{ site: 0, outcome: 'started' }])
  assert.equal(attack.guards.length, 50)
  assert.equal(attack.wartime, false)
  assert.ok(attack.guards.every(g => g.hp && g.x + view.cx < 0))
  let fight = attack
  for (let i = 0; i < 40; i++) fight = await tick()
  assert.ok(fight.guards.every(g => g.attackTick < 0))
  assert.ok(fight.guards.some(g => g.x + view.cx > 0 && g.x < 0 && g.y * projection + view.cy > 0
    && g.y * projection + view.cy < view.h && g.runPhase >= 0))
  for (let i = 40; i < 75; i++) fight = await tick()
  assert.equal(fight.count, 20)
  while (fight.count && fight.tick < 900) fight = await tick()
  assert.equal(fight.count, 0)
  assert.equal(isVictory(fight), false)
  send({ type: 'select', tool: roster[0] })
  for (let i = 0; i < 1200 && !isVictory(fight); i++) {
    if (i % 80 === 0) {
      await frame({ type: 'down', x: -185, y: 100 })
      send({ type: 'up', x: 185, y: 100 })
    }
    fight = await tick()
  }
  assert.ok(isVictory(fight))
  assert.equal(stats.alive, fight.count)
  assert.equal(stats.totals().get('fallen:18792'), fight.casualties)
  assert.equal(stats.totals().get('killed:44593'), attack.guards.length)
  assert.equal(stats.totals().get('hits:melee'), fight.hits)

  send({ type: 'save' })
  const { state } = await next()
  const captured = state.encounters.get(0)
  assert.ok(captured.cleared)
  const restored = createBattleHorde(level, 2, defenses)
  restored.restore(captured)
  const snapshot = restored.snapshot()
  assert.equal(snapshot.count, fight.count)
  assert.equal(snapshot.guards.length, attack.guards.length)
  assert.deepEqual(openingAssets(arena, captured), { starter: true, battleUi: true })
})

test('one world stroke fights through camera changes and pauses both battles on command', { timeout: 5000 }, async t => {
  const { worker, next } = simulationWorker(t)
  const send = command => worker.postMessage(command)
  const catalog = unitCatalogs.humans
  const roster = [catalog.opening.starter, unit.legendary]
  const arena = hutBattle()
  const west = { id: 8, x: -2200, y: 120 }
  const east = { id: 9, x: -1600, y: 120 }
  function entry({ id }, maxHp) {
    const buildings = arena.buildings.map(b => ({ ...b, maxHp, garrison: undefined }))
    const level = resolveCatalogBattle({ ...arena, buildings, width: 3600, height: 3600, terrain: undefined,
      roster }, catalog, roster)
    return { id, level: { ...level, roaming: true }, captured: false }
  }
  const stats = createKingdomStats(undefined)
  async function frame(command) {
    send(command)
    const snapshot = await next()
    if (snapshot.changes) stats.receive(snapshot.changes)
    const result = structuredClone(snapshot)
    const buffer = snapshot.data.buffer, others = snapshot.neighbors.map(({ frame }) => frame.data.buffer)
    worker.postMessage({ type: 'recycle', buffer, others }, [buffer, ...others])
    return result
  }
  const region = { type: 'region', sessionId: 3, sites: [west, east], add: [entry(west, 40), entry(east, 5000)] }
  send({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  send({ type: 'wizard', point: west, vulnerable: false })
  send({ type: 'sounds', enabled: false })
  await frame(region)
  send({ type: 'select', tool: unit.legendary })
  const first = await frame({ type: 'down', x: west.x + 95, y: west.y })
  assert.equal(first.count, 1)
  const cooling = await frame({ type: 'down', x: east.x - 95, y: east.y })
  assert.equal(cooling.neighbors[0].frame.count, 0)
  assert.equal(cooling.wartime, true)
  assert.equal(cooling.neighbors[0].frame.wartime, false)
  send({ type: 'select', tool: roster[0] })
  await frame({ type: 'down', x: west.x, y: west.y + 45 })
  send({ type: 'up', x: east.x, y: east.y + 45 })
  const tick = () => frame({ type: 'tick' })
  const line = await tick()
  const other = line.neighbors[0].frame
  assert.ok(line.count > 30 && other.count > 30)
  assert.equal(other.tick, line.tick)
  const alone = await frame({ ...region, visible: 1, add: [] })
  assert.deepEqual(alone.neighbors, [])
  assert.equal(stats.alive, line.count + other.count)
  await tick()
  const back = await frame({ ...region, sites: [east, west], add: [] })
  assert.equal(back.tick, other.tick + 1)
  assert.equal(back.count, other.count)
  assert.equal(back.neighbors[0].frame.tick, line.tick + 1)
  send({ type: 'pause' })
  send({ type: 'tick' })
  const paused = await frame({ type: 'pause', request: 1 })
  assert.equal(paused.wartime, true)
  assert.equal(paused.warChangedAt, other.warChangedAt)
  assert.equal(paused.summonTick, back.summonTick)
  assert.ok(paused.spawnReadyAt[unit.legendary] > paused.summonTick)
  assert.deepEqual(paused.spawnReadyAt, back.spawnReadyAt)
  for (const [before, after] of [[back, paused], [back.neighbors[0].frame, paused.neighbors[0].frame]]) {
    assert.equal(after.tick, before.tick)
    assert.deepEqual(after.data, before.data)
    assert.deepEqual(after.hp, before.hp)
    assert.deepEqual(after.guards, before.guards)
  }
  send({ type: 'resume' })
  let fight = await tick()
  assert.equal(fight.summonTick, paused.summonTick + 1)
  assert.equal(fight.tick, paused.tick + 1)
  assert.equal(fight.neighbors[0].frame.tick, paused.neighbors[0].frame.tick + 1)
  const overview = await frame({ ...region, sites: [east, west], visible: 0, add: [], revision: 1 })
  assert.equal(overview.background, true)
  assert.deepEqual(new Set(overview.wars), new Set([east.id, west.id]))
  assert.equal(overview.data.byteLength, 0)
  assert.equal(overview.district, undefined)
  assert.deepEqual(overview.neighbors, [])
  while (!fight.captures && fight.tick < 150) fight = await tick()
  assert.deepEqual(fight.captures, [west.id])
  assert.deepEqual(fight.wars, [east.id])
  assert.equal(fight.checkpoint, east.id)
  fight = await frame({ ...region, sites: [east, west], visible: 2, add: [], revision: 2 })
  assert.equal(fight.captures, undefined)
  assert.equal(fight.impacts, undefined)
  assert.equal(fight.neighbors[0].frame.impacts, undefined)
  assert.ok(fight.hp[0] < 5000)
  assert.equal(fight.neighbors[0].frame.hp[0], 0)
  assert.equal(fight.neighbors[0].frame.wartime, false)
  assert.equal(fight.neighbors[0].frame.count, 0)
  assert.equal(fight.count, line.count + other.count)
  assert.equal(stats.alive, fight.count)
  assert.equal(stats.totals().get('summoned:44593'), fight.count - 1)
  assert.equal(stats.totals().get('destroyed:' + region.add[0].level.sites[0].contentId), 1)
  assert.equal(stats.totals().get('hits:melee'), fight.hits + fight.neighbors[0].frame.hits)
  assert.ok(fight.data.some((x, i) => i % stride === 0 && x < -500))
  assert.equal((await tick()).captures, undefined)

  const a = { ...west, id: 10 }, b = { ...east, id: 11 }
  await frame({ ...region, sites: [a, b], add: [entry(a, 1), entry(b, 1)] })
  send({ type: 'sounds', enabled: true })
  for (const site of [a, b]) {
    const point = { x: site.x + 55, y: site.y }
    await frame({ type: 'down', ...point })
    send({ type: 'up', ...point })
  }
  let both = await tick()
  while (!both.captures && both.tick < 80) both = await tick()
  assert.deepEqual(both.captures, [a.id, b.id])
  assert.deepEqual(new Set(both.reserves), new Set([a.id, b.id]))
  assert.deepEqual(both.impacts.collapse, [0, 0])
  assert.deepEqual(both.neighbors[0].frame.impacts.collapse, [0, 0])
  assert.equal((await tick()).captures, undefined)
  const alive = stats.alive
  send({ type: 'pause' })
  await frame({ ...region, sites: [], add: [] })
  await frame({ ...region, sites: [a, b], add: [entry(a, 1), entry(b, 1)] })
  send({ type: 'resume' })
  const resumed = await tick()
  assert.equal(resumed.count, 1)
  assert.equal(resumed.neighbors[0].frame.count, 1)
  assert.equal(stats.alive, alive)
})

test('a marching soldier switches towns when only the edge of the next hut is close enough', () => {
  const level = { ...hutBattle(), terrain: undefined, roaming: true, width: 1200 }
  const sites = [{ id: 1, x: 0, y: 0 }, { id: 2, x: 600, y: 0 }]
  const encounters = new Map()
  const region = defenses.battleRegion(encounters, ({ level }) => createHorde(level, 1),
    { tick: 0, changes: new Map(), ready: {} })
  const home = region.update({ sites, sessionId: 1, add: sites.map(({ id }) => ({ id, level })) })
  // The other hut's edge beats the 24-unit switching margin, but its center does not.
  assert.ok(home.spawn({ x: 318, y: 0 }))
  region.advance()
  assert.equal(home.count, 0)
  assert.equal(encounters.get(2).count, 1)
})

test('both colossi roam on obstructed ground and join a district over its buildings', () => {
  const roster = [unit.legendary, armySlot('humans', unit.legendary), unit.worker]
  const level = { ...hutBattle(), terrain: undefined, roster }
  const { x, y } = level.buildings[0]
  const region = defenses.battleRegion(new Map(), ({ level }) => createArmyHorde(level, 1),
    { tick: 0, changes: new Map(), ready: {} })
  const battle = region.update({ sites: [{ id: 1, x: 0, y: 0 }], sessionId: 1, add: [{ id: 1, level }] })
  const country = createStrays(assert.fail, () => false, cmd => {
    if (cmd.type === 'join') country.joined(region.join(cmd.troops))
  }, assert.fail, worldGrid(42, 5))
  country.equip(unit.worker)
  country.restore(new Float64Array(roster.flatMap(slot => [x, y, slot, x, y, 0])))
  for (let tick = 1; tick <= 900; tick++) country.advance(tick * stepMs, false)
  for (const troop of country.troops.slice(0, 2)) assert.ok(troop.x !== x || troop.y !== y)
  country.regroup(() => true)
  assert.equal(battle.count, 2)
  assert.deepEqual(country.troops.map(t => t.slot), [unit.worker])
})

test('idle survivors and open-country troops join a newly loaded battle only within pursuit range', { timeout: 5000 }, async t => {
  const { worker, next, recycle } = simulationWorker(t)
  const catalog = unitCatalogs.demons, slot = catalog.opening.starter
  const home = { id: 1, x: 0, y: 0 }, town = { id: 2, x: 552, y: 0 }
  const input = resolveBattleInput({ ...hutBattle(), width: 3600, height: 3600, terrain: undefined,
    roster: [slot], roaming: true }, [slot])
  const entry = (site, maxHp) => ({ id: site.id, captured: false,
    level: { ...input, buildings: [{ ...input.buildings[0], maxHp }] } })
  async function frame(command) {
    worker.postMessage(command)
    const result = await next()
    const copy = structuredClone(result)
    recycle(result)
    return copy
  }
  worker.postMessage({ type: 'prepare-defenses' })
  assert.equal((await next()).type, 'defenses-ready')
  const region = { type: 'region', sessionId: 1, sites: [home], add: [entry(home, 1)] }
  await frame(region)
  const point = { x: 50, y: 0 }
  await frame({ type: 'down', ...point })
  worker.postMessage({ type: 'up', ...point })
  const tick = () => frame({ type: 'tick' })
  let idle = await tick()
  while (!idle.captures && idle.tick < 80) idle = await tick()
  assert.deepEqual(idle.captures, [home.id])
  assert.equal(idle.count, 1)
  const walking = await tick()
  assert.equal(walking.captures, undefined)
  assert.notDeepEqual(walking.data.slice(0, 2), idle.data.slice(0, 2))
  assert.equal(walking.data[4], -1)
  assert.ok(walking.data[3] >= 0)
  const edge = town.x - input.sites[0].radius - 600
  const group = { type: 'join', troops: [edge - 1, edge, 120, 140, 140].map((x, id) => ({ x, y: 0, slot, id })) }
  assert.deepEqual((await frame(group)).joined, [])
  await frame({ ...region, sites: [home, town], add: [entry(town, 2000)] })
  const joined = await frame(group)
  assert.deepEqual(joined.joined, [1, 2, 3])
  assert.deepEqual(joined.changes, new Map([['army', 3]]))
  assert.equal(joined.checkpoint, town.id)
  const transfer = await tick()
  assert.equal(transfer.count, 0)
  const before = transfer.neighbors[0].frame
  assert.equal(before.count, 4)
  assert.equal(transfer.deployed[slot], 4)
  assert.equal(before.wartime, false)
  assert.equal(transfer.joined, undefined)
  const after = (await tick()).neighbors[0].frame
  for (let i = 0; i < after.count; i++) assert.ok(after.data[i * stride] > before.data[i * stride])
})
