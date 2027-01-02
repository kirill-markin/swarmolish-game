import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec, InvalidCampaignSave } from '../src/campaign-codec.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { armySlot, armyUnitFor, unit, unitCatalogs, unitFor } from '../src/content/units.ts'
import { prepareUpgrades, routes, upgradeTrees } from '../src/upgrade-draft.ts'
import { maxSkillRewards } from '../src/upgrade-trees/index.ts'
import { switchDebugFaction } from '../src/debug-faction.ts'
import { restoreSlots, saveBindings } from '../src/input/hotbar-layout.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { districtDifficulty, worldDistrict } from '../src/generation/world-settlements.ts'
import { markerLayout } from '../src/rendering/atlas-markers.ts'
import { impactPoints } from '../src/legendary-impact.ts'
import { armyFor, impReward, openingMilestones, trainUnit, victoryPoints } from '../src/progression.ts'
import { createArmyHorde } from '../src/simulation/horde.ts'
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
  assert.equal(widths.get(peak.id), 100)
  assert.ok(widths.get(peak.id) > 2 * widths.get(citadel.id))
  for (const [i, site] of landmarks.entries()) {
    if (i && site.difficulty > landmarks[i - 1].difficulty) {
      assert.ok(widths.get(site.id) > widths.get(landmarks[i - 1].id))
    }
  }
  assert.equal(markerLayout(remaining).widths.get(remaining.at(-1).id), widths.get(peak.id))
})

test('the strongest city stands out and reveals its smaller neighbors as the map zooms in', () => {
  const city = world.sites.find(s => s.giant)
  const sites = [500, 600, 700].map((difficulty, i) => ({ ...city, id: i, difficulty, x: 0, y: i * 14000 }))
  const { widths, thresholds } = markerLayout(sites)
  assert.ok(widths.get(2) >= 1.3 * widths.get(1))
  assert.ok(widths.get(2) >= 1.6 * widths.get(0))
  assert.ok(!thresholds.has(2))
  assert.ok(thresholds.get(1) > .01 && thresholds.get(1) < .02)
  assert.deepEqual(markerLayout(sites.toReversed()), { widths, thresholds })
})

test('the wizard can spend the capital reward on either branch and summon recruits from both', () => {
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

  const opening = freshCampaign(seed, true).rewards
  assert.deepEqual(opening, [impReward])
  const recruit = (race, slot) => ({ kind: 'unit', troop: armySlot(race, slot) })
  const peasant = recruit('humans', unit.worker)
  const archer = recruit('humans', unit.archer)
  const melee = recruit('demons', unitCatalogs.demons.opening.frontline)
  const damage = { kind: 'training', id: 'demons.worker.damage.1' }
  assert.deepEqual(prepareUpgrades(opening, points, [melee, damage]).selected, [melee])
  assert.deepEqual(prepareUpgrades(opening, points, [damage, melee]).selected, [damage])
  const early = prepareUpgrades(opening, points, [archer])
  assert.deepEqual(early.selected, [])
  assert.equal(early.openingMilestone, openingMilestones.unspent)
  const first = prepareUpgrades(opening, points, [peasant])
  assert.equal(first.remaining, 1)
  assert.equal(first.openingMilestone, openingMilestones.started)
  assert.deepEqual(armyFor(first.draft).roster, [impReward.troop, peasant.troop])
  assert.deepEqual(prepareUpgrades(first.draft, first.remaining, [archer]).selected, [])
  const balance = first.remaining + victoryPoints(expedition, owned)
  const mixed = prepareUpgrades(first.draft, balance, [peasant, archer], first.openingMilestone)
  assert.deepEqual(mixed.selected, [archer])
  assert.equal(mixed.remaining, 0)
  const recruited = prepareUpgrades(mixed.draft, 2, [melee], mixed.openingMilestone)
  assert.equal(recruited.remaining, 0)
  assert.equal(recruited.openingMilestone, openingMilestones.expeditionAvailable)
  const saved = {
    ...freshCampaign(seed, true), runId: 'first-expedition', revision: 3,
    owned: [coordinates(capital)], lastVictory: coordinates(capital), battle: coordinates(expedition),
    rewards: recruited.draft, points: recruited.remaining, openingMilestone: recruited.openingMilestone,
  }
  const { campaign } = campaignCodec.decode(campaignCodec.encode(saved))
  assert.deepEqual(campaign, saved)
  const army = armyFor(campaign.rewards)
  assert.deepEqual(army.roster, [impReward.troop, melee.troop, peasant.troop, archer.troop])

  for (const [slot, race] of [[melee.troop, 'demons'], [archer.troop, 'humans']]) {
    const battle = createArmyHorde({ ...level, ...army }, 1)
    const { body } = armyUnitFor(slot)
    const point = level.terrain.trail.find(({ x, y }) =>
      !obstruction(level, x, y, body.radius)
      && Math.hypot(x, y) > 160
      && [...level.buildings, ...level.towers, ...level.guards].every(site => Math.hypot(x - site.x, y - site.y) > 85))
    assert.ok(point)
    battle.select(slot)
    battle.spawn(point)
    const frame = battle.snapshot()
    assert.equal(frame.count, 1)
    assert.equal(frame.data[5], slot)
    assert.equal(frame.unitSpecs.player[slot].race, race)
  }
})

