import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec, catalogVersion, createCampaignCodec, InvalidCampaignSave, UnsupportedCampaignSave } from '../src/campaign-codec.ts'
import { assertCampaignReset, CampaignConflict, freshCampaign } from '../src/campaign-save.ts'
import { createKingdom } from '../src/generation/campaign.ts'
import { defaultPlayerColor } from '../src/content/player-color.ts'
import { defineUnitCatalogs, unit, unitCatalogs } from '../src/content/units.ts'
import { normalizeLegacyCampaign } from '../src/legacy-campaign-save.ts'
import {
  armyFor, createArmyPlan, factionHasUpgrade, openingMilestones, openingRecruited, plans, prepareArmy, upgradeTree,
} from '../src/progression.ts'

const capital = { col: 0, row: 0 }
const village = { col: 1, row: -1 }
const nextSite = { col: 2, row: -1 }
const midgame = {
  version: 4, catalogVersion, runId: '1909039760-944656736-3241170261-175383729', revision: 28, seed: 4142725101, layout: 1,
  points: 7, race: 52749, owned: [capital, village], lastVictory: village, battle: nextSite, lineDrawn: true,
  playerColor: defaultPlayerColor, openingMilestone: openingMilestones.expeditionAvailable,
  rewards: [10863, 15602, 25986, 52603, 52603, 6360, 39246, 13289],
}
const opening = {
  ...midgame, revision: 0, points: 0, owned: [], lastVictory: null, battle: capital, lineDrawn: false,
  openingMilestone: openingMilestones.factionChoice, rewards: [],
}
const firstPurchase = {
  ...midgame, revision: 3, points: 1, owned: [capital], lastVictory: capital, battle: null,
  openingMilestone: openingMilestones.factionLocked, rewards: [10863],
}
const recruit = troop => ({ kind: 'unit', troop })
const learn = id => ({ kind: 'ability', id })
const train = id => ({ kind: 'training', id })
const spell = id => ({ kind: 'spell', id })

function reopen(wire, codec) {
  const { campaign } = codec.decode(wire)
  const canonical = codec.encode(campaign)
  assert.deepEqual(codec.decode(structuredClone(canonical)), { campaign, rewrite: false })
  return { campaign, canonical }
}

test('published v1 Human and Demon purchases keep their points and gain the purchased bow’s frontline across reopen', () => {
  const oldCampaigns = [
    { race: 'humans', purchases: midgame.rewards,
      rewards: [recruit(1), learn('shieldWall'), train('swords'), train('swords'), learn('sappers'), spell('haste'), spell('aegis')] },
    { race: 'demons', purchases: [2172, 9467, 32671, 6360, 52603, 31964, 39246],
      rewards: [recruit(1), learn('lastBlast'), learn('sappers'), train('swords'), spell('fury'), spell('haste')] },
  ]
  for (const { race, rewards, purchases } of oldCampaigns) {
    const raw = { ...midgame, version: 1, race, rewards }
    const { campaign, canonical } = reopen(normalizeLegacyCampaign(raw), campaignCodec)
    assert.deepEqual(canonical, { ...midgame, race: race === 'humans' ? 52749 : 14373, rewards: purchases })
    assert.deepEqual(campaign.rewards, [recruit(unit.infantry), ...rewards])
    const army = armyFor(plans[race], campaign.rewards)
    assert.ok(openingRecruited(plans[race], army.roster))
    assert.ok(army.abilities.has('sappers'))
    assert.equal(army.upgrades.swords, race === 'humans' ? 2 : 1)
    assert.ok(army.spells.has(race === 'humans' ? 'aegis' : 'fury'))
  }
})

