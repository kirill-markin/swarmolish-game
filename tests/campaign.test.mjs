import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec } from '../src/campaign-codec.ts'
import { normalizeLegacyCampaign } from '../src/legacy-campaign-save.ts'
import { readinessWarning } from '../src/battle-readiness.ts'
import { freshCampaign, InvalidCampaignSave } from '../src/campaign-save.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { adjustDebugPoints, armyFor, openingMilestones, openingRecruited, plans, prepareArmy, siegeRecruit, upgradeTree, victoryPoints } from '../src/progression.ts'
import { atlasTileLevel, tileRange } from '../src/rendering/atlas-tiles.ts'
import { obstruction } from '../src/terrain.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { maxAtlasZoom, minAtlasZoom, zoomAt } from '../src/input/atlas.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { firstBattle } from '../src/generation/opening-level.ts'
import { planWorld, materializeWorld } from '../src/generation/world-network.ts'
import { worldDistrict } from '../src/generation/world-settlements.ts'

const world = planWorld(42)
const generated = materializeWorld(world)
const oldCaptures = [{ col: 0, row: 0 }, { col: 1, row: 1 }, { col: -6, row: 5 }, { col: -4, row: 7 }, { col: 2, row: 9 }]

test('only the live farm is playable before victory and every island is reachable afterwards', () => {
  const { frontier, at } = campaignSites(world, { layout: 3, owned: [], battle: null })
  assert.deepEqual(firstBattle(42), worldDistrict(generated, world.capital))
  const owned = new Map()
  assert.deepEqual([...frontier(owned)], [world.capital])
  owned.set(0, world.capital)
  assert.deepEqual([...frontier(owned)], [world.sites[1]])
  while (owned.size < world.sites.length) {
    const next = frontier(owned)
    assert.ok(next.size)
    for (const site of next) {
      assert.equal(at(site.col, site.row), site)
      assert.ok(site.difficulty > 1)
      owned.set(site.id, site)
    }
  }
  assert.equal(frontier(owned).size, 0)
})

test('old campaigns migrate captures, a pending battle and replays onto a connected prefix', () => {
  const owned = [{ col: 0, row: 0 }, { col: 1, row: 1 }, { col: -6, row: 5 }]
  for (const layout of [1, 2]) {
    const { at, frontier } = campaignSites(world, { layout, owned, battle: { col: 5, row: 1 } })
    const taken = new Map()
    for (const { col, row } of owned) {
      const site = at(col, row)
      assert.ok(frontier(taken).has(site))
      taken.set(site.id, site)
    }
    assert.ok(frontier(taken).has(at(5, 1)))
    const replay = campaignSites(world, { layout, owned, battle: owned[2] })
    assert.equal(replay.at(-6, 5), at(-6, 5))
  }
})

test('the fifth capture earns a siege recruit for free and keeps earlier purchases available', () => {
  const opening = [unit.infantry, unit.archer].map(troop => ({ kind: 'unit', troop }))
  const engineer = { kind: 'unit', troop: unit.engineer }
  for (const plan of Object.values(plans)) {
    const { catalog } = plan
    assert.equal(siegeRecruit(catalog, 4, opening), undefined)
    assert.deepEqual(siegeRecruit(catalog, 5, opening), engineer)
    assert.equal(siegeRecruit(catalog, 5, [...opening, engineer]), undefined)
    assert.equal(siegeRecruit(catalog, 6, [...opening, engineer]), undefined)
    assert.equal(openingRecruited(plan, armyFor(plan, opening.slice(0, 1)).roster), false)
    assert.equal(openingRecruited(plan, armyFor(plan, opening).roster), true)
    const bought = prepareArmy(plan, opening, 1, [engineer])
    assert.deepEqual(bought.selected, [engineer])
    assert.equal(bought.remaining, 0)
    assert.equal(siegeRecruit(catalog, 5, bought.draft), undefined)
  }
})

