import assert from 'node:assert/strict'
import test from 'node:test'
import { biomeId } from '../src/content/biomes.ts'
import { buildingCatalogs, recruitAt, supportRange } from '../src/content/buildings.ts'
import { defender, defenderUnit, infantry } from '../src/content/creatures.ts'
import { grounds } from '../src/content/ground.ts'
import { materialId } from '../src/content/materials.ts'
import { unitCatalogs, unitFor } from '../src/content/units.ts'
import { enclose, moatGeometry, span } from '../src/fort.ts'
import { generateLevel } from '../src/generation/level.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { worldDistrict } from '../src/generation/world-settlements.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { supportingTower } from '../src/simulation/support.ts'
import { cameraFrame, fortMaterial, fortSpec, isVictory, levelViewport, projection, radius, siteMaterial, siteSpec, towerRadius, towerSpec } from '../src/world.ts'

const seeds = [0, 1, 42, 0x12345678, 0xffffffff]
const { outposts } = buildingCatalogs.humans.legacy
const screens = [[1440, 900], [1280, 720], [681, 481], [375, 812], [320, 568], [640, 320], [320, 180]]

test('the opening isolates each new defense before combining them at the peaks', () => {
  for (const seed of seeds) {
    const first = generateLevel(seed, 1)
    assert.deepEqual(first.buildings.map(({ x, y, buildingId, maxHp, material }) => ({ x, y, buildingId, maxHp, material })),
      [{ x: 0, y: 0, buildingId: buildingCatalogs.humans.strongholds.hut[0].contentId, maxHp: 2000, material: materialId.wood }])
    assert.deepEqual(first.towers, [])
    const levels = Array.from({ length: 10 }, (_, i) => generateLevel(seed, i + 1))
    assert.deepEqual(levels.slice(0, 6).map(l => [l.buildings.length, l.guards.filter(g => g.reserveFor === undefined).length, !!l.fort]), [
      [1, 0, false], [1, 1, false], [1, 1, true], [2, 0, false], [3, 5, true], [2, 1, false],
    ])
    const opponents = levels.slice(0, 5).map(l => new Set(l.buildings.map((_, i) => siteSpec(l, i).art)))
    assert.deepEqual(opponents.slice(0, 4), [new Set(['hut']), new Set(['hut']), new Set(['manor']), new Set(['manor'])])
    assert.ok(opponents[4].has('keep'))
    assert.ok(levels.every(l => [...l.buildings, ...l.towers].every(site => site.garrison)))
    const outskirts = ['watchtower', 'hospital', 'house', 'mill']
    const kinds = levels.map(l => l.towers.map(t => towerSpec(l.race, t).art).filter(kind => !outskirts.includes(kind)))
    assert.deepEqual(kinds.slice(0, 9), [[], [], [], ['bombard'], ['bombard'], [], [], ['barracks'], ['bombard', 'workshop']])
    assert.ok(levels.slice(0, 6).every(l => !l.fort?.moat))
    assert.ok(['left', 'right'].includes(levels[6].fort.moat))
    assert.equal(levels[9].fort.moat, 'full')
    assert.ok(kinds[9].includes('bombard') && kinds[9].includes('arsenal'))
    assert.ok(kinds[9].includes('barracks') || kinds[9].includes('workshop'))
  }
})

test('a breather with a secondary abbey wards its lone starting guard even at campaign junctions', () => {
  const levels = [generateLevel(1, 6, { race: 'humans', biome: biomeId.grassland }),
    generateLevel(1, 6, { race: 'demons', biome: biomeId.inferno })]
  const plan = planWorld(17)
  const world = materializeWorld(plan)
  for (const [col, row] of [[170, 118], [170, 114], [182, 134]]) {
    const site = plan.sites.find(site => site.col === col && site.row === row)
    assert.equal(site.difficulty, 6)
    assert.equal(plan.roads.filter(({ a, b }) => a.id === site.id || b.id === site.id).length, 3)
    levels.push(worldDistrict(world, site))
  }
  for (const level of levels) {
    const abbey = level.buildings.findIndex((_, i) => siteSpec(level, i).tactic === 'ward')
    assert.ok(abbey >= 0)
    assert.equal(level.guards.filter(g => g.reserveFor === undefined).length, 1)
    const [guard] = level.guards
    const site = level.buildings[abbey]
    const distance = Math.hypot(guard.x - site.x, guard.y - site.y)
    assert.ok(distance <= supportRange)
    assert.ok(distance >= towerRadius + guard.creature.body.radius + 6 * radius)
    assert.deepEqual(createHorde(level, 1).snapshot().siteEffects, [{ kind: 'ward', site: abbey, guard: 0, until: Infinity }])
  }
})

