import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec, InvalidCampaignSave } from '../src/campaign-codec.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { armySlot, unit, unitFor } from '../src/content/units.ts'
import { campaignPlans, prepareUpgrades, routes } from '../src/upgrade-draft.ts'
import { switchDebugFaction } from '../src/debug-faction.ts'
import { restoreSlots, saveBindings } from '../src/input/hotbar-layout.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { worldDistrict } from '../src/generation/world-settlements.ts'
import { armyFor, openingMilestones, plans, prepareArmy, siegeRecruit, victoryPoints } from '../src/progression.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { obstruction } from '../src/terrain.ts'

const world = planWorld(42, freshCampaign(42, false).layout)
const coordinates = ({ col, row }) => ({ col, row })

test('either faction can spend its capital reward on the first recruits and open the expedition', () => {
  const { capital, seed } = world
  const owned = new Map()
  const { frontier } = campaignSites(world, { layout: world.drainage.layout, owned: [], battle: capital })
  assert.deepEqual([...frontier(owned)], [capital])
  const points = victoryPoints(capital, owned)
  assert.equal(points, 2)
  owned.set(capital.id, capital)
  assert.equal(victoryPoints(capital, owned), 0)
  const [expedition] = frontier(owned)
  assert.equal(expedition.difficulty, 2)
  const level = worldDistrict(materializeWorld(world), expedition)

  for (const plan of Object.values(campaignPlans)) {
    const { starter, frontline, ranged } = plan.catalog.opening
    const [melee, bow] = [frontline, ranged].map(troop => ({ kind: 'unit', troop }))
    const other = plan.race === 'humans' ? 'demons' : 'humans'
    const worker = { kind: 'unit', troop: armySlot(plan.race, other, starter) }
    const archer = { kind: 'unit', troop: armySlot(plan.race, other, ranged) }
    assert.deepEqual(armyFor(plan, []).roster, [starter])
    assert.deepEqual(prepareArmy(plan, [], points, [archer]).selected, [])
    const mixed = prepareArmy(plan, [], 1, [worker])
    assert.deepEqual(armyFor(plan, mixed.draft).roster, [starter, worker.troop])
    assert.equal(mixed.remaining, 0)
    assert.deepEqual(prepareArmy(plan, mixed.draft, 1, [worker, archer]).selected, [archer])
    const before = prepareArmy(plan, [], points, [bow])
    assert.deepEqual(armyFor(plan, before.draft).roster, [starter, ranged])
    assert.equal(before.remaining, points - 1)

    const first = prepareArmy(plan, [], points, [melee])
    assert.equal(first.remaining, 1)
    assert.equal(first.openingMilestone, openingMilestones.factionLocked)
    const recruited = prepareArmy(plan, first.draft, first.remaining, [bow], first.openingMilestone)
    assert.equal(recruited.remaining, 0)
    assert.equal(recruited.openingMilestone, openingMilestones.expeditionAvailable)
    const saved = {
      ...freshCampaign(seed, true), runId: 'first-expedition', revision: 3, race: plan.race,
      owned: [coordinates(capital)], lastVictory: coordinates(capital), battle: coordinates(expedition),
      rewards: recruited.draft, points: recruited.remaining, openingMilestone: recruited.openingMilestone,
    }
    const { campaign } = campaignCodec.decode(campaignCodec.encode(saved))
    assert.deepEqual(campaign, saved)
    const army = armyFor(plan, campaign.rewards)
    assert.deepEqual(army.roster, [starter, frontline, ranged])

    for (const recruit of [frontline, ranged]) {
      const battle = createHorde({ ...level, ...army }, 1)
      const { body } = unitFor(plan.race, recruit)
      const point = level.terrain.trail.find(({ x, y }) =>
        !obstruction(level, x, y, body.radius)
        && Math.hypot(x, y) > 160
        && [...level.buildings, ...level.towers, ...level.guards].every(site => Math.hypot(x - site.x, y - site.y) > 85))
      assert.ok(point)
      battle.select(recruit)
      battle.spawn(point)
      const frame = battle.snapshot()
      assert.equal(frame.count, 1)
      assert.equal(frame.data[5], recruit)
      assert.equal(frame.unitSpecs.player[recruit].race, plan.race)
    }
  }
})