test('published v1 capital credit and the untouched Human faction choice migrate once', () => {
  for (const race of ['humans', 'demons']) {
    const raw = { ...midgame, version: 1, race, battle: null, rewards: [] }
    const { campaign } = reopen(normalizeLegacyCampaign(raw), campaignCodec)
    assert.equal(campaign.points, midgame.points + 1)
    assert.deepEqual(campaign.rewards, [])
    assert.equal(campaign.race, race)
  }

  const untouched = { ...opening, version: 1, race: 'humans' }
  assert.deepEqual(reopen(normalizeLegacyCampaign(untouched), campaignCodec).canonical, { ...opening, race: null })
  for (const active of [{ ...untouched, lineDrawn: true }, { ...untouched, revision: 1 }, { ...untouched, race: 'demons' }]) {
    const { campaign } = reopen(normalizeLegacyCampaign(active), campaignCodec)
    assert.equal(campaign.race, active.race)
    assert.equal(campaign.lineDrawn, active.lineDrawn)
    assert.equal(campaign.revision, active.revision)
    assert.equal(campaign.points, 0)
  }
})

test('published v2 slots and names encode as numeric purchases for each faction without capital credit', () => {
  for (const [race, faction, frontline, archer, veteran, magic] of [
    ['humans', 52749, 10863, 15602, 25633, 'haste'],
    ['demons', 14373, 2172, 9467, 38723, 'fury'],
  ]) {
    const raw = { ...midgame, version: 2, race, rewards: [recruit(0), recruit(1), recruit(3), spell(magic)] }
    const { canonical } = reopen(normalizeLegacyCampaign(raw), campaignCodec)
    assert.deepEqual(canonical, {
      ...midgame, race: faction, rewards: [frontline, archer, veteran, race === 'humans' ? 39246 : 31964],
    })
  }
  assert.deepEqual(reopen(normalizeLegacyCampaign({ ...opening, version: 2, race: null }), campaignCodec).canonical,
    { ...opening, race: null })
})

const publishedV3 = {
  version: 3, runId: midgame.runId, revision: 28, seed: 4142725101,
  points: 7, race: 'humans', playerColor: '#9a2cFE', lineDrawn: true,
  rewards: [recruit(0), recruit(1), recruit(3)],
}

test('published v3 grids and regions migrate to v4 with the same campaign identity and checkpoint', () => {
  for (const [layout, village, town] of [
    [1, { col: -1, row: 0 }, { col: -1, row: 1 }],
    [2, { col: 1, row: 0 }, { col: 2, row: 0 }],
  ]) {
    const raw = { ...publishedV3, layout, owned: [capital, village], lastVictory: village, battle: town }
    const { campaign, canonical } = reopen(normalizeLegacyCampaign(raw), campaignCodec)
    assert.deepEqual(canonical, {
      ...midgame, layout, owned: raw.owned, lastVictory: village, battle: town,
      playerColor: raw.playerColor, rewards: [10863, 15602, 25633],
    })
    const world = createKingdom(campaign.seed, campaign.layout)
    assert.deepEqual(world.at(campaign.battle.col, campaign.battle.row), world.trail[2])
    assert.equal(campaign.openingMilestone, openingMilestones.expeditionAvailable)
  }

  const pending = { ...publishedV3, layout: 2, owned: [capital], lastVictory: capital, battle: null, points: 1, rewards: [recruit(0)] }
  const { campaign } = reopen(normalizeLegacyCampaign(pending), campaignCodec)
  assert.equal(campaign.points, 1)
  assert.equal(campaign.openingMilestone, openingMilestones.factionLocked)
})

test('v3 and v4 require a supported layout while v1 and v2 retain the legacy grid', () => {
  const raw = { ...publishedV3, owned: [capital, village], lastVictory: village, battle: nextSite }
  for (const layout of [undefined, null, 0, '2', 3, NaN]) {
    assert.throws(() => campaignCodec.decode(normalizeLegacyCampaign({ ...raw, layout })), /invalid layout/)
    assert.throws(() => campaignCodec.decode({ ...midgame, layout }), /invalid layout/)
  }
  for (const [version, rewards] of [[1, [recruit(1)]], [2, [recruit(0), recruit(1)]]]) {
    const legacy = { ...raw, version, rewards }
    assert.equal(reopen(normalizeLegacyCampaign(legacy), campaignCodec).campaign.layout, 1)
  }
  const { canonical } = reopen(campaignCodec.encode({ ...freshCampaign(midgame.seed, false), runId: midgame.runId, revision: 0 }), campaignCodec)
  assert.equal(canonical.version, 4)
  assert.equal(canonical.layout, 2)
  assert.equal(canonical.race, null)
})

