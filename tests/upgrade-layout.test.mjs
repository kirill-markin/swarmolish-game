import assert from 'node:assert/strict'
import test from 'node:test'
import { races } from '../src/content/races.ts'
import { distanceToSegmentSquared } from '../src/terrain.ts'
import { plans, rewardKey, upgradeTree } from '../src/progression.ts'
import { campaignPlans, routes } from '../src/upgrade-draft.ts'
import { upgradeMap } from '../src/upgrade-layout.ts'

function side(a, b, point) {
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)
}

for (const race of Object.keys(races)) {
  test(`${race} routes cover every registered purchase and exclude previews`, () => {
    const keys = plan => routes(upgradeTree(plan, [], 1)).map(({ node }) => rewardKey(node.reward)).sort()
    const live = upgradeMap(race).nodes.filter(node => !node.preview && node.key !== 'player')
    assert.deepEqual(live.map(node => node.key).sort(), keys(campaignPlans[race]))
    assert.deepEqual(keys(campaignPlans[race]), keys(plans[race]))
  })

  test(`${race} upgrade nodes fit the map and paths meet only at shared endpoints`, () => {
    const { width, height, nodes, edges } = upgradeMap(race)
    assert.ok(edges.length > 0, 'Missing upgrade paths')
    const points = new Map()
    for (const { key, at: [x, y], radius } of nodes) {
      assert.ok(!points.has(key), `Duplicate node ${key}`)
      assert.ok(radius > 0 && Math.min(x, y, width - x, height - y) >= radius, `Clipped node ${key}`)
      for (const other of points.values()) {
        assert.ok(Math.hypot(x - other.x, y - other.y) >= radius + other.radius, `${key} overlaps ${other.key}`)
      }
      points.set(key, { key, x, y, radius })
    }

    const segments = []
    for (const { from, to } of edges) {
      const a = points.get(from), b = points.get(to)
      const path = `${from} → ${to}`
      assert.ok(a && b && a !== b, `Invalid path ${path}`)
      // Collinear overlaps put an unrelated endpoint on the path unless both endpoints match.
      for (const point of points.values()) {
        if (point === a || point === b) continue
        assert.ok(distanceToSegmentSquared(point, a, b) >= point.radius ** 2, `${path} hits ${point.key}`)
      }
      for (const [c, d] of segments) {
        assert.ok(!(a === c && b === d || a === d && b === c), `Duplicate path ${path}`)
        const crosses = side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
        assert.ok(!crosses, `${path} crosses ${c.key} → ${d.key}`)
      }
      segments.push([a, b])
    }
  })
}