test('both factions upgrade watchtowers and ramparts without closing the gate', () => {
  const { wood, brick, stone } = materialId
  for (const [race, biome] of [['humans', biomeId.grassland], ['demons', biomeId.inferno]]) {
    const levels = [3, 5, 7, 15].map(n => generateLevel(42, n, { race, biome }))
    const watchtowers = levels.map(level => level.towers.find(t => towerSpec(race, t).art === 'watchtower'))
    assert.deepEqual(watchtowers.map(t => [t.material, t.maxHp]), [[wood, 1024], [wood, 1024], [brick, 1152], [stone, 1280]])
    assert.deepEqual(levels.map(({ buildings, fort }) => buildings[fort.keep].material), [wood, wood, stone, stone])
    assert.deepEqual(levels.map(({ fort }) => fortMaterial(race, fort, 'rampart')), [wood, brick, brick, stone])
    assert.deepEqual(levels.map(({ fort }) => fortMaterial(race, fort, 'gate')), [wood, wood, brick, stone])
    for (const { buildings, fort } of levels) {
      const keep = buildings[fort.keep]
      for (const kind of ['rampart', 'gate']) {
        assert.equal(fort.buildingIds[kind], buildingCatalogs[race].fortifications[kind][0].contentId)
        assert.equal(fortSpec(race, fort, kind).art, kind)
      }
      const old = enclose(keep, fort.keep, fort.gate.x - keep.x, fort.maxHp)
      assert.deepEqual(fort.gate, old.gate)
      assert.deepEqual(fort.walls, old.walls)
      assert.equal(Math.abs(fort.gate.x - keep.x), span)
      assert.equal(fortMaterial(race, old, 'rampart'), stone)
      assert.equal(fortMaterial(race, old, 'gate'), stone)
      const recorded = { ...old, materials: { rampart: 'brick', gate: 'wood' } }
      assert.equal(fortMaterial(race, recorded, 'rampart'), brick)
      assert.equal(fortMaterial(race, recorded, 'gate'), wood)
    }
  }
  const old = {
    buildings: [{ x: -90, y: 0, maxHp: 2000, kind: 'hut' }, { x: 90, y: 0, maxHp: 7200 }],
    towers: [
      { x: -90, y: 100, maxHp: 640, kind: 'house' },
      { x: 90, y: 100, maxHp: 1440 },
      { x: 200, y: 100, maxHp: 1152, kind: 'watchtower', material: 'brick' },
    ],
  }
  assert.deepEqual([0, 1, 2, 3, 4].map(i => siteMaterial(old, i)), [wood, stone, wood, stone, brick])
})

test('homelands introduce both races before seeded excursions in both directions', () => {
  const { grassland, inferno } = biomeId
  const setting = ({ race, biome }) => [race, biome]
  const opening = [1, 3, 5, 6].map(n => setting(generateLevel(42, n)))
  assert.deepEqual(opening, [['humans', grassland], ['demons', inferno], ['demons', inferno], ['humans', grassland]])
  const late = new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(setting(generateLevel(42, 11 + i)))))
  const expected = ['humans', 'demons'].flatMap(race => [grassland, inferno].map(biome => JSON.stringify([race, biome])))
  assert.deepEqual(late, new Set(expected))
})

