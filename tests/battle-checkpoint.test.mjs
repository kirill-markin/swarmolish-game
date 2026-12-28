import assert from 'node:assert/strict'
import test from 'node:test'
import { readinessWarning, restoredSiegeRecruit } from '../src/battle-readiness.ts'
import { recordBattleArena } from '../src/battle-checkpoint.ts'
import { arenaVersion, campaignCodec, catalogVersion, InvalidCampaignSave, UnsupportedCampaignSave } from '../src/campaign-codec.ts'
import { assertCampaignReset, CampaignConflict, freshCampaign } from '../src/campaign-save.ts'
import { materialId } from '../src/content/materials.ts'
import { races } from '../src/content/races.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { generateLevel } from '../src/generation/level.ts'
import { planWorld } from '../src/generation/world-network.ts'
import { armyFor, openingMilestones, plans, siegeRecruit } from '../src/progression.ts'
import { restoreBattleArena } from '../src/restore-battle-checkpoint.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { resolveBattleInput } from '../src/simulation/battle-input.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { siteFootprint, siteSpec } from '../src/world.ts'

const seed = 42
const world = planWorld(seed)
const capital = { col: 0, row: 0 }
const settlement = world.sites[1]
const destination = { col: settlement.col, row: settlement.row }

function record(race) {
  return {
    ...freshCampaign(seed, true), race, runId: 'published-run', revision: 12, points: 2,
    owned: [capital], lastVictory: capital, battle: destination, playerColor: '#1234A9',
  }
}

function fortified(race) {
  return generateLevel(seed, 40, { race, biome: races[race].homeland })
}

function reopened(campaign, level) {
  const battleArena = recordBattleArena(campaign, level)
  return campaignCodec.decode(structuredClone(campaignCodec.encode({ ...campaign, battleArena }))).campaign
}

function withFootprints(level) {
  const withFootprint = (site, index) => {
    const { radius, height } = siteFootprint(site, siteSpec(level, index))
    return { ...site, footprint: { radius, height } }
  }
  return { ...level, buildings: level.buildings.map(withFootprint),
    towers: level.towers.map((site, i) => withFootprint(site, i + level.buildings.length)) }
}

function startBattle(level, { catalog }, army) {
  const input = resolveBattleInput({ ...level, ...army }, catalog, army.roster)
  return createBattleHorde(input, 1, defenses)
}

test('both fortified battlefields keep their exact layout and occupants across generator changes and restart at tick zero', () => {
  for (const race of ['humans', 'demons']) {
    const original = fortified(race)
    const plan = plans[race]
    const army = armyFor(plan, [])
    const battle = startBattle(original, plan, army)
    battle.spawn(original.terrain.trail[0])
    battle.advance()
    const live = battle.snapshot()
    assert.equal(live.tick, 1)
    assert.ok(live.count > 0)
    const [main, ...others] = original.buildings
    const { radius, height } = siteFootprint(main, siteSpec(original, 0))
    const custom = { ...main, footprint: { radius: radius - 1, height: height + 1 }, garrison: undefined }
    const field = { ...original, buildings: [custom, ...others] }
    const saved = reopened(record(race), { ...field, actorState: live })

    const changedGenerator = generateLevel(seed, 40, { race, biome: races[race].homeland, bearings: [{ x: 1, y: 1 }] })
    assert.notDeepEqual(changedGenerator.terrain.trail, original.terrain.trail)
    assert.deepEqual(saved.battle, destination)
    assert.equal(campaignSites(world, saved).at(saved.battle.col, saved.battle.row), settlement)
    const restarted = restoreBattleArena(saved.battleArena)
    assert.deepEqual(restarted, withFootprints(field))
    assert.equal(saved.playerColor, '#1234A9')
    assert.ok(original.fort.moat)
    assert.ok(original.guards.some(({ reserveFor }) => reserveFor !== undefined))
    assert.ok(original.guards.some(({ patrol }) => patrol))
    assert.ok(original.terrain.paths.some(({ x, y }) => !Number.isInteger(x) || !Number.isInteger(y)))
    const initial = startBattle(restarted, plan, armyFor(plan, saved.rewards)).snapshot()
    assert.deepEqual(initial, startBattle(field, plan, army).snapshot())
    assert.equal(initial.tick, 0)
    assert.equal(initial.count, 0)
  }
})