function withHumanCatalog(entries, retired) {
  const { humans, demons } = unitCatalogs
  return defineUnitCatalogs({
    humans: { ...humans, entries, retired },
    demons: { ...demons, entries: demons.order, retired: [] },
  })
}

function treeNode(node, troop) {
  return node.reward.kind === 'unit' && node.reward.troop === troop ? node
    : node.children.map(child => treeNode(child, troop)).find(Boolean)
}

test('a renamed, reordered and reparented recruit keeps its earned slot and expedition access', () => {
  const movedSlot = 77
  const entries = unitCatalogs.humans.order.toReversed().map(spec => spec.slot === unit.infantryVeteran
    ? { ...spec, slot: movedSlot, name: 'Shield Warden', unlockRank: 10.5, requires: unit.medic }
    : spec.requires === unit.infantryVeteran ? { ...spec, requires: movedSlot } : spec)
  const catalogs = withHumanCatalog(entries, [])
  const codec = createCampaignCodec(catalogs, new Map(), catalogVersion, factionHasUpgrade)
  const plan = createArmyPlan(catalogs.humans)
  const raw = { ...midgame, version: 2, race: 'humans', rewards: [recruit(0), recruit(1), recruit(3)] }
  const { campaign, canonical } = reopen(normalizeLegacyCampaign(raw), codec)
  assert.deepEqual(canonical.rewards, [10863, 15602, 25633])
  assert.deepEqual(campaign.rewards, [recruit(unit.infantry), recruit(unit.archer), recruit(movedSlot)])
  assert.equal(catalogs.humans.bySlot.get(movedSlot).name, 'Shield Warden')
  const army = armyFor(plan, campaign.rewards)
  assert.deepEqual(army.roster, [unit.worker, unit.infantry, unit.archer, movedSlot])
  assert.ok(openingRecruited(plan, army.roster))
  const tree = upgradeTree(plan, campaign.rewards, campaign.points)
  assert.equal(treeNode(tree, movedSlot).rank, 1)
  assert.equal(treeNode(tree, movedSlot).available, false)
  assert.equal(treeNode(tree, unit.medic).rank, 0)
  assert.deepEqual(prepareArmy(plan, campaign.rewards.slice(0, 2), 3, [recruit(movedSlot)]).selected, [])
  assert.deepEqual(prepareArmy(plan, campaign.rewards, 3, [recruit(unit.infantryElite)]).selected, [recruit(unit.infantryElite)])
})

test('grandfathered spells and training work while further purchases require today’s prerequisites', () => {
  const { campaign } = reopen({ ...midgame, rewards: [10863, 15602, 52603, 13289] }, campaignCodec)
  const { rewards, points } = campaign
  const army = armyFor(plans.humans, rewards)
  assert.equal(army.upgrades.swords, 1)
  assert.deepEqual(army.spells, new Set(['aegis']))
  assert.deepEqual(prepareArmy(plans.humans, rewards, points, [train('swords'), spell('aegis')]).selected, [])
  const choices = [learn('shieldWall'), train('swords')]
  const { draft, selected } = prepareArmy(plans.humans, rewards, points, choices)
  assert.deepEqual(selected, choices)
  assert.equal(armyFor(plans.humans, draft).upgrades.swords, 2)
})