test('only the final new claim wins, including a multi-site strike and a restored kingdom', () => {
  const { sites, seed } = world
  const map = campaignSites(world)
  const owned = new Map(sites.slice(2).map(site => [site.id, site]))
  const [capital, village] = sites
  assert.equal(map.isLastEnemy(owned, capital.id), false)
  owned.set(capital.id, capital)
  assert.equal(map.isLastEnemy(owned, capital.id), false)
  assert.equal(map.isLastEnemy(owned, village.id), true)
  owned.set(village.id, village)
  const saved = {
    ...freshCampaign(seed, true), runId: 'won', revision: 1, battle: null,
    towns: [{ id: capital.id, race: 'humans', level: 1 }],
    owned: Array.from(owned.values(), coordinates), lastVictory: coordinates(village),
  }
  const { campaign } = campaignCodec.decode(campaignCodec.encode(saved))
  const restored = new Map(campaign.owned.map(({ col, row }) => {
    const site = map.at(col, row)
    return [site.id, site]
  }))
  assert.equal(restored.size, sites.length)
  assert.equal(map.isLastEnemy(restored, village.id), false)
})

test('the fifth capture adds one point exactly once and unlocks no extra troops on reload', () => {
  const { seed, sites } = world
  const owned = sites.slice(0, 5).map(coordinates)
  const captured = new Map(sites.slice(0, 4).map(site => [site.id, site]))
  const fifth = { ...sites[4], difficulty: districtDifficulty(materializeWorld(world), sites[4]) }
  assert.equal(victoryPoints(sites[3], captured), 0)
  const points = victoryPoints(fifth, captured)
  assert.equal(points, victoryPoints(fifth, new Map()) + 1)
  captured.set(fifth.id, fifth)
  assert.equal(victoryPoints(fifth, captured), 0)
  const sixth = { ...sites[5], difficulty: districtDifficulty(materializeWorld(world), sites[5]) }
  assert.equal(victoryPoints(sixth, captured), victoryPoints(sixth, new Map()))
  const after = {
    ...freshCampaign(seed, true), runId: 'fifth-capture', revision: 10,
    owned, lastVictory: owned.at(-1), battle: null, points,
  }
  const encoded = campaignCodec.encode(after)
  assert.deepEqual(campaignCodec.decode(encoded), { campaign: after, rewrite: false })
  const duplicate = [...owned, { ...after.lastVictory }]
  assert.throws(() => campaignCodec.decode({ ...encoded, owned: duplicate }), InvalidCampaignSave)
})

test('a legendary strike previews only new captures and awards the fifth bonus once across the area', () => {
  const owned = new Map(world.sites.slice(0, 3).map(site => [site.id, site]))
  const towns = [{ id: 0, race: 'humans', level: 100 }]
  const targets = [world.sites[0], { id: -1, difficulty: 4 }, { id: -2, difficulty: 512 }, { id: -3, difficulty: 1024 }]
  const preview = impactPoints(targets, owned, towns)
  assert.equal(preview, 1 + (16 + 8 + 1) + (23 + 10))
  let total = 0
  for (const target of targets) {
    total += victoryPoints(target, owned, towns, 'legendary')
    owned.set(target.id, target)
  }
  assert.equal(total, preview)
  assert.equal(impactPoints(targets, owned, towns), 0)
})

test('the first checkpoint and first capture can both be away from the capital with no purchases', () => {
  const outpost = coordinates(world.sites.at(-1))
  const fresh = { ...freshCampaign(world.seed, false), runId: 'roam', revision: 1, battle: outpost }
  for (const progress of [fresh, { ...fresh, owned: [outpost], lastVictory: outpost, points: 1, battle: null }]) {
    assert.deepEqual(campaignCodec.decode(campaignCodec.encode(progress)).campaign, progress)
  }
})