test('the fifth capture awards the faction engineer once, including when reopening older progress', () => {
  const { seed, sites } = world
  const owned = sites.slice(0, 5).map(coordinates)
  const captured = new Map(sites.slice(0, 4).map(site => [site.id, site]))
  const fifth = sites[4]
  assert.equal(victoryPoints(sites[3], captured), 0)
  const points = victoryPoints(fifth, captured)
  assert.equal(points, 1)
  captured.set(fifth.id, fifth)
  assert.equal(victoryPoints(fifth, captured), 0)

  for (const [race, engineerId] of [['humans', 12834], ['demons', 32273]]) {
    const plan = plans[race]
    const engineer = { kind: 'unit', troop: unit.engineer }
    const before = {
      ...freshCampaign(seed, true), runId: 'fifth-capture', revision: 10, race,
      owned: owned.slice(0, 4), lastVictory: owned[3], battle: owned[4],
    }
    assert.equal(siegeRecruit(plan.catalog, before.owned.length, before.rewards), undefined)
    const reward = siegeRecruit(plan.catalog, owned.length, before.rewards)
    assert.deepEqual(reward, engineer)
    assert.equal(siegeRecruit(plan.catalog, owned.length, [reward]), undefined)

    const after = { ...before, owned, lastVictory: owned.at(-1), battle: null }
    const legacy = { ...campaignCodec.encode(before), owned, lastVictory: owned.at(-1), battle: coordinates(sites[5]) }
    const duplicate = [...before.owned, { ...before.lastVictory }]
    assert.throws(() => campaignCodec.decode({ ...legacy, owned: duplicate, lastVictory: before.lastVictory }), InvalidCampaignSave)
    const { campaign: migrated, rewrite } = campaignCodec.decode(legacy)
    assert.ok(rewrite)
    assert.equal(migrated.points, 0)
    assert.deepEqual(migrated.rewards, [engineer])
    assert.deepEqual(migrated.battle, legacy.battle)
    assert.equal(migrated.openingMilestone, openingMilestones.factionChoice)

    const accepted = { ...after, points, rewards: [reward] }
    for (const campaign of [accepted, migrated]) {
      const encoded = campaignCodec.encode(campaign)
      assert.deepEqual(encoded.rewards, [engineerId])
      assert.deepEqual(campaignCodec.decode(encoded), { campaign, rewrite: false })
      assert.ok(armyFor(plan, campaign.rewards).roster.includes(unit.engineer))
      assert.throws(() => campaignCodec.decode({ ...encoded, rewards: [engineerId, engineerId] }), InvalidCampaignSave)
    }
  }
})

test('the first checkpoint and first capture can both be away from the capital with no purchases', () => {
  const outpost = coordinates(world.sites.at(-1))
  const fresh = { ...freshCampaign(world.seed, false), race: 'demons', runId: 'roam', revision: 1, battle: outpost }
  for (const progress of [fresh, { ...fresh, owned: [outpost], lastVictory: outpost, points: 1, battle: null }]) {
    assert.deepEqual(campaignCodec.decode(campaignCodec.encode(progress)).campaign, progress)
  }
})

test('debug faction switches round-trip learned spells, ranks, recruits and shortcuts through a save', () => {
  const recruits = [unit.infantry, unit.archer, unit.engineer].map(troop => ({ kind: 'unit', troop }))
  const rewards = [...recruits, { kind: 'spell', id: 'fury' }, { kind: 'spell', id: 'haste' },
    { kind: 'training', id: 'march' }, { kind: 'training', id: 'march' }]
  const slots = ['eraser', unit.worker, unit.archer, unit.infantry, 'recallAll', 'haste', 'fury']
  const hotbar = saveBindings(armyFor(plans.demons, rewards), slots)
  const humans = switchDebugFaction('demons', rewards, hotbar)
  const record = {
    ...freshCampaign(42, true), runId: 'debug', revision: 1, ...humans,
    openingMilestone: openingMilestones.expeditionAvailable,
  }
  const { campaign } = campaignCodec.decode(campaignCodec.encode(record))
  assert.equal(campaign.race, 'humans')
  const army = armyFor(plans.humans, campaign.rewards)
  assert.deepEqual(restoreSlots(army, campaign.hotbar).slice(4, 7), ['recallAll', 'haste', 'fury'])
  assert.deepEqual(switchDebugFaction(campaign.race, campaign.rewards, campaign.hotbar), { race: 'demons', rewards, hotbar })
})

test('either parent unlocks a shared recruit and removing the last path cancels dependent choices', () => {
  const [melee, veteran, medic, squire, champion, elite] = [
    unit.infantry, unit.infantryVeteran, unit.medic, unit.greatsword, unit.greatswordVeteran, unit.greatswordElite,
  ].map(troop => ({ kind: 'unit', troop }))
  for (const plan of Object.values(campaignPlans)) {
    const draft = choices => prepareUpgrades(plan, [], 6, choices, openingMilestones.factionChoice)
    const spell = { kind: 'spell', id: 'haste' }
    const reserves = { kind: 'ability', id: 'reserves' }
    assert.deepEqual(draft([spell, reserves]).selected, [spell, reserves])
    assert.deepEqual(draft([elite, champion]).selected, [])
    const both = draft([melee, veteran, squire, champion, elite, medic])
    assert.equal(both.remaining, 0)
    const alternative = draft(both.selected.filter(choice => choice !== veteran))
    assert.equal(alternative.remaining, 1)
    assert.equal([...routes(alternative.trees).values()].filter(({ node }) => node.rank).length, 6)
    assert.deepEqual(draft(alternative.selected.filter(choice => choice !== medic)).selected, [melee])
    assert.deepEqual(draft([reserves, medic, squire]).selected, [reserves])
  }
})