test('a retired opening recruit maps to its replacement while an unrelated retired recruit refunds once', () => {
  const replacement = 75627
  const entries = unitCatalogs.humans.order.filter(spec => spec.slot !== unit.flier)
    .map(spec => spec.slot === unit.archer ? { ...spec, contentId: replacement } : spec)
  const catalogs = withHumanCatalog(entries, [15602, 63995])
  const retirements = new Map([
    [15602, { race: 'humans', limit: 1, replacement, refund: 1 }],
    [63995, { race: 'humans', limit: 1, replacement: null, refund: 1 }],
  ])
  const codec = createCampaignCodec(catalogs, retirements, catalogVersion, factionHasUpgrade)
  const raw = { ...midgame, version: 2, race: 'humans', rewards: [recruit(0), recruit(1), recruit(10), spell('haste')] }
  const normalized = normalizeLegacyCampaign(raw)
  assert.equal(codec.decode(normalized).rewrite, true)
  const { campaign, canonical } = reopen(normalized, codec)
  assert.deepEqual(canonical, { ...midgame, points: 8, rewards: [10863, 39246, replacement] })
  const plan = createArmyPlan(catalogs.humans)
  assert.ok(openingRecruited(plan, armyFor(plan, campaign.rewards).roster))
})

test('retirement reserves owned replacements first and refunds excess unit and training purchases', () => {
  const retiredTraining = 82047
  const entries = unitCatalogs.humans.order.filter(spec => spec.slot !== unit.fast)
  const catalogs = withHumanCatalog(entries, [27681])
  const retirements = new Map([
    [27681, { race: 'humans', limit: 1, replacement: 12834, refund: 1 }],
    [retiredTraining, { race: null, limit: 5, replacement: 52603, refund: 1 }],
  ])
  const codec = createCampaignCodec(catalogs, retirements, catalogVersion, factionHasUpgrade)
  const active = [10863, 15602, 12834, 25986, 39246, ...Array(4).fill(52603)]
  const retired = [27681, retiredTraining, retiredTraining]
  for (const rewards of [[...retired, ...active], [...active, ...retired]]) {
    const { campaign, canonical } = reopen({ ...midgame, rewards }, codec)
    assert.equal(campaign.points, 9)
    assert.deepEqual(canonical.rewards, [...active, 52603])
  }
  assert.throws(() => codec.decode({ ...midgame, rewards: [27681, 27681] }), /retired purchase limit/)
  assert.throws(() => codec.decode({ ...midgame, race: 14373, rewards: [27681] }), /unknown purchase ID/)
  assert.throws(() => codec.decode({ ...midgame, points: Number.MAX_SAFE_INTEGER, rewards: [27681, 12834] }), RangeError)
  assert.throws(() => createCampaignCodec(catalogs, new Map(), catalogVersion, factionHasUpgrade), /Missing purchase retirement policy/)
})

test('the current codec keeps only numeric identity and rejects malformed or over-limit purchases', () => {
  assert.deepEqual(reopen(midgame, campaignCodec).canonical, midgame)
  for (const rewards of [
    [1], ['10863'], [null], [2 ** 53], [1.5], [Infinity], Array(1),
    [2172], [44593], [10863, 10863], [25986, 25986], [39246, 39246], Array(6).fill(52603),
  ]) {
    assert.throws(() => campaignCodec.decode({ ...midgame, rewards }), InvalidCampaignSave)
  }
  for (const patch of [
    { points: -1 }, { revision: 2 ** 53 }, { seed: 2 ** 32 }, { race: 'humans' }, { race: 0 }, { race: null },
    { catalogVersion: undefined }, { openingMilestone: 3 }, { openingMilestone: openingMilestones.factionChoice },
    { owned: [capital, capital] }, { lastVictory: nextSite }, { battle: { col: 2 ** 24, row: 0 } },
  ]) {
    assert.throws(() => campaignCodec.decode({ ...midgame, ...patch }), InvalidCampaignSave)
  }
  assert.throws(() => campaignCodec.decode({ ...midgame, version: 5 }), UnsupportedCampaignSave)
  assert.throws(() => campaignCodec.decode({ ...midgame, version: '4' }), /invalid version fields/)
  const { campaign } = campaignCodec.decode(midgame)
  assert.throws(() => campaignCodec.encode({ ...campaign, points: 2 ** 53 }), InvalidCampaignSave)
})