test('debug faction switches round-trip learned spells, ranks, recruits and shortcuts through a save', () => {
  const recruits = [unit.infantry, unit.archer, unit.engineer].map(troop => ({ kind: 'unit', troop }))
  const rewards = [impReward, ...recruits, { kind: 'spell', id: 'fireball' }, { kind: 'spell', id: 'healing' },
    { kind: 'training', id: 'fireball.damage.1' },
    { kind: 'training', id: 'demons.archer.limit.1' }, { kind: 'training', id: 'demons.archer.damage.1' },
    { kind: 'training', id: 'demons.archer.poison.1' }]
  const slots = ['eraser', unit.worker, unit.archer, unit.infantry, 'recallAll', 'healing', 'fireball']
  const hotbar = saveBindings(armyFor(rewards), slots)
  const humans = switchDebugFaction(rewards, hotbar)
  const record = {
    ...freshCampaign(42, true), runId: 'debug', revision: 1, ...humans,
    openingMilestone: openingMilestones.expeditionAvailable,
  }
  const { campaign } = campaignCodec.decode(campaignCodec.encode(record))
  const army = armyFor(campaign.rewards)
  assert.equal(army.roster[0], armySlot('humans', unit.worker))
  assert.equal(army.unitRanks[armySlot('humans', unit.archer)], 2)
  assert.equal(army.upgrades['demons.archer.damage'], 1)
  assert.equal(army.upgrades['demons.archer.poison'], 1)
  assert.deepEqual(restoreSlots(army, campaign.hotbar).slice(4, 7), ['recallAll', 'healing', 'fireball'])
  assert.deepEqual(switchDebugFaction(campaign.rewards, campaign.hotbar), { rewards, hotbar })
})

test('unit limits, combat training and spells have independently priced one-time steps', () => {
  const archer = armySlot('humans', unit.archer)
  const recruit = troop => ({ kind: 'unit', troop })
  const train = id => ({ kind: 'training', id })
  const opening = [impReward, recruit(armySlot('humans', unit.worker)), recruit(archer), recruit(unit.archer)]
  const draft = (points, choices) => prepareUpgrades(opening, points, choices, openingMilestones.expeditionAvailable)
  const caps = [1, 2, 3, 4].map(n => train('humans.archer.limit.' + n))
  assert.deepEqual(draft(64, caps.slice(1)).selected, [])
  assert.deepEqual(draft(63, caps).selected, caps.slice(0, 3))
  const all = draft(64, [...caps, ...caps])
  assert.equal(all.remaining, 0)
  assert.deepEqual(all.selected, caps)
  const army = armyFor(all.draft)
  assert.equal(army.unitRanks[archer], 5)
  assert.equal(army.unitRanks[unit.archer], 1)
  assert.equal(unitFor('humans', unit.archer).summonLimits[army.unitRanks[archer] - 1], 1200)

  const range = train('humans.archer.range.1')
  const spell = { kind: 'spell', id: 'fireball' }
  const split = train('fireball.split.1')
  assert.deepEqual(draft(7, [range, spell, split]).selected, [range, spell, split])
  const independent = draft(5, [range, split, range])
  assert.deepEqual(independent.selected, [range])
  const trained = armyFor(independent.draft)
  assert.equal(trained.unitRanks[archer], 1)
  const bow = unitFor('humans', unit.archer)
  const spines = unitFor('demons', unit.archer)
  assert.equal(trainUnit(bow, trained.upgrades).powers[0].trigger, 150)
  assert.deepEqual(trainUnit(spines, trained.upgrades).powers, spines.powers)
})

test('Max all skills grants exactly the full purchased tree and restores every node', () => {
  for (const race of Object.keys(unitCatalogs)) {
    const starter = armySlot(race, unit.worker)
    const opening = [{ kind: 'unit', troop: starter }]
    const choices = [...routes(upgradeTrees(opening, 0)).values()].filter(({ node }) => !node.rank)
    const budget = choices.reduce((sum, { node }) => sum + node.cost, 0)
    const bought = prepareUpgrades(opening, budget, choices.map(({ node }) => node.reward), openingMilestones.unspent)
    assert.equal(bought.complete, true)
    assert.equal(bought.remaining, 0)
    const rewards = maxSkillRewards(starter)
    assert.equal(armyFor(rewards).roster[0], starter)
    assert.deepEqual(new Set(rewards), new Set(bought.draft))
    const save = {
      ...freshCampaign(42, true), runId: 'complete', revision: 1,
      openingMilestone: bought.openingMilestone, rewards,
    }
    const { campaign } = campaignCodec.decode(campaignCodec.encode(save))
    const reloaded = prepareUpgrades(campaign.rewards, budget, campaign.rewards, campaign.openingMilestone)
    assert.equal(reloaded.complete, true)
    assert.equal(reloaded.remaining, budget)
    assert.deepEqual(reloaded.selected, [])
  }
})
