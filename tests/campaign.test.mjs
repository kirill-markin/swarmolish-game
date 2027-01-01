import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec, InvalidCampaignSave } from '../src/campaign-codec.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { armySlot, unit, unitFor } from '../src/content/units.ts'
import { campaignPlans, prepareUpgrades, routes, upgradeTrees } from '../src/upgrade-draft.ts'
import { maxSkillRewards } from '../src/upgrade-trees/index.ts'
import { switchDebugFaction } from '../src/debug-faction.ts'
import { restoreSlots, saveBindings } from '../src/input/hotbar-layout.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { districtDifficulty, worldDistrict } from '../src/generation/world-settlements.ts'
import { markerLayout } from '../src/rendering/atlas-markers.ts'
import { armyFor, openingMilestones, plans, siegeRecruit, trainUnit, victoryPoints } from '../src/progression.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { obstruction } from '../src/terrain.ts'

const world = planWorld(42, freshCampaign(42, false).layout)
const coordinates = ({ col, row }) => ({ col, row })

test('overview landmarks share one difficulty scale, including cities of the same kind', () => {
  const region = materializeWorld(world)
  const pending = markerLayout(world.sites)
  const landmarks = world.sites.filter(site => pending.widths.has(site.id))
    .map(site => ({ ...site, difficulty: districtDifficulty(region, site) }))
    .sort((a, b) => a.difficulty - b.difficulty)
  const peak = landmarks.at(-1)
  const citadel = landmarks.find(site => site.kind === 'Citadel')
  const remaining = landmarks.slice(0, -1)
  assert.deepEqual(markerLayout([...remaining, { ...peak, difficulty: 0 }]).widths, pending.widths)
  const { widths } = markerLayout(landmarks)
  assert.equal(widths.get(peak.id), 80)
  assert.ok(widths.get(peak.id) > 2 * widths.get(citadel.id))
  for (const [i, site] of landmarks.entries()) {
    if (i && site.difficulty > landmarks[i - 1].difficulty) {
      assert.ok(widths.get(site.id) > widths.get(landmarks[i - 1].id))
    }
  }
  assert.equal(markerLayout(remaining).widths.get(remaining.at(-1).id), 80)
})