test('unknown legacy keys, impossible v1 recruits and invalid legacy numbers stay invalid', () => {
  for (const rewards of [[recruit(2)], [recruit(15)], [learn('__proto__')], [spell('fury')], [train('haste')]]) {
    assert.throws(() => normalizeLegacyCampaign({ ...midgame, version: 2, race: 'humans', rewards }), InvalidCampaignSave)
  }
  for (const rewards of [[recruit(0)], [learn('shieldWall')], [recruit(1), recruit(1)]]) {
    assert.throws(() => normalizeLegacyCampaign({ ...midgame, version: 1, race: 'humans', rewards }), InvalidCampaignSave)
  }
  const negative = normalizeLegacyCampaign({ ...midgame, version: 1, race: 'humans', points: -1, rewards: [] })
  assert.throws(() => campaignCodec.decode(negative), InvalidCampaignSave)
})


test('new catalog records reject older clients even when a refund leaves only known purchase IDs', () => {
  const catalogs = withHumanCatalog(unitCatalogs.humans.order.filter(spec => spec.slot !== unit.flier), [63995])
  const retirements = new Map([[63995, { race: 'humans', limit: 1, replacement: null, refund: 1 }]])
  const newer = createCampaignCodec(catalogs, retirements, catalogVersion + 1, factionHasUpgrade)
  const { campaign, canonical } = reopen({ ...midgame, rewards: [...midgame.rewards, 63995] }, newer)
  assert.equal(campaign.points, midgame.points + 1)
  assert.deepEqual(canonical.rewards, midgame.rewards)
  assert.equal(canonical.catalogVersion, catalogVersion + 1)
  assert.doesNotThrow(() => campaignCodec.decode({ ...canonical, catalogVersion }))
  assert.throws(() => campaignCodec.decode(canonical), UnsupportedCampaignSave)
  assert.throws(() => campaignCodec.decode({ ...canonical, rewards: [75627] }), UnsupportedCampaignSave)
  assert.equal(newer.decode(midgame).rewrite, true)
  assert.equal(newer.decode(canonical).rewrite, false)
})

test('reset confirmation is valid only for the same malformed record and a supported catalog', () => {
  const malformed = { ...midgame, rewards: [NaN, , undefined] }
  assert.throws(() => campaignCodec.decode(malformed), InvalidCampaignSave)
  assert.doesNotThrow(() => assertCampaignReset(malformed, structuredClone(malformed)))
  for (const changed of [
    { ...malformed, rewards: [NaN, undefined, undefined] },
    { ...malformed, rewards: [null, , undefined] },
    { ...malformed, revision: malformed.revision + 1 },
    midgame,
  ]) {
    assert.throws(() => assertCampaignReset(malformed, changed), CampaignConflict)
  }
  const missingIdentity = { version: 4, catalogVersion }
  assert.doesNotThrow(() => assertCampaignReset(missingIdentity, structuredClone(missingIdentity)))
  assert.throws(() => assertCampaignReset(malformed, { ...malformed, catalogVersion: catalogVersion + 1 }), UnsupportedCampaignSave)
  assert.throws(() => assertCampaignReset(malformed, { ...malformed, version: 5 }), UnsupportedCampaignSave)
})

test('an earned expedition stays open when the original bow is replaced outside the opening pair', () => {
  const entries = unitCatalogs.humans.order.map(spec => spec.slot === unit.archer ? { ...spec, contentId: 75627 }
    : spec.slot === unit.infantryVeteran ? { ...spec, requires: unit.medic } : spec)
  const catalogs = withHumanCatalog(entries, [15602])
  const codec = createCampaignCodec(catalogs, new Map([
    [15602, { race: 'humans', limit: 1, replacement: 61883, refund: 1 }],
  ]), catalogVersion + 1, factionHasUpgrade)
  const plan = createArmyPlan(catalogs.humans)
  const current = { ...midgame, points: 0, owned: [capital], lastVictory: capital, battle: null, rewards: [10863, 15602] }
  const v1 = { ...current, version: 1, race: 'humans', rewards: [recruit(1)] }
  for (const wire of [normalizeLegacyCampaign(v1), current]) {
    const { campaign } = reopen(wire, codec)
    assert.equal(campaign.points, 0)
    assert.deepEqual(campaign.rewards, [recruit(unit.infantry), recruit(unit.medic)])
    assert.equal(openingRecruited(plan, armyFor(plan, campaign.rewards).roster), false)
    const { rewards, points, openingMilestone } = campaign
    assert.equal(openingMilestone, openingMilestones.expeditionAvailable)
    assert.equal(prepareArmy(plan, rewards, points, [], openingMilestone).openingMilestone, openingMilestones.expeditionAvailable)
    assert.deepEqual(prepareArmy(plan, rewards, 1, [recruit(unit.infantryVeteran)], openingMilestone).selected,
      [recruit(unit.infantryVeteran)])
  }
})

