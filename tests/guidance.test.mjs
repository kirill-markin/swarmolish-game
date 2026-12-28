import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { nextScreenKey } from '../src/campaign-save.ts'
import { materialId } from '../src/content/materials.ts'
import { bombard } from '../src/content/bombard.ts'
import { guard, resolveGuard, troop } from '../src/content/creatures.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { enclose, span } from '../src/fort.ts'
import { createKingdom } from '../src/generation/campaign.ts'
import { battlefield, generateLevel } from '../src/generation/level.ts'
import { objectives } from '../src/battle-counts.ts'
import { lineHint, needsBattleUi } from '../src/battle-objectives.ts'
import { battleHint, supportAdviceChanged } from '../src/guidance.ts'
import { armyFor, plans, siegeRecruit } from '../src/progression.ts'
import { reserveTicks } from '../src/simulation/guards.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { siteMaterial, towerSpec } from '../src/world.ts'

const level = {
  seed: 42, version: 4, number: 10, width: 720, height: 480,
  buildings: [{ x: 0, y: -140, maxHp: 600 }],
  towers: [
    { x: -220, y: 30, kind: 'workshop', maxHp: 1 },
    { x: -110, y: 30, maxHp: 120 },
    { x: 20, y: 30, kind: 'arsenal', material: 'wood', maxHp: 1 },
    { x: 220, y: 30, kind: 'barracks', maxHp: 100 },
  ],
  guards: [{ x: 130, y: 30, creature: resolveGuard(1, 25, 29), reserveFor: 3 }],
}
const infantry = armyFor(plans.humans, [{ kind: 'unit', troop: unit.infantry }])

test('the capital requests deferred UI only after learning a spell', () => {
  const kingdom = createKingdom(42, 2)
  const capital = battlefield(kingdom, kingdom.capital)
  const recruits = [unit.infantry, unit.archer].map(troop => ({ kind: 'unit', troop }))
  for (const [faction, spell] of [['humans', 'haste'], ['demons', 'fury']]) {
    assert.equal(needsBattleUi(capital, faction, []), false)
    assert.equal(needsBattleUi(capital, faction, recruits), false)
    assert.equal(needsBattleUi(capital, faction, [...recruits, { kind: 'spell', id: spell }]), true)
    assert.equal(battleHint(capital, undefined, armyFor(plans[faction], recruits), objectives(capital, undefined)), undefined)
  }
})

test('battles request deferred UI when their layouts can show tactical advice', () => {
  const early = generateLevel(42, 2)
  assert.equal(needsBattleUi(early, 'humans', []), true)
  assert.equal(needsBattleUi({ ...early, guards: [] }, 'humans', []), false)
  assert.equal(needsBattleUi({ ...level, number: 1 }, 'humans', []), true)

  const undefended = { ...early, number: 6, guards: [] }
  assert.equal(needsBattleUi(undefended, 'humans', []), false)
  assert.equal(needsBattleUi(undefended, 'humans', [{ kind: 'unit', troop: unit.archer }]), true)
})

test('objectives separate support sites and count only deployed guards, including replacements', () => {
  const horde = createHorde(level, 1)
  const initial = {
    keeps: 1, guards: 0, towers: 1, watchtower: 0, house: 0, workshop: 1, arsenal: 1, barracks: 1, hospital: 0,
    stables: 0, aviary: 0, menagerie: 0,
  }
  assert.deepEqual(objectives(level, undefined), initial)
  const before = horde.snapshot()
  assert.deepEqual(objectives(level, before), initial)
  assert.equal(battleHint(level, before, infantry, initial).kind, 'arsenal')
  const advance = ticks => {
    for (let t = 0; t < ticks; t++) horde.advance()
    return horde.snapshot()
  }
  assert.equal(objectives(level, advance(reserveTicks)).guards, 1)
  advance(150)
  horde.spawn({ x: 149, y: 30 })
  const fallen = advance(8)
  assert.equal(objectives(level, fallen).guards, 0)
  assert.equal(objectives(level, advance(reserveTicks)).guards, 1)
  horde.spawn({ x: -16, y: 30 })
  const next = advance(8)
  const left = objectives(level, next)
  assert.deepEqual(left, { ...initial, guards: 1, arsenal: 0 })
  assert.equal(battleHint(level, next, infantry, left).kind, 'barracks')
})