test('old saves earn the same siege recruit with zero points and retain the unfinished battle', () => {
  const { seed } = world
  const engineer = { kind: 'unit', troop: unit.engineer }
  for (const [version, layout, race] of [[2, 1, 'humans'], [3, 1, 'demons'], [3, 2, 'humans'], [3, 2, 'demons']]) {
    const owned = oldCaptures
    const battle = { col: 3, row: 9 }
    const ranged = race === 'humans' ? ['fireArrows'] : ['multishot', 'fireArrows']
    const purchases = [
      ...[unit.infantry, unit.archer].map(troop => ({ kind: 'unit', troop })),
      ...ranged.map(id => ({ kind: 'ability', id })),
      ...Array.from({ length: 4 - ranged.length }, () => ({ kind: 'training', id: 'volley' })),
    ]
    const save = {
      ...freshCampaign(seed, true), version, layout, runId: 'old-campaign', revision: 14,
      race, owned, lastVictory: owned.at(-1), battle, rewards: purchases,
    }
    const restored = campaignCodec.decode(normalizeLegacyCampaign(save)).campaign
    assert.equal(restored.points, 0)
    assert.deepEqual(restored.rewards, [...purchases, engineer])
    assert.deepEqual(restored.battle, battle)
    assert.deepEqual(campaignCodec.decode(campaignCodec.encode(restored)), { campaign: restored, rewrite: false })

    const plan = plans[race]
    const army = armyFor(plan, restored.rewards)
    assert.ok(army.roster.includes(unit.engineer))
    const { at, frontier } = campaignSites(world, restored)
    const checkpoint = at(restored.battle.col, restored.battle.row)
    const mapped = new Map(owned.map(({ col, row }) => {
      const site = at(col, row)
      return [site.id, site]
    }))
    assert.ok(frontier(mapped).has(checkpoint))
    const level = worldDistrict(generated, checkpoint)
    assert.equal(readinessWarning(level, army), '')
    const bow = upgradeTree(plan, restored.rewards, restored.points).children[0].children[0]
    const node = bow.children.find(node => node.reward.troop === unit.engineer)
    assert.equal(node.rank, 1)
    assert.equal(node.available, false)
  }
})

test('restoring an earned siege recruit works before its purchase prerequisite is learned', () => {
  const saved = freshCampaign(42, true)
  const owned = oldCaptures
  const progress = { ...saved, runId: 'legacy-campaign', revision: 10, battle: null }
  for (const [race, id] of [['humans', 12834], ['demons', 32273]]) {
    const before = campaignCodec.encode({ ...progress, race, owned: owned.slice(0, 4), lastVictory: owned[3] })
    const after = { ...before, owned, lastVictory: owned.at(-1) }
    assert.deepEqual(campaignCodec.decode(before).campaign.rewards, [])
    assert.equal(campaignCodec.decode(before).campaign.openingMilestone, openingMilestones.factionChoice)
    const { campaign: restored, rewrite } = campaignCodec.decode(after)
    assert.equal(rewrite, true)
    assert.equal(restored.points, 0)
    assert.deepEqual(restored.rewards, [{ kind: 'unit', troop: unit.engineer }])
    assert.equal(restored.openingMilestone, openingMilestones.expeditionAvailable)
    const encoded = campaignCodec.encode(restored)
    assert.deepEqual(encoded.rewards, [id])
    assert.deepEqual(campaignCodec.decode(encoded), { campaign: restored, rewrite: false })
    assert.throws(() => campaignCodec.decode({ ...encoded, rewards: [id, id] }), InvalidCampaignSave)
  }
})

test('a kingdom larger than the new map keeps every available site and can resume', () => {
  const owned = Array.from({ length: world.sites.length + 2 }, (_, col) => ({ col, row: 0 }))
  const { at } = campaignSites(world, { layout: 2, owned, battle: { col: -1, row: 0 } })
  assert.deepEqual([...new Set(owned.map(({ col }) => at(col, 0)))], world.sites)
  assert.equal(at(-1, 0), world.sites.at(-1))
})

test('different settlements of equal difficulty pay separately and only once', () => {
  const a = world.sites[3], b = world.sites.find(s => s !== a && s.difficulty === a.difficulty)
  assert.equal(a.difficulty, b.difficulty)
  const owned = new Map([[a.id, a]])
  assert.equal(victoryPoints(a, owned), 0)
  assert.equal(victoryPoints(b, owned), 1)
  owned.set(b.id, b)
  assert.equal(victoryPoints(b, owned), 0)
})

test('debug points can fund upgrades alongside settlement points and be removed down to zero', () => {
  const plan = plans.humans
  const capital = world.capital
  const points = adjustDebugPoints(victoryPoints(capital, new Map()), 1)
  const infantry = plan.root.children[0]
  const bow = infantry.children[0]
  const army = prepareArmy(plan, [], points, [infantry.reward, bow.reward])
  const more = adjustDebugPoints(army.remaining, 5)
  const shieldWall = bow.children.find(node => node.reward.id === 'shieldWall')
  const trained = prepareArmy(plan, army.draft, more, [shieldWall.reward, shieldWall.children[0].reward])

  assert.equal(more, 6)
  assert.equal(trained.draft.length, 4)
  assert.equal(trained.remaining, 4)
  assert.equal(adjustDebugPoints(trained.remaining, -5), 0)
  assert.ok(armyFor(plan, trained.draft).roster.includes(unit.archer))
  assert.equal(armyFor(plan, trained.draft).upgrades.shields, 1)
})