test('a replaced first recruit outside the opening pair leaves enough points to start an expedition', () => {
  const entries = unitCatalogs.humans.order.map(spec => spec.slot === unit.infantry ? { ...spec, contentId: 75627 } : spec)
  const catalogs = withHumanCatalog(entries, [10863])
  const codec = createCampaignCodec(catalogs, new Map([
    [10863, { race: 'humans', limit: 1, replacement: 61883, refund: 1 }],
  ]), catalogVersion + 1, factionHasUpgrade)
  const plan = createArmyPlan(catalogs.humans)
  const legacy = normalizeLegacyCampaign({ ...firstPurchase, version: 2, race: 'humans', rewards: [recruit(unit.infantry)] })
  for (const raw of [legacy, firstPurchase]) {
    assert.equal(codec.decode(raw).rewrite, true)
    const { campaign, canonical } = reopen(raw, codec)
    assert.equal(campaign.points, 2)
    assert.equal(campaign.race, 'humans')
    assert.equal(campaign.openingMilestone, openingMilestones.factionLocked)
    assert.deepEqual(canonical.rewards, [61883])

    const first = prepareArmy(plan, campaign.rewards, campaign.points, [recruit(unit.infantry)], campaign.openingMilestone)
    assert.equal(first.openingMilestone, openingMilestones.factionLocked)
    const { campaign: resumed } = reopen(codec.encode({ ...campaign, rewards: first.draft, points: first.remaining }), codec)
    assert.equal(resumed.points, 1)
    const bow = recruit(unit.archer)
    const second = prepareArmy(plan, resumed.rewards, resumed.points, [bow], resumed.openingMilestone)
    assert.deepEqual(second.selected, [bow])
    assert.equal(second.openingMilestone, openingMilestones.expeditionAvailable)
    assert.equal(second.remaining, 0)
    assert.deepEqual(second.draft, [recruit(unit.medic), recruit(unit.infantry), bow])
  }
  const { campaign } = reopen({ ...firstPurchase, points: 3 }, codec)
  assert.equal(campaign.points, 3)
})

test('a changed opening path grants only the credit missing from an older active first recruit', () => {
  const { humans, demons } = unitCatalogs
  const frontline = unit.infantryVeteran
  const entries = humans.order.map(spec => spec.slot === frontline ? { ...spec, requires: unit.worker }
    : spec.slot === unit.archer ? { ...spec, requires: frontline } : spec)
  const catalogs = defineUnitCatalogs({
    humans: { ...humans, entries, retired: [], opening: { ...humans.opening, frontline } },
    demons: { ...demons, entries: demons.order, retired: [] },
  })
  const newer = createCampaignCodec(catalogs, new Map(), catalogVersion + 1, factionHasUpgrade)
  const { campaign, canonical } = reopen(firstPurchase, newer)
  assert.equal(campaign.points, 2)
  assert.deepEqual(canonical.rewards, firstPurchase.rewards)
  const choices = [recruit(frontline), recruit(unit.archer)]
  const final = prepareArmy(createArmyPlan(catalogs.humans), campaign.rewards, campaign.points, choices, campaign.openingMilestone)
  assert.deepEqual(final.selected, choices)
  assert.equal(final.remaining, 0)
  assert.equal(final.openingMilestone, openingMilestones.expeditionAvailable)

  const unchanged = createCampaignCodec(unitCatalogs, new Map(), catalogVersion + 1, factionHasUpgrade)
  assert.equal(reopen(firstPurchase, unchanged).campaign.points, 1)
  const unpurchased = { ...firstPurchase, points: 2, rewards: [], openingMilestone: openingMilestones.factionChoice }
  assert.equal(reopen(unpurchased, newer).campaign.openingMilestone, openingMilestones.factionChoice)
})