test('changing occupants keeps terrain and sites fixed, changing land keeps the army and roads', () => {
  const demons = generateLevel(42, 5)
  const humans = generateLevel(42, 5, { race: 'humans', biome: biomeId.inferno })
  const away = generateLevel(42, 5, { race: 'demons', biome: biomeId.grassland })
  const home = generateLevel(42, 5, { race: 'humans', biome: biomeId.grassland })
  assert.deepEqual(home.terrain, away.terrain)
  assert.deepEqual(demons.terrain, humans.terrain)
  const geometry = sites => sites.map(({ buildingId, ...site }) => site)
  assert.deepEqual(geometry(demons.buildings), geometry(humans.buildings))
  assert.deepEqual(geometry(demons.towers), geometry(humans.towers))
  assert.notDeepEqual(demons.buildings.map(site => site.buildingId), humans.buildings.map(site => site.buildingId))
  assert.notDeepEqual(demons.fort.buildingIds, humans.fort.buildingIds)
  assert.deepEqual(demons.guards, away.guards)
  assert.deepEqual(demons.terrain.trail, away.terrain.trail)
  const roles = level => level.terrain.cells.map(cell => grounds[cell].sketch)
  assert.notDeepEqual(roles(demons), roles(away))
  for (const level of [humans, demons]) {
    const [elite, veteran, recruit] = level.guards.map(g => g.creature)
    assert.deepEqual([elite.appearance.tier, veteran.appearance.tier, recruit.appearance.tier], [2, 1, 0])
    for (const [tier, id] of unitCatalogs[level.race].guards.entries()) {
      const current = level.guards[2 - tier].creature
      const legacy = defender(level.race, tier, current.body.maxHp, current.powers[0].damage, 29)
      assert.equal(current.id, id)
      assert.equal(defenderUnit(legacy, level.race).id, id)
    }
  }
  const [angel, knight, squire] = humans.guards.map(g => g.creature)
  assert.equal(angel.movement.kind, 'flight')
  assert.equal(angel.powers[0].shape, 'single')
  assert.equal(knight.movement.kind, 'mounted')
  assert.deepEqual([knight.powers[0].areaRadius, knight.powers[0].offset], [26, 40])
  assert.equal(squire.movement.kind, 'ground')
  const [sovereign, hellguard, hornSquire] = demons.guards.map(g => g.creature)
  const [duel, counter, sweep] = [sovereign, hellguard, hornSquire].map(unit => unit.powers[0])
  assert.equal(sweep.shape, 'forwardCircle')
  assert.equal(sweep.counter, undefined)
  assert.equal(counter.shape, 'forwardCircle')
  assert.equal(counter.counter, 2)
  assert.ok(counter.offset > sweep.areaRadius)
  assert.ok(counter.areaRadius < sweep.areaRadius)
  const late = [12, 19, 40].map(n => generateLevel(42, n, { race: 'demons', biome: biomeId.inferno }))
  const lateCounters = late.map(level => level.guards.find(({ creature }) => creature.id === hellguard.id))
  assert.ok(lateCounters.every(home => home && home.creature.powers[0].offset === counter.offset))
  assert.ok(new Set(lateCounters.map(home => home.tuning.areaRadius)).size > 1)
  assert.equal(duel.shape, 'single')
  assert.equal(duel.profile, 'duel')
  assert.ok(duel.impactTick > sweep.impactTick)
  assert.equal(duel.wallDamage, 0)
})

test('generated bridges and dry flanks accept infantry', () => {
  for (const seed of seeds) {
    for (const n of [7, 8, 10, 25]) {
      const level = generateLevel(seed, n)
      const battle = createHorde(level, n)
      const { fort } = level
      if (fort?.moat) {
        const keep = level.buildings[fort.keep]
        const { bridge } = moatGeometry(fort, keep)
        battle.spawn({ x: (bridge.left + bridge.right) / 2, y: (bridge.top + bridge.bottom) / 2 })
        assert.equal(battle.snapshot().count, 1)
        battle.spawn({ x: keep.x - 110, y: keep.y })
        assert.equal(battle.snapshot().count, fort.moat === 'left' ? 2 : 1)
        battle.spawn({ x: keep.x + 110, y: keep.y })
        assert.equal(battle.snapshot().count, fort.moat === 'full' ? 1 : 2)
      }
    }
  }
})

test('generated sites deploy the troops assigned to defensive roles for either faction', () => {
  for (const [race, biome] of [['humans', biomeId.grassland], ['demons', biomeId.inferno]]) {
    const seen = new Set()
    for (const n of [2, 5, 6, 7, 8, 9, 11, 13, 14, 16, 17, 21, 22, 24]) {
      const level = generateLevel(0, n, { race, biome })
      const battle = createHorde(level, n)
      const start = battle.snapshot()
      const last = Math.max(0, ...start.training)
      for (let t = 0; t < last; t++) battle.advance()
      const end = battle.snapshot()
      for (const [i, home] of level.guards.entries()) {
        const { id } = end.unitSpecs.settlement[i]
        assert.equal(end.unitSpecs.settlement[i].name, unitFor(race, id).name)
        assert.ok(end.guards[i].hp > 0)
        if (home.reserveFor !== undefined) {
          const spec = towerSpec(race, level.towers[home.reserveFor])
          assert.equal(id, recruitAt(spec, n, race))
          assert.deepEqual(home.creature.body, unitFor(race, id).body)
          assert.equal(start.guards[i].hp, 0)
          assert.equal(end.guards[i].spawnedAt, spec.recruit.ticks)
          assert.equal(end.training[i], 0)
        }
        seen.add(id)
      }
    }
    const { guards, content } = unitCatalogs[race]
    const assigned = new Set(guards)
    for (const spec of Object.values(buildingCatalogs[race].outposts).flat()) {
      for (const { unitId } of spec.recruit?.ranks ?? []) {
        const unit = content.get(unitId)
        if (unit?.status === 'active') assigned.add(unit.unit.slot)
      }
    }
    assert.deepEqual(seen, assigned)
  }
})

