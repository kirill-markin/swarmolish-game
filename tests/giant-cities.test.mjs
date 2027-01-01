import assert from 'node:assert/strict'
import test from 'node:test'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { ground } from '../src/content/ground.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { cityBridges } from '../src/generation/city-river.ts'
import { giantCapacity } from '../src/generation/settlement-size.ts'
import { atlasPlan, materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { worldDistrict } from '../src/generation/world-settlements.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'
import { cellAt, obstruction } from '../src/terrain.ts'
import { siteSpec } from '../src/world.ts'

test('faction capitals share their wards, landscape and defenders across atlas, battle and checkpoint', () => {
  const seed = 0, layout = 10
  const plan = planWorld(seed, layout)
  const world = materializeWorld(plan)
  const atlas = materializeWorld(atlasPlan(plan))
  const campaign = campaignSites(plan)
  const capitals = plan.sites.filter(s => s.giant)
  assert.deepEqual(new Set(capitals.map(s => s.race)), new Set(['humans', 'demons']))
  assert.equal(capitals.length, 3)
  assert.deepEqual(new Set(capitals.map(s => s.landmark.kind)), new Set(['peak', 'river', 'lava']))
  for (const site of capitals) {
    const level = worldDistrict(world, site)
    const buildings = [...level.buildings, ...level.towers]
    assert.ok(buildings.length >= 500 && buildings.length <= giantCapacity)
    const parcel = campaign.guardianParcel(site)
    assert.ok(buildings.every(p => parcel.contains(site.x + p.x, site.y + p.y)))
    const guardians = level.guards.filter(g => g.creature.art === 'legendary')
    assert.equal(guardians.length, 2)
    assert.notDeepEqual(guardians[0].patrol, guardians[1].patrol)
    const marker = site.landmark
    const terrain = { lava: ground.lava, peak: ground.mountain, river: ground.water }
    assert.equal(level.terrain.cells[cellAt(level, marker.x - site.x, marker.y - site.y)], terrain[marker.kind])
    const trade = { lava: 'smithy', peak: 'chapel', river: 'market' }
    assert.ok(buildings.some((p, i) => siteSpec(level, i).art === trade[marker.kind]
      && Math.hypot(site.x + p.x - marker.x, site.y + p.y - marker.y) < site.wards[0].radius))
    for (const { a, b } of cityBridges(site)) {
      for (let i = 0; i <= 16; i++) {
        const x = a.x + (b.x - a.x) * i / 16, y = a.y + (b.y - a.y) * i / 16
        assert.ok(atlas.bridgeAt(x, y) > 0)
        assert.equal(obstruction(level, x - site.x, y - site.y, 15), undefined)
      }
    }
    const progress = { seed, layout, battle: site }
    const arena = recordBattleArena(progress, level)
    assert.deepEqual(recordBattleArena(progress, restoreBattleArena(arena)), arena)
    assert.throws(() => restoreBattleArena({ ...arena, layout: 9 }), /invalid width/)
  }
})