test('refunding every opening purchase keeps both earned milestones and leaves new campaigns gated', () => {
  const entries = unitCatalogs.humans.order.map(spec => spec.slot === unit.infantry ? { ...spec, contentId: 75627 }
    : spec.slot === unit.archer ? { ...spec, contentId: 75628 } : spec)
  const catalogs = withHumanCatalog(entries, [10863, 15602])
  const codec = createCampaignCodec(catalogs, new Map([
    [10863, { race: 'humans', limit: 1, replacement: null, refund: 1 }],
    [15602, { race: 'humans', limit: 1, replacement: null, refund: 1 }],
  ]), catalogVersion + 1, factionHasUpgrade)
  const purchases = [recruit(unit.infantry), recruit(unit.archer)]
  const raw = { ...midgame, version: 2, race: 'humans', owned: [capital], lastVictory: capital, battle: null }
  for (const [bought, milestone] of [[1, openingMilestones.factionLocked], [2, openingMilestones.expeditionAvailable]]) {
    const { campaign } = reopen(normalizeLegacyCampaign({ ...raw, points: 2 - bought, rewards: purchases.slice(0, bought) }), codec)
    assert.equal(campaign.openingMilestone, milestone)
    assert.deepEqual(campaign.rewards, [])
    assert.equal(campaign.points, 2)
    assert.equal(campaign.race, 'humans')
    assert.equal(prepareArmy(createArmyPlan(catalogs.humans), campaign.rewards, campaign.points, [], milestone).openingMilestone, milestone)
  }
  for (const plan of Object.values(plans)) {
    const { rewards, openingMilestone } = freshCampaign(midgame.seed, false)
    const blocked = prepareArmy(plan, rewards, 2, [purchases[1]], openingMilestone)
    assert.deepEqual(blocked.selected, [])
    assert.equal(blocked.openingMilestone, openingMilestones.factionChoice)
    const first = prepareArmy(plan, rewards, 2, [purchases[0]], openingMilestone)
    assert.equal(first.openingMilestone, openingMilestones.factionLocked)
    const second = prepareArmy(plan, first.draft, first.remaining, [purchases[1]], first.openingMilestone)
    assert.equal(second.openingMilestone, openingMilestones.expeditionAvailable)
    assert.equal(second.remaining, 0)
  }
})

test('exclusive spells and retirement replacements are checked for each eligible faction', () => {
  for (const [race, savedSpell, foreignSpell] of [[52749, 13289, 31964], [14373, 31964, 13289]]) {
    assert.throws(() => campaignCodec.decode({ ...midgame, race, rewards: [foreignSpell] }), /unknown purchase ID/)
    assert.deepEqual(reopen({ ...midgame, race, rewards: [savedSpell] }, campaignCodec).canonical.rewards, [savedSpell])
  }

  const retiredSpell = 82047
  for (const race of ['humans', null]) {
    assert.throws(() => createCampaignCodec(unitCatalogs, new Map([
      [retiredSpell, { race, limit: 1, replacement: 31964, refund: 1 }],
    ]), catalogVersion, factionHasUpgrade), /Invalid purchase retirement policy/)
  }
  const codec = createCampaignCodec(unitCatalogs, new Map([
    [retiredSpell, { race: 'humans', limit: 1, replacement: 13289, refund: 1 }],
  ]), catalogVersion + 1, factionHasUpgrade)
  assert.throws(() => codec.decode({ ...midgame, race: 14373, rewards: [retiredSpell] }), /unknown purchase ID/)
  assert.deepEqual(reopen({ ...midgame, rewards: [retiredSpell] }, codec).canonical.rewards, [13289])
})