test('single-strike defenders keep tuned health and damage in both current and older v4 arenas', () => {
  for (const [race, id] of [['humans', 54907], ['demons', 62685]]) {
    const original = fortified(race)
    const post = original.guards.findIndex(({ creature }) => creature.contentId === id)
    const { creature, tuning } = original.guards[post]
    const recorded = reopened(record(race), original).battleArena
    assert.equal(recorded.version, 2)
    assert.deepEqual(tuning, { maxHp: creature.body.maxHp, damage: creature.powers[0].damage, areaRadius: null })
    assert.deepEqual(recorded.level[10][post][5], [tuning.maxHp, tuning.damage, null])
    assert.deepEqual(restoreBattleArena(recorded).guards[post], original.guards[post])

    const older = { ...structuredClone(recorded), version: 1 }
    for (const site of [...older.level[7], ...older.level[8]]) site.length = 6
    for (const guard of older.level[10]) {
      if (guard[5]?.[2] === null) guard[5][2] = 30
    }
    older.level[10][post][5] = [tuning.maxHp + 4, tuning.damage + 4, 30]
    const wire = campaignCodec.encode({ ...record(race), battleArena: older })
    const restored = restoreBattleArena(campaignCodec.decode(structuredClone(wire)).campaign.battleArena)
    assert.deepEqual(restored.buildings, original.buildings)
    assert.deepEqual(restored.towers, original.towers)
    const guard = restored.guards[post]
    assert.equal(guard.creature.powers[0].shape, 'single')
    assert.deepEqual([guard.creature.body.maxHp, guard.creature.powers[0].damage], [tuning.maxHp + 4, tuning.damage + 4])
    assert.equal(guard.creature.body.radius, creature.body.radius)
    assert.deepEqual(guard.tuning, { maxHp: tuning.maxHp + 4, damage: tuning.damage + 4, areaRadius: 30 })
    assert.equal(recordBattleArena(record(race), restored).version, 1)
  }
})

test('future arena formats and stale confirmations cannot reset a saved battlefield', () => {
  const campaign = record('humans')
  const battleArena = recordBattleArena(campaign, fortified('humans'))
  const saved = campaignCodec.encode({ ...campaign, battleArena })
  assert.throws(() => campaignCodec.decode({ ...saved, battle: capital }), InvalidCampaignSave)
  const malformed = structuredClone(saved)
  malformed.battleArena.level[11][0][1] = -1
  const future = { ...malformed, battleArena: { version: arenaVersion + 1 } }
  for (const wire of [future, { ...malformed, catalogVersion: catalogVersion + 1 }, { ...malformed, version: 5 }]) {
    assert.throws(() => campaignCodec.decode(wire), UnsupportedCampaignSave)
    assert.throws(() => assertCampaignReset(malformed, wire), UnsupportedCampaignSave)
  }
  assert.throws(() => assertCampaignReset(future, structuredClone(future)), UnsupportedCampaignSave)

  assert.throws(() => restoreBattleArena(campaignCodec.decode(malformed).campaign.battleArena), InvalidCampaignSave)
  assert.doesNotThrow(() => assertCampaignReset(malformed, structuredClone(malformed)))
  const changed = structuredClone(malformed)
  changed.battleArena.level[11][1][0] += 0.125
  assert.throws(() => assertCampaignReset(malformed, changed), CampaignConflict)

  const map = campaignCodec.encode({ ...campaign, battle: null })
  const reset = campaignCodec.encode({ ...freshCampaign(seed + 1, false), runId: 'reset', revision: 0 })
  assert.ok(!Object.hasOwn(map, 'battleArena'))
  assert.ok(!Object.hasOwn(reset, 'battleArena'))
})

