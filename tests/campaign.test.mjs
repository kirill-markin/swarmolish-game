import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec } from '../src/campaign-codec.ts'
import { normalizeLegacyCampaign } from '../src/legacy-campaign-save.ts'
import { readinessWarning } from '../src/battle-readiness.ts'
import { freshCampaign, InvalidCampaignSave } from '../src/campaign-save.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { battleBearings, createKingdom, frontier } from '../src/generation/campaign.ts'
import { battlefield } from '../src/generation/level.ts'
import { battleSetting, createOpening } from '../src/generation/campaign-base.ts'
import { openingLevel } from '../src/generation/opening-level.ts'
import { along, district, ridge, roadSurface, shore } from '../src/generation/roads.ts'
import { atlasWindow, fitAtlas, maxAtlasZoom, minAtlasZoom, previewFullZoom, previewRevealZoom, previewSwitchZoom,
  settlePreviewZoom, zoomAt, zoomTowardSettlement } from '../src/input/atlas.ts'
import { adjustDebugPoints, armyFor, openingMilestones, openingRecruited, plans, siegeRecruit, upgradeTree, victoryPoints } from '../src/progression.ts'
import { prepareArmy } from '../src/upgrade-draft.ts'
import { atlasGround } from '../src/rendering/atlas-ground.ts'
import { atlasTileLevel, tileRange } from '../src/rendering/atlas-tiles.ts'
import { kingdomOutline } from '../src/rendering/campaign.ts'
import { grain } from '../src/rendering/contour.ts'
import { previewRaster } from '../src/rendering/preview-frame.ts'
import { previewCoverage, previewRoads, previewScale } from '../src/rendering/preview-surroundings.ts'
import { coversPreview, nearestSettlement, previewSite, previewViewArea } from '../src/settlement-preview.ts'
import { obstruction } from '../src/terrain.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { projection, radius } from '../src/world.ts'

