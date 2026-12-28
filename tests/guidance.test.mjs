import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { nextScreenKey } from '../src/campaign-save.ts'
import { resolveGuard, troop } from '../src/content/creatures.ts'
import { unit } from '../src/content/units.ts'
import { enclose, span } from '../src/fort.ts'
import { battlefield, createKingdom } from '../src/generation/campaign.ts'
import { generateLevel } from '../src/generation/level.ts'
import { lineHint, needsBattleUi, objectives } from '../src/battle-objectives.ts'
import { battleHint } from '../src/guidance.ts'
import { reserveTicks } from '../src/simulation/guards.ts'
import { createHorde } from '../src/simulation/horde.ts'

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

test('the capital requests deferred UI only after learning a spell', () => {
  const kingdom = createKingdom(42)
  const capital = battlefield(kingdom, kingdom.capital)
  const recruits = [unit.infantry, unit.archer].map(troop => ({ kind: 'unit', troop }))
  for (const [faction, spell] of [['humans', 'haste'], ['demons', 'fury']]) {
    assert.equal(needsBattleUi(capital, faction, []), false)
    assert.equal(needsBattleUi(capital, faction, recruits), false)
    assert.equal(needsBattleUi(capital, faction, [...recruits, { kind: 'spell', id: spell }]), true)
    assert.equal(battleHint(capital, undefined, [unit.worker, unit.infantry, unit.archer], objectives(capital, undefined)), undefined)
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
  assert.equal(battleHint(level, before, [troop.infantry], initial).kind, 'arsenal')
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
  assert.equal(battleHint(level, next, [troop.infantry], left).kind, 'barracks')
})

test('workshop advice depends on a surviving building within repair range', () => {
  const hint = (hp, repairBudget = [150, 0, 30, 0, 25]) => {
    const frame = { hp, guards: [], repairBudget }
    return battleHint(level, frame, [troop.infantry], objectives(level, frame))
  }
  assert.equal(hint([600, 1, 120, 0, 0]).detail, 'Cut off nearby repairs')
  assert.equal(hint([600, 1, 120, 0, 0], [150, 0, 0, 0, 0]).detail, 'Draw troops beside it')
  assert.equal(hint([600, 1, 0, 0, 0]).detail, 'Draw troops beside it')
})

test('arsenal priority follows deployed guards and available reserve posts', () => {
  const post = { ...level.guards[0], x: -250 }
  const map = { ...level, guards: [post] }
  const hint = frame => battleHint(map, frame, [troop.infantry], objectives(map, frame))
  assert.equal(hint(undefined).kind, 'barracks')
  const start = createHorde(map, 1).snapshot()
  assert.equal(hint(start).kind, 'barracks')
  const active = { ...start, guards: [{ hp: 1, x: -180, y: 30 }] }
  assert.equal(hint(active).kind, 'arsenal')
  assert.equal(hint({ ...active, guards: [{ ...post, hp: 1 }] }).kind, 'barracks')
})

test('archers with Fire Arrows can shoot through the gate on a full moat', () => {
  for (const offset of [-span, span]) {
    const keep = { x: 0, y: 0, material: 'wood', maxHp: 1 }
    const fort = { ...enclose(keep, 0, offset, 10), moat: 'full' }
    const map = { ...level, buildings: [keep], guards: [], towers: [], fort, abilities: new Set(['fireArrows']) }
    const tip = battleHint(map, undefined, [troop.infantry, troop.archer], objectives(map))
    assert.equal(tip.detail, 'Fire through the gate from the bridge')
    const battle = createHorde(map, 1)
    battle.select(troop.archer)
    battle.spawn({ x: fort.gate.x, y: fort.gate.y + 18 })
    for (let t = 0; t < 45 && !battle.cleared; t++) battle.advance()
    const frame = battle.snapshot()
    assert.ok(battle.cleared)
    assert.equal(frame.data[1], fort.gate.y + 18)
  }
})

test('the page already contains the lesson and reads the predicted screen', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(page.includes(`<span id="action">${lineHint.action}</span>`))
  assert.ok(page.includes(`localStorage.getItem('${nextScreenKey}')`))
})