function drawAround(battle, { x, y }, distance) {
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12
    battle.spawn({ x: x + distance * Math.cos(angle), y: y + distance * Math.sin(angle) })
  }
}

test('an old stone fifth battle lends a working engineer to either faction without granting ownership', () => {
  const current = generateLevel(seed, 5)
  const old = {
    ...current,
    buildings: current.buildings.map(site => ({ ...site, material: materialId.stone })),
    guards: current.guards.map(home => home.tuning?.areaRadius === null
      ? { ...home, tuning: { ...home.tuning, areaRadius: 30 } } : home),
  }
  const owned = [capital, { col: 1, row: 1 }, { col: -6, row: 5 }, { col: -4, row: 7 }]
  for (const plan of Object.values(plans)) {
    const { frontline, ranged } = plan.catalog.opening
    const rewards = [frontline, ranged].map(troop => ({ kind: 'unit', troop }))
    const campaign = reopened({
      ...record(plan.race), layout: 1, points: 0, owned, lastVictory: owned.at(-1),
      openingMilestone: openingMilestones.expeditionAvailable, rewards,
    }, old)
    assert.equal(campaign.battleArena.version, 1)
    assert.equal(campaignSites(world, campaign).at(campaign.battle.col, campaign.battle.row), world.sites[4])
    const restored = restoreBattleArena(campaign.battleArena)
    assert.deepEqual(recordBattleArena(campaign, restored), campaign.battleArena)
    assert.ok(readinessWarning(restored, armyFor(plan, campaign.rewards)))
    assert.equal(restoredSiegeRecruit(current, campaign), undefined)
    const loan = restoredSiegeRecruit(restored, campaign)
    assert.deepEqual(loan, { kind: 'unit', troop: unit.engineer })
    const army = armyFor(plan, [...campaign.rewards, loan])
    assert.equal(readinessWarning(restored, army), '')
    assert.deepEqual(campaign.rewards, rewards)
    assert.equal(siegeRecruit(plan.catalog, owned.length, campaign.rewards), undefined)

    const battle = startBattle(restored, plan, army)
    const engineer = unitFor(plan.race, loan.troop)
    const sites = [...restored.buildings, ...restored.towers]
    const targets = sites.map((_, i) => i).filter(i => i !== restored.fort.keep)
    targets.push(restored.fort.keep)
    let frame = battle.snapshot()
    assert.equal(frame.tick, 0)
    assert.equal(frame.count, 0)
    assert.equal(frame.unitSpecs.player[loan.troop].contentId, engineer.contentId)
    for (let tick = 0; tick < 5200 && !battle.cleared; tick++) {
      if (tick % 20 === 0) {
        const index = targets.find(i => frame.hp[i] > 0)
        if (index !== undefined) {
          battle.select(loan.troop)
          const target = sites[index]
          const contact = siteFootprint(target, siteSpec(restored, index)).radius + engineer.body.radius
          for (const distance of [contact + 8, contact + 33, contact + 58, contact + 88]) {
            drawAround(battle, target, distance)
          }
        } else {
          battle.select(ranged)
          for (const guard of frame.guards.filter(guard => guard.hp > 0)) drawAround(battle, guard, 80)
        }
      }
      battle.advance()
      frame = battle.snapshot(frame.data.buffer)
    }
    assert.ok(battle.cleared, `${engineer.name}: ${frame.hp} HP on structures, ${frame.guards.map(guard => guard.hp)} on defenders`)
    assert.deepEqual(campaignCodec.encode(campaign).rewards,
      rewards.map(({ troop }) => unitFor(plan.race, troop).contentId))
  }
})
