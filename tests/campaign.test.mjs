import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec, InvalidCampaignSave } from '../src/campaign-codec.ts'
import { battleSnapshots } from '../src/battle-snapshots.ts'
import { createKingdomStats } from '../src/kingdom-stats.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { battleLessons, onboardingControls, restoreOnboardings, saveOnboardings } from '../src/onboarding.ts'
import { unit, unitFor } from '../src/content/units.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { worldDistrict } from '../src/generation/world-settlements.ts'
import { armyFor, openingMilestones, plans, prepareArmy, siegeRecruit, victoryPoints } from '../src/progression.ts'
import { createHorde } from '../src/simulation/horde.ts'
import { obstruction } from '../src/terrain.ts'

const world = planWorld(42)
const coordinates = ({ col, row }) => ({ col, row })

test('either faction can spend its capital reward on the first recruits and open the expedition', () => {
  const { capital, seed } = world
  const owned = new Map()
  const { frontier } = campaignSites(world, { layout: 3, owned: [], battle: capital })
  assert.deepEqual([...frontier(owned)], [capital])
  const points = victoryPoints(capital, owned)
  assert.equal(points, 2)
  owned.set(capital.id, capital)
  assert.equal(victoryPoints(capital, owned), 0)
  const [expedition] = frontier(owned)
  assert.equal(expedition.difficulty, 2)
  const level = worldDistrict(materializeWorld(world), expedition)

  for (const plan of Object.values(plans)) {
    const { starter, frontline, ranged } = plan.catalog.opening
    const [melee, bow] = [frontline, ranged].map(troop => ({ kind: 'unit', troop }))
    const before = prepareArmy(plan, [], points, [bow])
    assert.deepEqual(armyFor(plan, before.draft).roster, [starter])
    assert.equal(before.remaining, points)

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
  const peer = [...captured.values()].find(site => site.difficulty === fifth.difficulty)
  assert.ok(peer)
  assert.equal(victoryPoints(peer, captured), 0)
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

test('a victory received during inspection survives reload before the frozen frame is presented', () => {
  const capital = coordinates(world.capital)
  const progress = { ...freshCampaign(world.seed, true), race: 'demons', runId: 'inspect', revision: 1 }
  const stats = createKingdomStats(undefined)
  let saved = campaignCodec.encode(progress)
  let captures = 0
  const shown = []
  const snapshots = battleSnapshots(stats, {
    session: () => 7, record: assert.fail, hold() {}, lessons() {},
    present: data => shown.push([data.tick, snapshots.frozen]),
    victory() {
      captures++
      saved = campaignCodec.encode({ ...progress, owned: [capital], lastVictory: capital, battle: null,
        points: victoryPoints(world.capital, new Map()) })
      snapshots.afterInspection(() => shown.push(['capture', snapshots.frozen]))
    },
  })

  const resume = snapshots.freeze()
  snapshots.receive({ sessionId: 7, tick: 23, hp: [0], guards: [], changes: new Map([['destroyed:Hut', 1]]) })
  const { campaign } = campaignCodec.decode(structuredClone(saved))
  assert.deepEqual(campaign.owned, [capital])
  assert.deepEqual(campaign.lastVictory, capital)
  assert.equal(campaign.points, 2)
  assert.equal(campaign.battle, null)
  assert.equal(stats.totals().get('destroyed:Hut'), 1)
  assert.deepEqual(shown, [])
  resume()
  assert.deepEqual(shown, [[23, true], ['capture', true]])
  assert.equal(snapshots.frozen, false)
  assert.equal(captures, 1)
  assert.equal(stats.totals().get('destroyed:Hut'), 1)
})

test('held frames report troop totals and brush deltas once, within the same battle', () => {
  const progress = [], shown = []
  const frames = battleSnapshots(createKingdomStats(undefined), {
    session: () => 7, record: assert.fail, victory: assert.fail, hold() {},
    present: data => shown.push(data.count),
    lessons: (data, erased) => progress.push([data.count, erased]),
  })
  const frame = { sessionId: 7, district: 1, count: 39, erasedByBrush: 5, awaitingRaid: true }
  frames.receive(frame)
  const resume = frames.freeze()
  frames.receive({ ...frame, count: 40 })
  frames.receive({ ...frame, sessionId: 6, erasedByBrush: 60 })
  frames.receive({ ...frame, count: 21, erasedByBrush: 24 })
  frames.receive({ ...frame, count: 20, erasedByBrush: 25 })
  frames.receive({ ...frame, district: 2, count: 1, erasedByBrush: 50 })
  assert.deepEqual(shown, [39])
  const expected = [[39, 0], [40, 0], [21, 19], [20, 1], [1, 0]]
  assert.deepEqual(progress, expected)
  resume()
  assert.deepEqual(progress, expected)
  assert.equal(shown.at(-1), 1)
})

test('inspection saves each eligible brush lesson before showing its completion on exit', () => {
  const progress = { ...freshCampaign(world.seed, false), race: 'demons', runId: 'lessons', revision: 1 }
  const saves = [], completed = []
  const frames = battleSnapshots(createKingdomStats(undefined), {
    session: () => 7, record: assert.fail, victory: assert.fail, hold() {}, present() {},
    lessons: (frame, erased) => lesson.receive(frame, erased),
  })
  const lesson = battleLessons(progress, frames, {
    controls: () => controls, strays: () => frames.frozen ? undefined : [],
    nearby: frame => frame.district === 1, owned: () => false,
    onEraseGoal() {}, showObjectives() {}, updateOnboarding: assert.fail,
    showCompletion: key => completed.push(key),
    save: () => saves.push(campaignCodec.encode({ ...progress, ...saveOnboardings(lesson.pending) })),
  })
  const restore = () => restoreOnboardings(campaignCodec.decode(structuredClone(saves.at(-1))).campaign)
  let controls = onboardingControls(lesson.pending, 0, 0, lesson.eraserReady)
  const frame = { sessionId: 7, district: 1, count: 40, erasedByBrush: 0, awaitingRaid: true }
  frames.receive(frame)
  assert.equal(lesson.pending.draw, true)
  lesson.lineDrawn = true
  const before = { ...frame, count: 39 }
  frames.receive(before)
  const resumeDraw = lesson.freeze(before)
  frames.receive({ ...frame, district: 2 })
  assert.equal(saves.length, 0)
  frames.receive(frame)
  assert.equal(saves.length, 1)
  assert.deepEqual(restore(), { ...restoreOnboardings(progress), draw: false })
  frames.receive(frame)
  lesson.countErased(20)
  assert.equal(lesson.erased, 0)
  assert.deepEqual(completed, [])
  resumeDraw()
  assert.deepEqual(completed, ['draw'])
  assert.equal(saves.length, 1)

  controls = onboardingControls(lesson.pending, 0, 0, lesson.eraserReady)
  assert.equal(controls.step, 'erase')
  const resumeErase = lesson.freeze(frame)
  frames.receive({ ...frame, count: 21, erasedByBrush: 19 })
  assert.equal(lesson.erased, 19)
  assert.equal(saves.length, 1)
  frames.receive({ ...frame, count: 20, erasedByBrush: 20 })
  assert.equal(saves.length, 2)
  assert.deepEqual(restore(), { ...restoreOnboardings(progress), draw: false, erase: false })
  frames.receive({ ...frame, count: 19, erasedByBrush: 21 })
  assert.deepEqual(completed, ['draw'])
  resumeErase()
  assert.deepEqual(completed, ['draw', 'erase'])
  assert.equal(saves.length, 2)
})