test('workshop advice depends on a surviving building within repair range', () => {
  const hint = (hp, repairBudget = [150, 0, 30, 0, 25]) => {
    const frame = { hp, guards: [], repairBudget }
    return battleHint(level, frame, infantry, objectives(level, frame))
  }
  assert.equal(hint([600, 1, 120, 0, 0]).detail, 'Cut off nearby repairs')
  assert.equal(hint([600, 1, 120, 0, 0], [150, 0, 0, 0, 0]).detail, 'Draw troops beside it')
  assert.equal(hint([600, 1, 0, 0, 0]).detail, 'Draw troops beside it')
})

test('arsenal priority follows deployed guards and available reserve posts', () => {
  const post = { ...level.guards[0], x: -250 }
  const map = { ...level, guards: [post] }
  const hint = frame => battleHint(map, frame, infantry, objectives(map, frame))
  assert.equal(hint(undefined).kind, 'barracks')
  const start = createHorde(map, 1).snapshot()
  assert.equal(hint(start).kind, 'barracks')
  const active = { ...start, guards: [{ hp: 1, x: -180, y: 30 }] }
  assert.equal(hint(active).kind, 'arsenal')
  assert.equal(hint({ ...active, guards: [{ ...post, hp: 1 }] }).kind, 'barracks')
})

test('an active or unused arsenal charge takes priority until it is spent', () => {
  const hint = frame => battleHint(level, frame, infantry, objectives(level, frame))
  const frame = createHorde(level, 1).snapshot()
  assert.equal(hint(frame).kind, 'arsenal')
  const active = { ...frame, guards: [{ hp: 1, x: 130, y: 30 }], siteEffects: [{ kind: 'charge', site: 3, guard: 0, until: 120 }] }
  assert.equal(hint(active).kind, 'arsenal')
  const expired = { ...active, tick: 120, siteEffects: [{ kind: 'spentCharge', site: 3, until: 120 }] }
  assert.equal(hint(expired).kind, 'barracks')
})

test('a spent charge refreshes advice with no attackers or defender movement', () => {
  const map = {
    ...level, race: 'humans', buildings: [],
    towers: [
      { kind: 'arsenal', x: 120, y: 0, maxHp: 100 },
      { kind: 'barracks', x: 240, y: 0, maxHp: 100 },
    ],
    guards: [{ x: 0, y: 0, creature: guard }, { ...level.guards[0], x: 240, y: 100, reserveFor: 1 }],
  }
  const horde = createHorde(map, 1)
  const advance = ticks => {
    for (let t = 0; t < ticks; t++) horde.advance()
    return horde.snapshot()
  }
  const hint = frame => battleHint(map, frame, infantry, objectives(map, frame))
  horde.spawn({ x: -19, y: 0 })
  const windup = advance(1)
  const [charge] = windup.siteEffects
  assert.equal(charge.kind, 'charge')
  const active = advance(charge.until - windup.tick - 2)
  assert.equal(active.count, 0)
  assert.ok(active.casualties > 0)
  assert.equal(hint(active).kind, 'arsenal')
  const before = advance(1)
  assert.equal(supportAdviceChanged(active, before), false)
  const spent = advance(1)
  assert.equal(spent.count, 0)
  assert.equal(spent.casualties, before.casualties)
  assert.deepEqual(spent.hp, before.hp)
  assert.deepEqual(spent.guards.map(({ x, y, hp }) => [x, y, hp]), before.guards.map(({ x, y, hp }) => [x, y, hp]))
  assert.deepEqual(spent.repairBudget, before.repairBudget)
  assert.equal(spent.siteEffects[0].kind, 'spentCharge')
  assert.equal(supportAdviceChanged(before, spent), true)
  assert.equal(hint(spent).kind, 'barracks')
  assert.equal(supportAdviceChanged(spent, advance(1)), false)
})