test('wheel and pinch keep the world point under the moving gesture even at the zoom limits', () => {
  const view = { x: 90, y: -70, zoom: 2 }
  const from = { x: -180, y: 120 }
  for (const to of [from, { x: 50, y: 210 }]) {
    for (const factor of [0, .1, 1, 1.25, 10, Infinity]) {
      const next = zoomAt(view, from, to, factor)
      assert.equal(next.zoom, Math.min(maxAtlasZoom, Math.max(minAtlasZoom, view.zoom * factor)))
      assert.ok(Math.abs(next.x + to.x / next.zoom - view.x - from.x / view.zoom) < 1e-8)
      assert.ok(Math.abs(next.y + to.y / next.zoom - view.y - from.y / view.zoom) < 1e-8)
    }
  }
})

test('landscape tile count stays bounded while zooming out through every detail level', () => {
  for (let zoom = maxAtlasZoom; zoom >= minAtlasZoom; zoom *= .9) {
    const view = { x: -340_001, y: 1_754_033, zoom }
    const level = atlasTileLevel(zoom)
    for (const scale of [level, level + 2]) {
      const { left, right, top, bottom, size } = tileRange(view, 1440, 900, scale)
      assert.ok((right - left + 1) * (bottom - top + 1) < 110)
      assert.ok(left * size <= view.x - 720 / zoom && (right + 1) * size >= view.x + 720 / zoom)
      assert.ok(top * size <= view.y - 450 / zoom && (bottom + 1) * size >= view.y + 450 / zoom)
    }
  }
})

test('the capital funds both first-expedition recruits for either faction', () => {
  const points = victoryPoints(world.capital, new Map())
  assert.equal(points, 2)
  assert.equal(victoryPoints(world.capital, new Map([[world.capital.id, world.capital]])), 0)
  for (const plan of Object.values(plans)) {
    const initial = []
    const infantry = plan.root.children[0]
    const bow = infantry.children[0]
    const recruited = prepareArmy(plan, initial, points, [infantry.reward, bow.reward])
    assert.equal(recruited.remaining, 0)
    assert.deepEqual(armyFor(plan, initial).roster, [unit.worker])
    const cleared = prepareArmy(plan, initial, points, [bow.reward])
    assert.equal(cleared.remaining, points)
    assert.deepEqual(cleared.draft, initial)
    const army = armyFor(plan, recruited.draft)
    assert.deepEqual(army.roster, [unit.worker, unit.infantry, unit.archer])

    const opening = firstBattle(42)
    const first = worldDistrict(generated, world.sites[1])
    for (const [site, troops] of [[opening, armyFor(plan, [])], [first, army]]) {
      const level = { ...site, ...troops }
      const horde = createHorde(level, 1)
      const id = troops.roster.at(-1)
      const { body } = unitFor(plan.race, id)
      const point = level.terrain.trail.find(({ x, y }) =>
        !obstruction(level, Math.fround(x), Math.fround(y), body.radius)
        && level.buildings.every(building => Math.hypot(x - building.x, y - building.y) > 85)
        && level.towers.every(tower => Math.hypot(x - tower.x, y - tower.y) > 50)
        && level.guards.every(guard => Math.hypot(x - guard.x, y - guard.y) > 50))
      assert.ok(point)
      horde.select(id)
      horde.spawn(point)
      const frame = horde.snapshot()
      assert.equal(frame.data[5], id)
      assert.equal(frame.unitSpecs.player[id].race, plan.race)
      assert.equal(frame.unitSpecs.settlement.every(spec => spec.race === site.race), true)
    }

    const spell = bow.children.find(node => node.branch === 'Spells')
    const advanced = spell.children[0].reward
    const both = prepareArmy(plan, recruited.draft, 2, [spell.reward, advanced])
    assert.equal(armyFor(plan, both.draft).spells.size, 2)
    assert.equal(both.remaining, 0)
    const pruned = prepareArmy(plan, recruited.draft, 2, [advanced])
    assert.deepEqual(pruned.selected, [])
    const short = prepareArmy(plan, recruited.draft, 1, [spell.reward, advanced])
    assert.deepEqual(short.selected, [spell.reward])
  }
})
