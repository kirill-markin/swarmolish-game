import assert from 'node:assert/strict'
import test from 'node:test'
import { disasterWindow } from '../src/rendering/disaster-window.ts'
import { projection } from '../src/world-core.ts'
import { createDisasterFrame, createImpactFrame } from '../src/rendering/disaster-frame.ts'
import { createArmyHorde } from '../src/simulation/horde.ts'
import { armySlot, unit } from '../src/content/units.ts'
import { settlementUnit } from '../src/content/creatures.ts'
import { materialId } from '../src/content/materials.ts'
import { citySections } from '../src/city-wall.ts'
import { createDefenses } from '../src/rendering/defenses.ts'
import { visibleProps } from '../src/rendering/prop-layout.ts'

function frozenBattle() {
  const site = { id: 1, x: 510, y: 120 }
  const neighbor = { id: 2, x: 710, y: 120 }
  const slot = armySlot('humans', unit.worker)
  const level = {
    seed: 52, version: 30, number: 2, width: 768, height: 528, race: 'humans', roster: [slot],
    buildings: [0, 60].map(x => ({ kind: 'hut', maxHp: 1200, x, y: 0 })), towers: [],
    guards: [{ x: -40, y: 0, creature: settlementUnit('demons', unit.worker) }],
  }
  const battle = createArmyHorde(level, 1)
  assert.ok(battle.spawn({ x: -90, y: 0 }))
  const frame = battle.snapshot()
  const shot = { x: -300, y: 0, toX: 120, toY: 0, flightTicks: 10, impact: frame.tick + 5 }
  frame.arrows = [shot]
  frame.neighbors = [{ id: 2, frame: battle.snapshot() }]
  const troops = [{ x: 540, y: 120 }, { x: 850, y: 120 }]
  const field = { districts: new Map([[2, { site: neighbor, level }]]) }
  return { site, level, frame, field, troops, shot }
}

test('the frozen battle projects a wave or vortex in world coordinates without changing the saved units', () => {
  const { site, level, frame, field, troops, shot } = frozenBattle()
  const project = spell => createDisasterFrame({ ...site, spell, radius: 120 }, frame, site, level, field, troops)
  const wave = project('cataclysm')
  const front = wave(.4)
  assert.deepEqual(front.frame.hp, [0, 1200])
  assert.equal(front.frame.guards[0].hp, 0)
  assert.equal(front.frame.wave(-90, 0), false)
  assert.equal(front.troops.length, 1)
  assert.equal(wave(1).frame.wave(-90, 0), true)
  assert.deepEqual(wave(1).frame.neighbors[0].frame.hp, [1200, 1200])
  const vortex = project('blackHole')
  const halfway = vortex(.5)
  assert.equal(halfway.frame.data[0], 45)
  assert.equal(halfway.frame.neighbors[0].frame.data[0], -255)
  assert.equal(halfway.frame.pulled.get(shot).x, 45)
  assert.equal(halfway.troops[0].x, 495)
  assert.equal(halfway.troops[1].x, 850)
  assert.equal(vortex(1).frame.data[0], 0)
  assert.deepEqual(frame.hp, [1200, 1200])
  assert.equal(frame.data[0], -90)
  assert.ok(frame.guards[0].hp)
  assert.equal(troops[0].x, 540)
})

test('each meteor clears surveyed settlements and only the troops inside landed craters', () => {
  const { site, level, frame, field, troops } = frozenBattle()
  level.fort = { walls: [{ x: -110, y: 0 }], gate: { x: -100, y: 0 } }
  frame.wallHp = [500]
  frame.keepGate = { hp: 300, breached: false }
  frame.civilians = [{ x: -80, y: 0 }]
  const project = createImpactFrame(frame, site, level, field, troops)
  const meteor = (x, destroyed) => ({ spell: 'armageddon', front: true, x, y: 120, radius: 65, destroyed })
  const landed = [meteor(540, [1])]
  const first = project(landed)
  assert.deepEqual(first.frame.hp, [0, 0])
  assert.deepEqual(first.frame.beforeImpact.hp, [1200, 1200])
  assert.equal(first.frame.guards[0].hp, 0)
  assert.deepEqual(first.frame.wallHp, [0])
  assert.deepEqual(first.frame.keepGate, { hp: 0, breached: true })
  assert.deepEqual(first.frame.civilians, [])
  assert.deepEqual(first.frame.arrows, [])
  assert.deepEqual(first.troops, [troops[1]])
  assert.equal(first.frame.wave(-90, 0), false)
  assert.deepEqual(first.frame.neighbors[0].frame.hp, [1200, 1200])
  landed.push(meteor(640, [2]), meteor(420, []))
  const last = project(landed)
  const neighbor = last.frame.neighbors[0].frame
  assert.deepEqual(neighbor.hp, [0, 0])
  assert.deepEqual(neighbor.beforeImpact.hp, [1200, 1200])
  assert.equal(neighbor.guards[0].hp, 0)
  assert.equal(neighbor.wave(-90, 0), true)
  assert.equal(last.frame.wave(-90, 0), true)
  assert.equal(last.frame.wave(30, 0), true)
  assert.equal(first.frame.wave(-90, 0), false)
  assert.deepEqual(frame.hp, [1200, 1200])
  assert.equal(frame.keepGate.hp, 300)
  assert.equal(frame.arrows.length, 1)
  assert.ok(frame.neighbors[0].frame.guards[0].hp)
  assert.equal(troops.length, 2)
})