test('both keeps and guards must fall, in either order', () => {
  const guards = [{ hp: 0 }, { hp: 1 }]
  assert.equal(isVictory({ hp: [0, 0], guards }), false)
  guards[1].hp = 0
  assert.equal(isVictory({ hp: [1, 0], guards }), false)
  assert.equal(isVictory({ hp: [0, 0], guards }), true)
  assert.equal(isVictory({ hp: [0], guards: [] }), true)
})

test('replay depends only on run seed and level, including after resizing', () => {
  const level = generateLevel(42, 25)
  const saved = JSON.parse(JSON.stringify(level))
  assert.equal(saved.seed, 42)
  assert.equal(saved.number, 25)
  assert.equal(saved.version, 14)
  for (const [w, h] of screens) levelViewport(w, h, level)
  assert.deepEqual(level, saved)
  assert.notDeepEqual(generateLevel(43, 25).buildings, saved.buildings)
  assert.notDeepEqual(generateLevel(42, 26).buildings, saved.buildings)
  const openingGuards = seeds.map(seed => generateLevel(seed, 2).guards[0])
  assert.ok(new Set(openingGuards.map(g => g.creature.body.maxHp)).size > 1)
  assert.ok(new Set(openingGuards.map(g => g.x)).size > 1)
  assert.deepEqual(generateLevel(42, 25), saved)
  for (const n of [0, -1, 2.5, NaN, Infinity, 2 ** 53]) assert.throws(() => generateLevel(0, n), RangeError)
  for (const seed of [-1, 2 ** 32, 0.1, NaN]) assert.throws(() => generateLevel(seed, 1), RangeError)
})

function checkLayout(level) {
  const { width, height, buildings, towers, guards } = level
  assert.ok(buildings.length >= 1 && buildings.length <= 4)
  const clearance = towerRadius + 6 * radius
  for (const [i, b] of buildings.entries()) {
    assert.ok(Number.isSafeInteger(b.maxHp) && b.maxHp >= 2000 && b.maxHp <= 12000)
    assert.ok(Math.abs(b.x) + clearance <= width / 2)
    assert.ok(Math.abs(b.y) + clearance <= height / 2)
    for (const other of buildings.slice(0, i)) {
      const dx = Math.abs(other.x - b.x)
      const dy = Math.abs(other.y - b.y)
      assert.ok(Math.hypot(dx, dy) >= 2 * clearance)
      assert.ok(dx >= 144 || dy * projection >= 152 + 16)
    }
  }
  const hp = [...buildings, ...towers].map(b => b.maxHp)
  for (const [i, tower] of towers.entries()) {
    const spec = towerSpec(level.race, tower)
    assert.equal(guards.filter(g => g.reserveFor === i).length, Number(recruitAt(spec, level.number, level.race) !== undefined))
    if (spec.support?.kind === 'repair') assert.ok(buildings.some(b => supportingTower(level, hp, 'repair', b)?.index === i))
    if (spec.support?.kind === 'recovery') {
      assert.ok(guards.some(g => g.reserveFor === undefined && supportingTower(level, hp, 'recovery', g)?.index === i))
    }
  }
  const active = guards.filter(g => g.reserveFor === undefined)
  assert.ok(active.length <= 7 && active.length <= 2 * buildings.length)
  for (const [i, { x, y, creature, reserveFor }] of guards.entries()) {
    const { body, behavior, powers: [strike] } = creature
    const distances = buildings.map(b => Math.hypot(b.x - x, b.y - y))
    const gate = level.fort?.gate
    const toGate = gate ? Math.hypot(x - gate.x, y - gate.y) : Infinity
    if (reserveFor === undefined) assert.ok(Math.min(...distances, toGate) <= behavior.aggro)
    else {
      const source = towers[reserveFor]
      assert.ok(Math.hypot(x - source.x, y - source.y) <= behavior.aggro)
    }
    if (reserveFor === undefined) assert.ok(Math.min(...distances) >= towerRadius + body.radius + 6 * radius)
    else for (const [site, distance] of distances.entries()) {
      assert.ok(distance >= siteSpec(level, site).radius + body.radius)
    }
    for (const other of guards.slice(0, i)) {
      const gap = Math.hypot(other.x - x, other.y - y)
      assert.ok(gap >= body.radius + other.creature.body.radius)
      const [otherStrike] = other.creature.powers
      if (strike.shape === 'forwardCircle' && otherStrike.shape === 'forwardCircle') {
        assert.ok(gap >= strike.areaRadius + otherStrike.areaRadius)
      }
    }
    if (strike.shape !== 'forwardCircle' || reserveFor !== undefined) continue
    assert.ok(Number.isSafeInteger(body.maxHp) && body.maxHp >= 1120 && body.maxHp <= 1440)
    assert.ok(Number.isSafeInteger(strike.damage) && strike.damage >= infantry.body.maxHp && strike.damage <= 120)
    assert.ok(2 * strike.areaRadius >= body.radius + radius + strike.trigger && strike.areaRadius <= 32)
  }
}