test('archers with Fire Arrows can shoot through the gate on a full moat', () => {
  const recruits = [unit.infantry, unit.archer].map(troop => ({ kind: 'unit', troop }))
  const army = armyFor(plans.humans, [...recruits, { kind: 'ability', id: 'fireArrows' }])
  for (const offset of [-span, span]) {
    const keep = { x: 0, y: 0, material: 'wood', maxHp: 1 }
    const fort = { ...enclose(keep, 0, offset, 10), moat: 'full' }
    const map = { ...level, buildings: [keep], guards: [], towers: [], fort }
    const hint = (field, troops) => battleHint(field, undefined, troops, objectives(field, undefined))
    assert.equal(hint(map, army).detail, 'Use Fire Arrows through the gate to burn the wooden keep')
    assert.equal(hint(map, armyFor(plans.humans, recruits)).detail, 'Draw melee troops by the gate')
    const stone = { ...map, buildings: [{ ...keep, material: 'stone' }] }
    assert.equal(hint(stone, army).detail, 'Use siege troops against the stone keep')
    const partial = { ...stone, fort: { ...fort, moat: 'left' } }
    assert.deepEqual(hint(partial, army), hint(stone, army))
    const battle = createHorde({ ...map, ...army }, 1)
    battle.select(troop.archer)
    battle.spawn({ x: fort.gate.x, y: fort.gate.y + 18 })
    for (let t = 0; t < 45 && !battle.cleared; t++) battle.advance()
    const frame = battle.snapshot()
    assert.ok(battle.cleared)
    assert.equal(frame.data[1], fort.gate.y + 18)
  }
})

test('the first bombard hint names a melee recruit that can destroy it from inside the white ring', () => {
  const map = generateLevel(42, 4)
  const tower = map.towers[0]
  const index = map.buildings.length
  assert.equal(siteMaterial(map, index), materialId.wood)
  const recruits = [unit.infantry, unit.archer].map(troop => ({ kind: 'unit', troop }))
  for (const plan of Object.values(plans)) {
    const army = armyFor(plan, recruits)
    const horde = createHorde({ ...map, ...army }, 1)
    horde.select(unit.archer)
    let frame = horde.snapshot()
    const infantryName = unitFor(plan.race, unit.infantry).name
    assert.equal(battleHint(map, frame, army, objectives(map, frame)).action, `Draw ${infantryName} inside the white ring`)
    horde.select(unit.infantry)
    for (let tick = 0; tick < 640 && frame.hp[index] > 0; tick++) {
      if (tick % 80 === 0) drawAround(horde, tower)
      horde.advance()
      frame = horde.snapshot()
      assert.equal(frame.shells.length, 0)
    }
    assert.equal(frame.hp[index], 0, plan.race)
  }
})

function drawAround(horde, tower) {
  for (const radius of [32, 44, bombard.minRange - 8]) {
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8
      horde.spawn({ x: tower.x + radius * Math.cos(angle), y: tower.y + radius * Math.sin(angle) })
    }
  }
}

test('the siege recruit can demolish the first masonry watchtower, and guidance names it before and after the tower falls', () => {
  const map = generateLevel(42, 6)
  const towerIndex = map.towers.findIndex(site => towerSpec(map.race, site).countsAs === 'watchtower')
  const index = map.buildings.length + towerIndex
  assert.equal(siteMaterial(map, index), materialId.brick)
  const recruits = [unit.infantry, unit.archer].map(troop => ({ kind: 'unit', troop }))
  for (const plan of Object.values(plans)) {
    const rewards = [...recruits, siegeRecruit(plan.catalog, 5, recruits)]
    assert.ok(needsBattleUi(map, plan.race, rewards))
    const army = armyFor(plan, rewards)
    const horde = createHorde({ ...map, ...army }, 1)
    let frame = horde.snapshot()
    const name = unitFor(plan.race, unit.engineer).name
    const tip = battleHint(map, frame, army, objectives(map, frame))
    assert.equal(tip.action, `Draw ${name} against the watchtower`)
    assert.equal(tip.kind, 'watchtower')
    horde.select(unit.engineer)
    for (let tick = 0; tick < 320 && frame.hp[index] > 0; tick++) {
      if (tick % 80 === 0) drawAround(horde, map.towers[towerIndex])
      horde.advance()
      frame = horde.snapshot()
    }
    assert.equal(frame.hp[index], 0, plan.race)
    assert.equal(battleHint(map, frame, army, objectives(map, frame)).action, `Draw ${name}`)
  }
})

test('the page already contains the lesson and reads the predicted screen', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(page.includes(`<span id="action">${lineHint.action}</span>`))
  assert.ok(page.includes(`localStorage.getItem('${nextScreenKey}')`))
})