test('street furniture follows each landing at its ground anchor across districts', () => {
  const { site, level, frame, field, troops } = frozenBattle()
  const props = [{ kind: 'lamp', x: 30, y: 39 }, { kind: 'sign', x: 30, y: 70 }]
  const blocks = [{ left: 0, top: 0, right: 128, bottom: 128, props }]
  level.terrain = { world: { props: blocks } }
  const project = createImpactFrame(frame, site, level, field, troops)
  const hit = { spell: 'armageddon', x: site.x + 30, y: site.y + 39, radius: 16, destroyed: [] }
  const remaining = snapshot => visibleProps(snapshot.props ?? blocks, { uncropped: true }, prop => props.indexOf(prop))
    .map(p => p.profile)
  const first = project([hit]).frame
  assert.deepEqual(remaining(first), [1])
  assert.deepEqual(remaining(first.neighbors[0].frame), [0, 1])
  const next = project([hit, { ...hit, x: hit.x + 200 }]).frame
  assert.deepEqual(remaining(next.neighbors[0].frame), [1])
  assert.deepEqual(remaining(frame), [0, 1])
})

test('the first meteor animates newly breached sections and leaves old rubble settled', () => {
  const { site, level, frame, field, troops } = frozenBattle()
  level.cityWall = { profile: 3, center: { x: 0, y: 0 }, columns: 9, rows: 9, cuts: [3, 3, 3, 3],
    gates: [], posts: [], material: materialId.stone, maxHp: 10, gateMaxHp: 6 }
  const sections = citySections(level.cityWall)
  frame.cityWall = { hp: sections.map((_, i) => i ? 10 : 0), open: sections.map(() => false) }
  const project = createImpactFrame(frame, site, level, field, troops)
  const defenses = createDefenses(level)
  const strike = { ...site, spell: 'armageddon', radius: 65, destroyed: [site.id] }
  function draw(state, time) {
    const poses = []
    defenses.draw(undefined, state, time, false, () => {}, (i, x, y, u, v) => { poses[i] = [u, v] })
    return poses
  }
  const intact = draw(frame, 0)
  const first = draw(project([strike]).frame, 700)
  const next = draw(project([strike]).frame, 800)
  const settled = draw(project([strike]).frame, 1200)
  assert.deepEqual(first[0], intact[0])
  assert.deepEqual(first[0], settled[0])
  assert.notDeepEqual(first[1], intact[1])
  assert.notDeepEqual(first[1], next[1])
  assert.notDeepEqual(next[1], settled[1])
})

test('legendary art stays anchored inside a bounded crop while zooming through the impact', () => {
  const scar = { x: 540.5, y: -899, radius: 2500, spell: 'moonfall' }
  const x = scar.x + 940, y = scar.y * projection - 80
  for (const zoom of [1 / 4096, .1, 1, 2.1, 5, 16, 1]) {
    const { w, h, step, scale, x: left, y: top } = disasterWindow(scar, { x, y, zoom }, 5120, 2880)
    assert.ok(w <= 2048 && h <= 1280)
    assert.ok(left <= 940 / step && left + w >= 940 / step)
    assert.ok(top <= -80 / step && top + h >= -80 / step)
    assert.equal(Math.round(200 * scale * step * zoom), Math.round(Math.max(24, scar.radius * zoom)))
  }
  assert.equal(disasterWindow(scar, { x: 50_000, y, zoom: 4 }, 1280, 720), undefined)
})