test('a single route through five battles opens into a choice of roads', () => {
  for (const seed of [0, 42, 318, 0xffffffff]) {
    const world = createKingdom(seed, 1)
    const owned = new Map()
    assert.equal(world.trail[0], world.capital)
    assert.deepEqual(world.trail.map(s => s.difficulty), [1, 2, 3, 4, 5])
    assert.deepEqual(world.trail.map(s => s.kind), ['Farmstead', 'Village', 'Town', 'City', 'Castle'])
    for (const site of world.trail) {
      assert.deepEqual(frontier(world, owned), new Set([site.id]))
      owned.set(site.id, site)
    }
    const open = frontier(world, owned)
    assert.ok(open.size >= 3)
    const next = world.neighbors(world.trail.at(-1)).find(n => open.has(n.id))
    owned.set(next.id, next)
    open.delete(next.id)
    const expanded = frontier(world, owned)
    assert.ok(!expanded.has(next.id))
    for (const id of open) assert.ok(expanded.has(id))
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
  const seed = 1
  const coordinates = ({ col, row }) => ({ col, row })
  const engineer = { kind: 'unit', troop: unit.engineer }
  for (const [version, layout, race] of [[2, 1, 'humans'], [3, 1, 'demons'], [3, 2, 'humans'], [3, 2, 'demons']]) {
    const world = createKingdom(seed, layout)
    const owned = world.trail.map(coordinates)
    const castle = world.trail.at(-1)
    const checkpoint = world.roads(castle).map(({ a, b }) => a.id === castle.id ? b : a)
      .find(site => site.difficulty > 5)
    assert.ok(checkpoint)
    const battle = coordinates(checkpoint)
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
    const resumed = createKingdom(restored.seed, restored.layout)
    const level = battlefield(resumed, resumed.at(restored.battle.col, restored.battle.row))
    assert.deepEqual(level, battlefield(world, checkpoint))
    assert.equal(readinessWarning(level, army), '')
    const bow = upgradeTree(plan, restored.rewards, restored.points).children[0].children[0]
    const node = bow.children.find(node => node.reward.troop === unit.engineer)
    assert.equal(node.rank, 1)
    assert.equal(node.available, false)
  }
})

test('restoring an earned siege recruit works before its purchase prerequisite is learned', () => {
  const saved = freshCampaign(42, true)
  const world = createKingdom(saved.seed, 1)
  const owned = world.trail.map(({ col, row }) => ({ col, row }))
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

test('a kingdom of adjacent settlements has one dashed perimeter in the player color', () => {
  for (const seed of [0, 42, 318, 0xffffffff]) {
    const world = createKingdom(seed, 1)
    const owned = new Map(world.trail.map(site => [site.id, site]))
    const color = '#b7a3d8'
    const map = kingdomOutline(world, owned, color).markup
    const dashes = map.match(/<g class="kingdom-dashes">\s*<path stroke="#342333" d="([^"]*)"\/>\s*<path stroke="([^"]*)" d="([^"]*)"\/>/)
    assert.ok(dashes)
    assert.equal(dashes[1], dashes[3])
    assert.equal(dashes[2], color)
    assert.equal(dashes[3].match(/M/g).length, 1)
    assert.ok(dashes[3].endsWith('Z'))
  }
})

test('different settlements of equal difficulty pay separately and only once', () => {
  const world = createKingdom(42, 1)
  const a = world.at(0, 1), b = world.at(-1, 1)
  assert.equal(a.difficulty, b.difficulty)
  const owned = new Map([[a.id, a]])
  assert.equal(victoryPoints(a, owned), 0)
  assert.equal(victoryPoints(b, owned), 1)
  owned.set(b.id, b)
  assert.equal(victoryPoints(b, owned), 0)
})

test('settlement ranks rise with difficulty in both lands', () => {
  const world = createKingdom(318, 1)
  const kindsByDifficulty = [
    'City', 'Castle', 'Castle', 'Castle', 'Stronghold', 'Stronghold', 'Stronghold', 'Stronghold', 'Fortress',
  ]
  const racesByRank = new Map()
  for (let row = -8; row <= 8; row++) {
    for (let col = -8; col <= 8; col++) {
      const { difficulty, kind, race } = world.at(col, row)
      if (difficulty < 4) continue
      assert.equal(kind, kindsByDifficulty[Math.min(difficulty, 12) - 4])
      if (!racesByRank.has(kind)) racesByRank.set(kind, new Set())
      racesByRank.get(kind).add(race)
    }
  }
  for (const kind of new Set(kindsByDifficulty)) {
    assert.deepEqual(racesByRank.get(kind), new Set(['humans', 'demons']))
  }
})

test('debug points can fund upgrades alongside settlement points and be removed down to zero', () => {
  const plan = plans.humans
  const capital = createKingdom(42, 1).capital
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

test('sparse roads connect entire districts and steer around ridges and lakes', () => {
  for (const seed of [318, 0, 0xffffffff]) {
    const world = createKingdom(seed, 1)
    const span = 3 * district
    const inside = site => Math.max(Math.abs(site.col), Math.abs(site.row)) < span / 2
    const seen = new Map([[0, world.capital]])
    let degree = 0, peaks = 0, lakes = 0
    for (const site of seen.values()) {
      const roads = world.roads(site)
      degree += roads.length
      const linked = new Set()
      for (const road of roads) {
        const next = road.a.id === site.id ? road.b : road.a
        assert.ok(world.roads(next).includes(road))
        assert.ok(!linked.has(next.id))
        linked.add(next.id)
        if (inside(next)) seen.set(next.id, next)
      }
      for (const n of world.neighbors(site)) {
        if (linked.has(n.id)) continue
        const height = world.height((site.x + n.x) / 2, (site.y + n.y) / 2)
        if (height > ridge) peaks++
        if (height < shore) lakes++
      }
    }
    assert.equal(seen.size, span * span)
    assert.ok(degree > 2 * seen.size && degree < 3 * seen.size)
    assert.ok(peaks > 0 && lakes > 0)
  }
})

test('roads and advertised battles stay fixed after exploring beyond the cache', () => {
  const world = createKingdom(318, 1)
  const roads = world.trail.map(world.roads)
  for (let i = 1; i < 100; i++) world.roads(world.at(i * district, -i * district))
  assert.deepEqual(world.trail.map(world.roads), roads)
  for (const site of [...world.trail, world.at(-3, 5), world.at(9, -4)]) {
    const battle = battlefield(world, site)
    assert.deepEqual(world.at(site.col, site.row), site)
    assert.equal(battle.number, site.difficulty)
    assert.equal(battle.race, site.race)
    assert.equal(battle.biome, site.biome)
    assert.equal(battle.seed, site.seed)
  }
})

test('battle paths cross the forest edge in the directions of the settlement roads', () => {
  for (const seed of [0, 1, 42, 318, 0xffffffff]) {
    const world = createKingdom(seed, 1)
    for (const site of [...world.trail, world.at(-3, 5), world.at(9, -4)]) {
      const level = battlefield(world, site)
      const { width, height, terrain } = level
      const roads = world.roads(site)
      const edge = terrain.trail.filter(({ x, y }) =>
        Math.abs(Math.max(Math.abs(x) * 2 / width, Math.abs(y) * 2 / height) - 1) < 1e-9)
      assert.equal(new Set(edge.map(({ x, y }) => JSON.stringify([x, y]))).size, roads.length)
      for (const road of roads) {
        const near = along(road, road.a.id === site.id ? .15 : .85)
        const dx = near.x - site.x, dy = near.y - site.y
        const reach = 1 / Math.max(Math.abs(2 * dx / width), Math.abs(2 * dy / height))
        assert.ok(edge.some(p => Math.hypot(p.x - dx * reach, p.y - dy * reach) < 1e-9))
        const beyond = reach + 100 / Math.hypot(dx, dy)
        assert.ok(terrain.trail.some(p => Math.hypot(p.x - dx * beyond, p.y - dy * beyond) < 2.1))
      }
      for (const { x, y } of terrain.trail) {
        if (Math.abs(x) + radius > width / 2 || Math.abs(y) + radius > height / 2) continue
        assert.equal(obstruction(level, x, y, radius), undefined)
      }
    }
  }
})

test('settlements stay on dry banks and roads bridge some channels while leaving gaps elsewhere', () => {
  for (const seed of [0, 42, 318, 0xffffffff]) {
    const world = createKingdom(seed, 1)
    let bridges = 0, gaps = 0
    for (let row = -5; row <= 5; row++) {
      for (let col = -5; col <= 5; col++) {
        const site = world.at(col, row)
        assert.ok(world.river(site.x, site.y) <= -14)
        const roads = world.roads(site)
        for (const road of roads.filter(road => road.a.id === site.id)) {
          const surface = roadSurface(road, world.river)
          assert.equal(surface.ground.length, surface.bridges.length + 1)
          for (const [i, span] of surface.bridges.entries()) {
            assert.ok(world.river(span[0].x, span[0].y) < 0)
            assert.ok(world.river(span.at(-1).x, span.at(-1).y) < 0)
            assert.ok(span.some(p => world.river(p.x, p.y) > 0))
            assert.deepEqual(surface.ground[i].at(-1), span[0])
            assert.deepEqual(surface.ground[i + 1][0], span.at(-1))
            bridges++
          }
        }
        for (const other of world.neighbors(site).filter(n => n.id > site.id)) {
          if (roads.some(road => road.a.id === other.id || road.b.id === other.id)) continue
          for (let i = 1; i < 16; i++) {
            const t = i / 16
            if (world.river(site.x * (1 - t) + other.x * t, site.y * (1 - t) + other.y * t) > 0) {
              gaps++
              break
            }
          }
        }
      }
    }
    assert.ok(bridges > 0)
    assert.ok(gaps > bridges)
  }
})

test('neighboring atlas tiles agree on terrain relief and materials across their seam', () => {
  for (const layout of [1, 2]) {
    const world = createKingdom(318, layout)
    const noise = grain(world.seed)
    const west = atlasGround(world, noise, { left: -256, top: -128, size: 256 })
    const east = atlasGround(world, noise, { left: 0, top: -128, size: 256 })
    for (let x = -16; x <= 16; x++) {
      for (let y = -128; y < 128; y++) {
        assert.equal(west.rise(x, y), east.rise(x, y))
        assert.equal(west.color(x, y), east.color(x, y))
      }
    }
  }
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

test('Fit my kingdom puts the whole perimeter inside the space between the HUD panels', () => {
  const world = createKingdom(318, 1)
  const sites = [...world.trail, world.at(4, -2)]
  const owned = new Map(sites.map(site => [site.id, site]))
  const { bounds } = kingdomOutline(world, owned, '#b7a3d8')
  for (const viewport of [
    { left: -550, right: 550, top: -250, bottom: 270 },
    { left: -145, right: 145, top: -245, bottom: 305 },
    { left: -250, right: 250, top: -75, bottom: 105 },
  ]) {
    const view = fitAtlas(bounds, viewport, 2.15)
    const window = atlasWindow(view, viewport)
    assert.ok(view.zoom < 2.15)
    assert.ok(bounds.left >= window.left - 1e-9 && bounds.right <= window.right + 1e-9)
    assert.ok(bounds.top >= window.top - 1e-9 && bounds.bottom <= window.bottom + 1e-9)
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

test('zoom previews follow the pointing position and can inspect owned and remote settlements', () => {
  const world = createKingdom(318, 1)
  const owned = world.capital
  const remote = world.at(5, 3)
  const sites = [owned, remote]
  const aim = { x: 290, y: -160 }
  for (const site of sites) {
    const zoom = 8
    const view = { x: site.x - aim.x / zoom, y: site.y * projection - aim.y / zoom, zoom }
    assert.equal(previewSite(view, aim, sites, undefined), site)
    assert.equal(previewSite({ ...view, x: view.x + 52 }, aim, sites, site), site)
    assert.equal(previewSite({ ...view, x: view.x + 90 }, aim, sites, site), undefined)
    assert.equal(previewSite({ ...view, zoom: 2 }, aim, sites, site), undefined)
  }
})

test('zooming between settlements picks the nearest site in the projected atlas', () => {
  for (const seed of [0, 7, 318]) {
    const world = createKingdom(seed, 1)
    for (const [col, row] of [[0, 0], [19, -31], [-23, 8]]) {
      const a = world.at(col, row), b = world.at(col - 1, row)
      const point = { x: .53 * a.x + .47 * b.x, y: (.53 * a.y + .47 * b.y) * projection }
      const sites = []
      for (let r = row - 4; r <= row + 4; r++) {
        for (let c = col - 4; c <= col + 4; c++) sites.push(world.at(c, r))
      }
      const distance = site => Math.hypot(site.x - point.x, site.y * projection - point.y)
      const nearest = sites.sort((a, b) => distance(a) - distance(b))[0]
      assert.ok(distance(nearest) > 45)
      assert.equal(nearestSettlement(world, point).id, nearest.id)
    }
  }
  const world = createKingdom(318, 2)
  for (const point of [{ x: 319, y: -320 * projection }, { x: -2561, y: 968 * projection }]) {
    const distance = site => Math.hypot(site.x - point.x, site.y * projection - point.y)
    const y = point.y / projection
    const [nearest] = world.sitesIn(point.x - 640, y - 640, point.x + 640, y + 640)
      .sort((a, b) => distance(a) - distance(b))
    assert.ok(distance(nearest) < 640 * projection)
    assert.equal(nearestSettlement(world, point).id, nearest.id)
  }
})

test('a close frame can be prepared under the pointer and must cover the whole viewport', () => {
  const view = { x: 14, y: 29, zoom: 3.5 }
  const aim = { x: 321, y: -110 }
  const area = previewViewArea(view, aim, 1440, 900)
  const entry = zoomAt(view, aim, aim, previewSwitchZoom / view.zoom)
  assert.equal(area.left, entry.x - 720 / previewSwitchZoom)
  assert.equal(area.top, entry.y - 450 / previewSwitchZoom)
  const raster = previewRaster(area, .16)
  assert.ok(coversPreview(raster.area, area))
  assert.ok(!coversPreview(raster.area, { ...area, right: area.right + 4 }))
  const wide = previewRaster({ left: 0, top: 0, right: 1320, bottom: 910 }, .13)
  assert.ok(wide.cols * wide.rows <= 2_000_000)
  assert.ok(coversPreview(wide.area, { left: 0, top: 0, right: 1320, bottom: 910 }))
})

test('a capital preview on an island preserves the atlas shore and joins the existing road', () => {
  const world = createKingdom(7, 1)
  const site = world.capital
  const level = battlefield(world, site)
  const scale = previewScale(level)
  const halfWidth = level.width / 2 + 128, halfHeight = Math.ceil(level.height * projection / 2) + 128
  const coverage = previewCoverage(world, site, level, scale, halfWidth, halfHeight)
  const ground = atlasGround(world, grain(world.seed), { left: -85, top: -85, size: 170 })
  assert.equal(coverage({ x: 0, y: 0 }), 1)
  for (const [x, y] of [[30, 0], [-30, 0], [0, 22], [0, -22]]) {
    assert.ok(ground.wetness(x, y) > 0)
    assert.equal(coverage({ x: x / scale, y: y / scale }), 0)
  }
  for (const x of [-halfWidth, halfWidth]) {
    for (const y of [-halfHeight, halfHeight]) assert.equal(coverage({ x, y }), 0)
  }

  const [road] = world.roads(site)
  const curve = Array.from({ length: 257 }, (_, i) => along(road, i / 256))
  const [bearing] = battleBearings(world, site)
  const length = Math.hypot(bearing.x, bearing.y)
  const edge = length / Math.max(Math.abs(2 * bearing.x / level.width), Math.abs(2 * bearing.y / level.height))
  const aligned = previewRoads(world, site, level, scale)
  let joined = 0
  for (const [i, point] of level.terrain.trail.entries()) {
    if (Math.hypot(point.x, point.y) < 160) assert.equal(aligned[i], point)
    const distance = (point.x * bearing.x + point.y * bearing.y) / length
    if (distance < edge + 25 || distance > edge + 65) continue
    assert.ok(curve.some(p => Math.hypot(p.x - site.x - aligned[i].x * scale, p.y - site.y - aligned[i].y * scale) < .7))
    joined++
  }
  assert.ok(joined > 2)
})

test('settlement zoom absorbs a fast entry and keeps moving with further input', () => {
  assert.equal(zoomTowardSettlement(2, 2, 100), previewFullZoom)
  assert.equal(settlePreviewZoom(5.1, 1), previewFullZoom)
  assert.ok(settlePreviewZoom(6.7, -1) < previewRevealZoom)
  assert.equal(settlePreviewZoom(2.4, 1), 2.4)
  assert.equal(settlePreviewZoom(9, -1), 9)
  let zoom = previewFullZoom
  for (let i = 0; i < 50 && zoom < maxAtlasZoom; i++) {
    const next = zoomTowardSettlement(zoom, zoom, 1.18)
    assert.ok(next > zoom)
    if (i === 0) assert.ok(next < zoom * 1.08)
    zoom = next
  }
  assert.equal(zoom, maxAtlasZoom)
})

test('the capital funds both first-expedition recruits for either faction', () => {
  const world = createKingdom(42, 1)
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

    const opening = battlefield(world, world.capital)
    const first = battlefield(world, world.trail[1])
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

test('the campaign generator rejects an unsupported layout', () => {
  for (const layout of [undefined, '2', 3]) assert.throws(() => createKingdom(42, layout), /Unknown campaign layout/)
})

test('regional maps mix riverside towns, pass forts and farms and keep the opening approachable', () => {
  for (const seed of [0, 42, 318, 0xffffffff]) {
    const world = createKingdom(seed, 2)
    const legacy = createKingdom(seed, 1)
    const opening = createOpening(seed)
    const battle = openingLevel(seed, battleSetting(opening, opening.capital))
    for (const kingdom of [legacy, world]) {
      assert.deepEqual(opening.capital, kingdom.capital)
      assert.deepEqual(battleBearings(opening, opening.capital), battleBearings(kingdom, kingdom.capital))
      assert.deepEqual(battle, battlefield(kingdom, kingdom.capital))
    }
    const owned = new Map()
    for (const [i, site] of world.trail.entries()) {
      assert.deepEqual(frontier(world, owned), new Set([site.id]))
      assert.deepEqual(world.at(site.col, site.row), site)
      assert.equal(site.difficulty, i + 1)
      assert.equal(site.seed, legacy.trail[i].seed)
      owned.set(site.id, site)
    }
    assert.ok(frontier(world, owned).size >= 3)
    const limit = 1600
    const sites = world.sitesIn(-limit, -limit, limit, limit)
    const kinds = new Set(sites.map(site => site.kind))
    const market = sites.filter(site => !owned.has(site.id) && site.kind === 'City')
    const forts = sites.filter(site => !owned.has(site.id) && ['Castle', 'Stronghold', 'Fortress'].includes(site.kind))
    assert.ok(sites.length < legacy.sitesIn(-limit, -limit, limit, limit).length * .5)
    assert.ok(kinds.has('Village') && kinds.has('Farmstead'))
    assert.ok(market.some(site => world.river(site.x, site.y) > -65))
    assert.ok(forts.length >= 2 && forts.every(site => world.roads(site).length >= 2))
    assert.ok(sites.some(site => site.kind === 'Village' && site.difficulty > 8))
    const gaps = sites.map(a => Math.min(...sites.filter(b => a.id !== b.id).map(b => Math.hypot(a.x - b.x, a.y - b.y))))
    assert.ok(Math.min(...gaps) < 100 && Math.max(...gaps) > 200)
    assert.ok(sites.every(site => owned.has(site.id) || world.river(site.x, site.y) <= -12))
    assert.notDeepEqual(sites.map(({ x, y }) => [x, y]), createKingdom(seed + 47, 2)
      .sitesIn(-limit, -limit, limit, limit).map(({ x, y }) => [x, y]))
  }
})

test('regional road and territory queries agree across view boundaries and cache eviction', () => {
  const size = 1600
  const world = createKingdom(42, 2)
  const sites = world.sitesIn(-size, -size, size, size)
  assert.deepEqual(sites, createKingdom(42, 2).sitesIn(-size, -size, size, size))
  const expected = new Set(sites.map(site => site.id))
  const visited = new Map([[world.capital.id, world.capital]])
  for (const site of visited.values()) {
    for (const road of world.roads(site)) {
      const next = road.a.id === site.id ? road.b : road.a
      if (expected.has(next.id)) {
        assert.ok(world.roads(next).includes(road))
        visited.set(next.id, next)
      }
    }
  }
  assert.deepEqual(new Set(visited.keys()), expected)

  const roadsNear = world.roadsIn(-320, -320, 320, 320)
  const across = roadsNear.find(({ a, b }) => Math.hypot(a.x - b.x, a.y - b.y) > 160)
  const { x, y } = along(across, .5)
  const visible = world.sitesIn(x - 10, y - 10, x + 10, y + 10)
  assert.ok(!visible.some(site => site.id === across.a.id || site.id === across.b.id))
  assert.ok(world.roadsIn(x - 10, y - 10, x + 10, y + 10).includes(across))
  const halves = new Set([...world.roadsIn(-320, -320, 0, 320), ...world.roadsIn(0, -320, 320, 320)])
  assert.deepEqual(halves, new Set(roadsNear))
  const owned = new Map(world.trail.map(site => [site.id, site]))
  const map = kingdomOutline(world, owned, '#b7a3d8').markup
  const border = map.match(/<g class="kingdom-dashes">\s*<path stroke="#342333" d="([^"]*)"\/>/)[1]
  assert.equal(border.match(/M/g).length, 1)
  assert.ok(border.endsWith('Z'))
  for (let i = 1; i < 80; i++) world.roadsIn(i * 640, -i * 640, i * 640 + 160, -i * 640 + 160)
  assert.deepEqual(world.sitesIn(-size, -size, size, size), sites)
  assert.deepEqual(world.roadsIn(-320, -320, 320, 320), roadsNear)
})