test('either faction can spend its capital reward on the first recruits and open the expedition', () => {
  const { capital, seed } = world
  const owned = new Map()
  const { frontier } = campaignSites(world)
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
    assert.deepEqual(prepareUpgrades(plan, [], points, [archer]).selected, [])
    const mixed = prepareUpgrades(plan, [], 1, [worker])
    assert.deepEqual(armyFor(plan, mixed.draft).roster, [starter, worker.troop])
    assert.equal(mixed.remaining, 0)
    assert.deepEqual(prepareUpgrades(plan, mixed.draft, 1, [worker, archer]).selected, [archer])
    const before = prepareUpgrades(plan, [], points, [bow])
    assert.deepEqual(armyFor(plan, before.draft).roster, [starter, ranged])
    assert.equal(before.remaining, points - 1)

    const first = prepareUpgrades(plan, [], points, [melee])
    assert.equal(first.remaining, 1)
    assert.equal(first.openingMilestone, openingMilestones.factionLocked)
    const recruited = prepareUpgrades(plan, first.draft, first.remaining, [bow], first.openingMilestone)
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
    assert.deepEqual(army.roster, plan.catalog.order.slice(0, 3).map(unit => unit.slot))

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

test('the fifth capture awards the siege specialist once, even across a reload', () => {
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
    const interrupted = { ...campaignCodec.encode(before), owned, lastVictory: owned.at(-1), battle: coordinates(sites[5]) }
    const duplicate = [...before.owned, { ...before.lastVictory }]
    assert.throws(() => campaignCodec.decode({ ...interrupted, owned: duplicate, lastVictory: before.lastVictory }), InvalidCampaignSave)
    const { campaign: migrated, rewrite } = campaignCodec.decode(interrupted)
    assert.ok(rewrite)
    assert.equal(migrated.points, 0)
    assert.deepEqual(migrated.rewards, [engineer])
    assert.deepEqual(migrated.battle, interrupted.battle)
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
  const rewards = [...recruits, { kind: 'spell', id: 'fireball' }, { kind: 'spell', id: 'healing' },
    { kind: 'training', id: 'fireball.damage.1' }, { kind: 'training', id: 'fireball.damage.2' },
    { kind: 'training', id: 'demons.archer.limit.1' }, { kind: 'training', id: 'demons.archer.firingRate.1' },
    { kind: 'training', id: 'demons.archer.poison.1' }]
  const slots = ['eraser', unit.worker, unit.archer, unit.infantry, 'recallAll', 'healing', 'fireball']
  const hotbar = saveBindings(armyFor(plans.demons, rewards), slots)
  const humans = switchDebugFaction('demons', rewards, hotbar)
  const record = {
    ...freshCampaign(42, true), runId: 'debug', revision: 1, ...humans,
    openingMilestone: openingMilestones.expeditionAvailable,
  }
  const { campaign } = campaignCodec.decode(campaignCodec.encode(record))
  assert.equal(campaign.race, 'humans')
  const army = armyFor(plans.humans, campaign.rewards)
  assert.equal(army.unitRanks[unit.archer], 2)
  assert.equal(army.upgrades['humans.archer.firingRate'], 1)
  assert.equal(army.upgrades['demons.archer.poison'], 1)
  assert.deepEqual(restoreSlots(army, campaign.hotbar).slice(4, 7), ['recallAll', 'healing', 'fireball'])
  assert.deepEqual(switchDebugFaction(campaign.race, campaign.rewards, campaign.hotbar), { race: 'demons', rewards, hotbar })
})

test('unit limits, combat training and spells have independently priced one-time steps', () => {
  const plan = campaignPlans.demons
  const archer = armySlot('demons', 'humans', unit.archer)
  const recruit = troop => ({ kind: 'unit', troop })
  const train = id => ({ kind: 'training', id })
  const opening = [recruit(armySlot('demons', 'humans', unit.worker)), recruit(archer), recruit(unit.archer)]
  const draft = (points, choices) => prepareUpgrades(plan, opening, points, choices, openingMilestones.expeditionAvailable)
  const caps = [1, 2, 3, 4].map(n => train('humans.archer.limit.' + n))
  assert.deepEqual(draft(11, caps.slice(1)).selected, [])
  assert.deepEqual(draft(10, caps).selected, caps.slice(0, 3))
  const all = draft(11, [...caps, ...caps])
  assert.equal(all.remaining, 0)
  assert.deepEqual(all.selected, caps)
  const army = armyFor(plan, all.draft)
  assert.equal(army.unitRanks[archer], 5)
  assert.equal(army.unitRanks[unit.archer], 1)
  assert.equal(unitFor('humans', unit.archer).summonLimits[army.unitRanks[archer] - 1], 90)

  const range = train('humans.archer.range.1')
  const spell = { kind: 'spell', id: 'fireball' }
  const split = train('fireball.split.1')
  assert.deepEqual(draft(5, [range, spell, split]).selected, [range, spell, split])
  const independent = draft(5, [range, split, range])
  assert.deepEqual(independent.selected, [range])
  const trained = armyFor(plan, independent.draft)
  assert.equal(trained.unitRanks[archer], 1)
  const bow = unitFor('humans', unit.archer)
  const spines = unitFor('demons', unit.archer)
  assert.ok(trainUnit(bow, trained.upgrades).powers[0].trigger > bow.powers[0].trigger)
  assert.deepEqual(trainUnit(spines, trained.upgrades).powers, spines.powers)
})

test('Max all skills grants exactly the full purchased tree and restores every node', () => {
  for (const plan of Object.values(campaignPlans)) {
    const choices = [...routes(upgradeTrees(plan, [], 0)).values()].filter(({ node }) => !node.rank)
    const budget = choices.reduce((sum, { node }) => sum + node.cost, 0)
    const bought = prepareUpgrades(plan, [], budget, choices.map(({ node }) => node.reward), openingMilestones.factionChoice)
    assert.equal(bought.complete, true)
    assert.equal(bought.remaining, 0)
    const rewards = maxSkillRewards(plan.race)
    assert.deepEqual(new Set(rewards), new Set(bought.draft))
    const save = {
      ...freshCampaign(42, true), race: plan.race, runId: 'complete', revision: 1,
      openingMilestone: bought.openingMilestone, rewards,
    }
    const { campaign } = campaignCodec.decode(campaignCodec.encode(save))
    const reloaded = prepareUpgrades(plan, campaign.rewards, budget, campaign.rewards, campaign.openingMilestone)
    assert.equal(reloaded.complete, true)
    assert.equal(reloaded.remaining, budget)
    assert.deepEqual(reloaded.selected, [])
  }
})