function checkScreen(level, width, height) {
  const { viewAt, limitX, limitY } = cameraFrame(width, height, level)
  const { w, h } = viewAt(0, 0)
  const left = viewAt(-Infinity, -Infinity)
  const right = viewAt(Infinity, Infinity)
  assert.ok(left.cx >= level.width / 2 && right.cx + level.width / 2 <= w)
  assert.ok(left.cy >= level.height * projection / 2)
  assert.ok(right.cy + level.height * projection / 2 <= h - Math.min(height / 4, 92) * h / height)
  if (width <= 375) assert.ok(limitX > 0)
  if (height <= 320) assert.ok(limitY > 0)
  if (level.number === 1 && width >= 1280) assert.deepEqual([limitX, limitY], [0, 0])
  for (const site of [...level.buildings, ...level.towers, ...level.guards]) {
    const { cx, cy } = viewAt(site.x, site.y * projection)
    assert.ok(cx + site.x >= 72 && cx + site.x + 72 <= w)
    const feet = cy + site.y * projection
    assert.ok(feet >= 0 && feet < h)
  }
}

test('open attack and spawn space with every objective reachable by camera', () => {
  for (const seed of seeds) {
    for (const number of [...Array.from({ length: 105 }, (_, i) => i + 1), 10001, Number.MAX_SAFE_INTEGER]) {
      const level = generateLevel(seed, number)
      checkLayout(level)
      for (const [width, height] of screens) checkScreen(level, width, height)
    }
  }
})

const { bombard, watchtower, arsenal, barracks, hospital, mill } = outposts
const ceiling = 4 * 12000 + 7 * 1440 + 2 * bombard.maxHp + arsenal.maxHp + barracks.maxHp + hospital.maxHp
  + 8 * watchtower.maxHp + 3 * mill.maxHp + outposts.menagerie.maxHp + 15 * 150 + 1720

test('target HP including one deployment rises, dips and reaches higher peaks until capped', () => {
  for (const seed of seeds) {
    let peak = 0
    const counts = new Set()
    const sizes = new Set()
    for (let first = 1; first <= 100; first += 5) {
      let previous = 0
      for (let n = first; n < first + 5; n++) {
        const level = generateLevel(seed, n)
        counts.add(level.buildings.length)
        sizes.add(level.width)
        const work = [...level.buildings, ...level.towers].reduce((sum, b) => sum + b.maxHp, 0)
          + level.guards.reduce((sum, g) => sum + g.creature.body.maxHp, 0)
        if (n === first && peak) assert.ok(work < 0.75 * peak)
        assert.ok(work > previous && work <= ceiling)
        previous = work
      }
      if (first <= 21) assert.ok(previous > peak)
      peak = previous
    }
    assert.deepEqual(counts, new Set([1, 2, 3, 4]))
    assert.ok(sizes.size > 1)
  }
})

test('late maps vary moat coverage and support combinations at the same difficulty', () => {
  const moats = new Set(), combinations = new Set()
  for (let seed = 0; seed < 100; seed++) {
    const { fort, towers, race } = generateLevel(seed, 100)
    moats.add(fort?.moat)
    combinations.add(towers.map(t => towerSpec(race, t).art).filter(job => job !== 'bombard').sort().join())
  }
  assert.deepEqual(moats, new Set([undefined, 'full', 'left', 'right']))
  assert.ok(combinations.size >= 3)
})
