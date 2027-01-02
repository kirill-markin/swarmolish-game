import assert from 'node:assert/strict'
import test from 'node:test'
import { armySlot, unitCatalogs } from '../src/content/units.ts'
import { distanceToSegmentSquared } from '../src/terrain.ts'
import { abilityIds, impReward, rewardKey, spellIds } from '../src/progression.ts'
import { prepareUpgrades, routes, upgradePath, upgradeTrees } from '../src/upgrade-draft.ts'
import { branches } from '../src/upgrade-trees/index.ts'
import { upgradeMap, wheelRadius, wizardSkills, width, height, sectors, sectorBearing } from '../src/upgrade-layout.ts'
import { futureBranch } from '../src/future-branches.ts'
import { isPanKey, panFrame } from '../src/input/camera-pan.ts'
import { fitTree, moveTree, zoomTree } from '../src/input/upgrade-view.ts'

test('WASD and arrows pan at the same speed on diagonals and ease to a stop', () => {
  const rest = { x: 0, y: 0 }
  const step = (codes, velocity) => panFrame(new Set(codes.filter(isPanKey)), velocity, 0, 0, 32, 16).velocity
  const right = step(['KeyD'], rest)
  let diagonal = step(['KeyW', 'KeyD'], rest)
  assert.ok(diagonal.x > 0 && diagonal.y < 0)
  assert.deepEqual(diagonal, step(['ArrowUp', 'ArrowRight'], rest))
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - right.x) < 1e-6)
  assert.deepEqual(step(['KeyA', 'ArrowRight', 'KeyS', 'ArrowUp'], rest), rest)
  const released = step([], diagonal)
  assert.ok(released.x > 0 && released.x < diagonal.x)
  for (let i = 0; i < 30; i++) diagonal = step([], diagonal)
  assert.deepEqual(diagonal, rest)
})

test('a phone pinch follows its moving midpoint until the wheel reaches a boundary', () => {
  const frame = { width: 370, height: 640, inset: 5 }
  const fit = fitTree(frame)
  assert.equal(fit.x, frame.inset)
  assert.equal(fit.y + height * fit.scale / 2, frame.height / 2)
  const from = { x: 120, y: 295 }, to = { x: 140, y: 320 }
  const close = zoomTree(frame, fit, 4, from, to)
  assert.equal(close.scale, fit.scale * 4)
  assert.equal(close.x + (from.x - fit.x) * 4, to.x)
  assert.equal(close.y + (from.y - fit.y) * 4, to.y)
  const limit = zoomTree(frame, close, 100, to, to)
  assert.equal(limit.scale, 2)
  assert.deepEqual(moveTree(frame, { ...limit, x: -1e6, y: 1e6 }), { x: frame.width - frame.inset - 2 * width, y: 0, scale: 2 })
  assert.deepEqual(zoomTree(frame, limit, .001, to, from), fit)
})

function side(a, b, point) {
  return (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)
}

test('the tree offers every purchase exactly once with the same prerequisites as the map', () => {
  const expected = Object.values(unitCatalogs).flatMap(({ race, order }) =>
    order.map(({ slot }) => rewardKey({ kind: 'unit', troop: armySlot(race, slot) })))
  expected.push(...Object.keys(abilityIds), ...Object.keys(spellIds))
  const graph = routes(upgradeTrees([impReward], 1))
  const maps = branches().map(upgradeMap)
  const markers = maps.flatMap(({ nodes }) => nodes.slice(1))
  const keys = markers.filter(node => !node.preview).map(node => node.key)
  const previews = new Map(markers.filter(node => node.preview).map(node => [node.key, node.preview.parent]))
  assert.deepEqual(keys.sort(), [...graph.keys()].sort())
  assert.deepEqual([...graph].filter(([, { node }]) => node.reward.kind !== 'training').map(([key]) => key).sort(), expected.sort())
  for (const { from, to } of maps.flatMap(({ edges }) => edges)) {
    if (previews.has(to)) {
      assert.equal(previews.get(to), from)
      assert.ok(!graph.has(to))
      continue
    }
    const { parents } = graph.get(to)
    assert.deepEqual(parents.map(parent => rewardKey(parent.reward)), from === 'player' ? [] : [from])
  }
})

test('a pinned path only charges for unlearned steps outside the current draft', () => {
  const owned = [impReward, { kind: 'spell', id: 'fireball' }]
  const chain = ['arrowStorm', 'armageddon', 'moonfall'].map(id => ({ kind: 'spell', id }))
  const path = rewards => upgradePath('moonfall', new Set(rewards.map(rewardKey)))
  const budget = path(owned).cost
  const draft = prepareUpgrades(owned, budget, chain.slice(0, 2))
  assert.deepEqual(draft.selected, chain.slice(0, 2))
  assert.deepEqual(upgradePath('moonfall', draft.owned), { reward: chain[2], cost: draft.remaining })
  const purchased = prepareUpgrades(owned, budget, chain)
  assert.equal(purchased.remaining, 0)
  assert.equal(path(purchased.draft), undefined)
  assert.equal(upgradePath('armyPortal', new Set()), undefined)
})

