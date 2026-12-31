import assert from 'node:assert/strict'
import test from 'node:test'
import { races } from '../src/content/races.ts'
import { armySlot, unit, unitCatalogs } from '../src/content/units.ts'
import { distanceToSegmentSquared } from '../src/terrain.ts'
import { abilityIds, openingMilestones, rewardKey, spellIds, upgradeIds, upgradeTrees } from '../src/progression.ts'
import { campaignPlans, prepareUpgrades, routes } from '../src/upgrade-draft.ts'
import { sectors, upgradeMap, wheelRadius, wizardSkills } from '../src/upgrade-layout.ts'

function side(a, b, point) {
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)
}

const branches = sectors.filter(Boolean)
for (const primary of Object.keys(races)) {
  test(`${primary} start offers every recruit and shared purchase exactly once`, () => {
    const expected = Object.values(unitCatalogs).flatMap(({ race, order }) =>
      order.map(({ slot }) => rewardKey({ kind: 'unit', troop: armySlot(primary, race, slot) })))
    expected.push(...Object.keys(abilityIds), ...Object.keys(upgradeIds), ...Object.keys(spellIds))
    const roots = upgradeTrees(campaignPlans[primary], [], 1)
    const live = branches.flatMap(sector => upgradeMap(primary, sector).nodes.filter(node => !node.preview && node.key !== 'player'))
    assert.deepEqual(live.map(node => node.key).sort(), expected.sort())
    assert.deepEqual([...routes(roots).keys()].sort(), expected)
  })

  test(`${primary} start can combine recruits and spells in one purchase with a single balance`, () => {
    const archers = Object.keys(races).map(race => ({ kind: 'unit', troop: armySlot(primary, race, unit.archer) }))
    const spells = ['haste', 'fury', 'aegis'].map(id => ({ kind: 'spell', id }))
    const other = primary === 'demons' ? 'humans' : 'demons'
    const choices = [{ kind: 'unit', troop: armySlot(primary, other, unit.worker) }, ...archers, ...spells]
    const purchase = prepareUpgrades(campaignPlans[primary], [], choices.length, [...choices, { kind: 'ability', id: 'reserves' }], openingMilestones.factionChoice)
    assert.deepEqual(purchase.draft, choices)
    assert.equal(purchase.remaining, 0)
    assert.equal([...routes(purchase.trees).values()].some(({ node }) => node.available), false)
  })
}

for (const race of branches) {
  test(`${race} upgrade nodes fit the map and paths meet only at shared endpoints`, () => {
    const { width, height, nodes, edges } = upgradeMap('demons', race)
    const roots = upgradeTrees(campaignPlans.demons, [], 1).map(node => rewardKey(node.reward))
    assert.deepEqual(edges.filter(edge => edge.from === 'player').map(edge => edge.to).sort(),
      nodes.filter(node => roots.includes(node.key)).map(node => node.key).sort())
    const points = new Map()
    for (const marker of [...nodes, ...wizardSkills]) {
      const { key, at: [x, y], radius } = marker
      if (key !== 'player' && !wizardSkills.includes(marker)) {
        const dx = x - width / 2, dy = y - height / 2
        const axis = sectors.indexOf(race) * 2 * Math.PI / 5
        const outward = dx * Math.sin(axis) - dy * Math.cos(axis)
        const across = dx * Math.cos(axis) + dy * Math.sin(axis)
        const clearance = outward * Math.sin(Math.PI / 5) - Math.abs(across) * Math.cos(Math.PI / 5)
        assert.ok(clearance >= radius, `${key} leaves its sector`)
        assert.ok(Math.hypot(dx, dy) + radius <= wheelRadius, `${key} crosses the rim`)
      }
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