test('a Demon Haste retirement preserves Human Haste and migrates Demon purchases within their faction', () => {
  const haste = 39246
  const fury = 31964
  const hasteSpell = spell('haste')
  const isHaste = reward => reward.kind === hasteSpell.kind && reward.id === hasteSpell.id
  const hasUpgrade = (race, reward) => factionHasUpgrade(race, reward) && !(race === 'demons' && isHaste(reward))
  const policy = { race: 'demons', limit: 1, replacement: fury, refund: 1 }
  const newer = rules => createCampaignCodec(unitCatalogs, new Map(rules), catalogVersion + 1, hasUpgrade)
  const codec = newer([[haste, policy]])
  const human = { ...midgame, rewards: [10863, 15602, haste] }
  const demon = { ...midgame, race: 14373, rewards: [2172, 9467, haste] }
  const migratedHuman = reopen(human, codec)
  assert.deepEqual(migratedHuman.canonical.rewards, human.rewards)
  assert.deepEqual(armyFor(plans.humans, migratedHuman.campaign.rewards).spells, new Set(['haste']))
  const migratedDemon = reopen(demon, codec)
  assert.deepEqual(migratedDemon.canonical.rewards, [2172, 9467, fury])
  assert.deepEqual(armyFor(plans.demons, migratedDemon.campaign.rewards).spells, new Set(['fury']))
  assert.equal(migratedDemon.campaign.points, demon.points)
  assert.equal(reopen({ ...demon, rewards: [...demon.rewards, fury] }, codec).campaign.points, demon.points + 1)
  assert.throws(() => codec.decode({ ...demon, rewards: [haste, haste] }), /retired purchase limit/)
  assert.throws(() => codec.decode({ ...human, rewards: [haste, haste] }), /exceeds a purchase limit/)
  assert.throws(() => codec.encode({ ...migratedDemon.campaign, rewards: [hasteSpell] }), /retired purchase/)
  assert.throws(() => newer([]).decode(demon), /unknown purchase ID/)
  for (const conflicting of [
    { ...policy, race: 'humans', replacement: null }, { ...policy, race: null, replacement: null }, { ...policy, replacement: 13289 },
  ]) {
    assert.throws(() => newer([[haste, conflicting]]), /Invalid purchase retirement policy/)
  }

  const global = createCampaignCodec(unitCatalogs, new Map([[haste, { ...policy, race: null, replacement: null }]]),
    catalogVersion + 1, (race, reward) => factionHasUpgrade(race, reward) && !isHaste(reward))
  for (const saved of [human, demon]) {
    const { canonical } = reopen(saved, global)
    assert.deepEqual(canonical.rewards, saved.rewards.slice(0, -1))
    assert.equal(canonical.points, saved.points + 1)
  }
})

test('player colors survive all versions, with missing or undefined legacy colors using the default', () => {
  const { playerColor, ...withoutColor } = opening
  const colors = ['#9a2cFE', '#000000', '#FFFFFF']
  for (const version of [1, 2, 3, 4]) {
    const fixture = { ...withoutColor, version, race: version === 1 ? 'humans' : null }
    const wire = value => version === 4 ? value : normalizeLegacyCampaign(value)
    for (const playerColor of colors) {
      assert.equal(reopen(wire({ ...fixture, playerColor }), campaignCodec).campaign.playerColor, playerColor)
    }
    for (const playerColor of ['#fff', '#zzzzzz', '#123456\n', '', 13, null]) {
      assert.throws(() => campaignCodec.decode(wire({ ...fixture, playerColor })), /invalid player color/)
    }
    for (const missing of [fixture, { ...fixture, playerColor: undefined }]) {
      if (version === 4) assert.throws(() => campaignCodec.decode(missing), /invalid player color/)
      else assert.equal(reopen(wire(missing), campaignCodec).canonical.playerColor, defaultPlayerColor)
    }
  }
})