test('Kingdom paths follow the wizard to Raise Settlement axis with square turns', () => {
  const { nodes, edges } = upgradeMap('kingdom')
  const points = new Map(nodes.map(({ key, at }) => [key, at]))
  const [x, y] = points.get('player')
  const [u, v] = points.get('raiseSettlement')
  const angle = Math.atan2(v - y, u - x)
  for (const { from, to, via } of edges) {
    assert.notEqual(via.length, 1, `Curve to ${to}`)
    const path = [points.get(from), ...via, points.get(to)]
    for (let i = 1; i < path.length; i++) {
      const dx = path[i][0] - path[i - 1][0], dy = path[i][1] - path[i - 1][1]
      const along = dx * Math.cos(angle) + dy * Math.sin(angle)
      const across = dy * Math.cos(angle) - dx * Math.sin(angle)
      assert.ok(Math.min(Math.abs(along), Math.abs(across)) < 1e-6, `Diagonal to ${to}`)
    }
  }
})

function polyline(a, b, via) {
  if (via.length !== 1) return [a, ...via.map(([x, y]) => ({ x, y })), b]
  const [[x, y]] = via
  const path = [a]
  for (let i = 1; i < 16; i++) {
    const t = i / 16, u = 1 - t
    path.push({ x: u * u * a.x + 2 * t * u * x + t * t * b.x, y: u * u * a.y + 2 * t * u * y + t * t * b.y })
  }
  return [...path, b]
}

function sectorMap(sector, axis) {
  if (branches().includes(sector)) {
    const { nodes, edges } = upgradeMap(sector)
    return { nodes: nodes.slice(1), edges }
  }
  const { nodes, edges } = futureBranch(sector)
  assert.deepEqual(nodes[0].at, [0, 0], `${sector} must start at the wizard`)
  const neighbors = nodes.map(() => [])
  for (const { from, to } of edges) {
    assert.ok(from !== to && !neighbors[from].includes(to), `${sector} repeats a connection`)
    neighbors[from].push(to)
    neighbors[to].push(from)
  }
  const connected = new Set([0])
  for (const i of connected) for (const next of neighbors[i]) connected.add(next)
  assert.equal(connected.size, nodes.length, `${sector} has disconnected nodes`)

  const scale = wheelRadius / 900
  const cos = scale * Math.cos(axis), sin = scale * Math.sin(axis)
  const key = i => i === 0 ? 'player' : `${sector}.${i}`
  return {
    nodes: nodes.map(({ at: [x, y], radius }, i) => ({
      key: key(i), at: [width / 2 + x * cos - y * sin, height / 2 + x * sin + y * cos], radius: radius * scale,
    })).slice(1),
    edges: edges.map(({ from, to }) => ({ from: key(from), to: key(to), via: [] })),
  }
}

test('the full wheel fits its rim and paths meet only at shared endpoints', () => {
  const maps = [upgradeMap('army')]
  for (const [index, [sector]] of sectors.entries()) {
    const axis = sectorBearing(index) * Math.PI / 180
    const map = sectorMap(sector, axis)
    maps.push(map)
    for (const { key, at: [x, y], radius } of map.nodes) {
      const dx = x - width / 2, dy = y - height / 2
      const outward = dx * Math.cos(axis) + dy * Math.sin(axis)
      const across = dy * Math.cos(axis) - dx * Math.sin(axis)
      const half = Math.PI / sectors.length
      assert.ok(outward * Math.sin(half) - Math.abs(across) * Math.cos(half) >= radius, `${key} leaves its sector`)
    }
  }
  const points = new Map()
  for (const marker of [...maps.flatMap(map => map.nodes), ...wizardSkills]) {
    const { key, at: [x, y], radius } = marker
    assert.ok(Math.hypot(x - width / 2, y - height / 2) + radius <= wheelRadius, `${key} crosses the rim`)
    assert.ok(!points.has(key), `Duplicate node ${key}`)
    for (const other of points.values()) {
      assert.ok(Math.hypot(x - other.x, y - other.y) >= radius + other.radius, `${key} overlaps ${other.key}`)
    }
    points.set(key, { key, x, y, radius })
  }
  const segments = []
  for (const { from, to, via } of maps.flatMap(map => map.edges)) {
    const path = polyline(points.get(from), points.get(to), via)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      for (const point of points.values()) {
        if (point.key === from || point.key === to) continue
        assert.ok(distanceToSegmentSquared(point, a, b) >= point.radius ** 2, `${from} → ${to} hits ${point.key}`)
      }
      for (const [c, d, previous] of segments) {
        const crosses = side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
        assert.ok(!crosses, `Path to ${to} crosses path to ${previous}`)
      }
      segments.push([a, b, to])
    }
  }
})
