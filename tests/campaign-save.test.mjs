import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec, catalogVersion, createCampaignCodec, InvalidCampaignSave, UnsupportedCampaignSave } from '../src/campaign-codec.ts'
import { assign, restoreSlots, saveBindings, shortcutForCode, shortcuts } from '../src/input/hotbar-layout.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { nearEnemy, onboardingControls, restoreOnboardings, saveOnboardings, skippedOnboardings } from '../src/onboarding.ts'
import { defaultPlayerColor } from '../src/content/player-color.ts'
import { armySlot, defineUnitCatalogs, unit, unitCatalogs } from '../src/content/units.ts'
import { campaignPlans, prepareUpgrades } from '../src/upgrade-draft.ts'
import { campaignSites } from '../src/generation/campaign.ts'
import { worldLayout } from '../src/generation/campaign-base.ts'
import { planWorld } from '../src/generation/world-network.ts'
import { normalizeLegacyCampaign } from '../src/legacy-campaign-save.ts'
import {
  armyFor, createArmyPlan, openingMilestones, openingRecruited, plans, prepareArmy,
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

test('opening a single-faction save preserves points and can add the other army and all spells', () => {
  for (const [race, primary, other, archer, secondArcher] of [
    [52749, 'humans', 'demons', 15602, 9467],
    [14373, 'demons', 'humans', 9467, 15602],
  ]) {
    const saved = { ...midgame, race, points: 0, rewards: [archer], catalogVersion: 1, openingMilestone: openingMilestones.factionLocked }
    const { campaign } = reopen(saved, campaignCodec)
    assert.equal(campaign.points, 0)
    const otherWorker = armySlot(primary, other, unit.worker)
    const workerId = unitCatalogs[other].bySlot.get(unit.worker).contentId
    const otherArcher = armySlot(primary, other, unit.archer)
    const rewards = [...campaign.rewards, recruit(otherWorker), recruit(otherArcher), spell('aegis'), spell('fury'), spell('haste')]
    const army = armyFor(plans[primary], rewards)
    const slots = assign(restoreSlots(army, undefined), otherArcher, 0)
    const encoded = campaignCodec.encode({ ...campaign, rewards, hotbar: saveBindings(army, slots) })
    assert.deepEqual(encoded.rewards, [archer, workerId, secondArcher, 13289, 31964, 39246])
    const { campaign: loaded } = reopen(encoded, campaignCodec)
    assert.deepEqual(loaded.rewards, rewards)
    assert.deepEqual(restoreSlots(armyFor(plans[primary], loaded.rewards), loaded.hotbar), slots)
    const duplicate = [...encoded.rewards, secondArcher]
    assert.throws(() => campaignCodec.decode({ ...encoded, catalogVersion: 3, rewards: duplicate }), InvalidCampaignSave)
    const upgrade = prepareUpgrades(campaignPlans[primary], rewards, 1, [recruit(otherArcher)], campaign.openingMilestone)
    assert.equal(upgrade.remaining, 0)
    const ranked = campaignCodec.encode({ ...loaded, rewards: upgrade.draft })
    assert.deepEqual(ranked.rewards, duplicate)
    const trained = armyFor(plans[primary], campaignCodec.decode(ranked).campaign.rewards)
    assert.deepEqual(trained.roster, army.roster)
    assert.equal(trained.unitRanks[otherArcher], 2)
    assert.equal(trained.unitRanks[unit.archer], 1)
    const levels = unitCatalogs[other].bySlot.get(unit.archer).summonLimits.length
    const excess = [...encoded.rewards, ...Array(levels).fill(secondArcher)]
    assert.throws(() => campaignCodec.decode({ ...encoded, rewards: excess }), InvalidCampaignSave)
    for (const invalid of [13289, workerId, unitCatalogs[primary].bySlot.get(unit.worker).contentId]) {
      assert.throws(() => campaignCodec.decode({ ...encoded, rewards: [...encoded.rewards, invalid] }), InvalidCampaignSave)
    }
  }
})

test('catalog 2 campaigns keep their second worker without spending points or skipping the first purchase', () => {
  for (const [race, worker] of [[14373, 44593], [52749, 18792]]) {
    const saved = { ...opening, catalogVersion: 2, race, hotbar: { [worker]: 2 } }
    const { campaign, canonical } = reopen(saved, campaignCodec)
    assert.deepEqual(canonical, { ...saved, catalogVersion, rewards: [worker] })
    const army = armyFor(plans[campaign.race], campaign.rewards)
    assert.equal(restoreSlots(army, campaign.hotbar)[2], campaign.rewards[0].troop)
    assert.equal(restoreOnboardings(campaign).upgrade, true)
  }
})

test('wizard location, damage and defeat survive reloads without changing old checkpoints', () => {
  const wizard = { x: -405.5, y: 617 }
  assert.deepEqual(reopen(opening, campaignCodec).canonical, opening)
  const wounded = { ...opening, wizard, wizardHp: 1 }
  assert.deepEqual(reopen(wounded, campaignCodec).canonical, wounded)
  const lost = { ...wounded, wizardHp: 0, battle: null }
  assert.deepEqual(reopen(lost, campaignCodec).canonical, lost)
  assert.throws(() => campaignCodec.decode({ ...lost, wizardHp: -1 }), InvalidCampaignSave)
})

test('published v1 Human and Demon purchases keep their points and gain the purchased bow’s frontline across reopen', () => {
  const { playerColor, ...legacy } = midgame
  const oldCampaigns = [
    { race: 'humans', purchases: midgame.rewards,
      rewards: [recruit(1), learn('shieldWall'), train('swords'), train('swords'), learn('sappers'), spell('haste'), spell('aegis')] },
    { race: 'demons', purchases: [2172, 9467, 32671, 6360, 52603, 31964, 39246],
      rewards: [recruit(1), learn('lastBlast'), learn('sappers'), train('swords'), spell('fury'), spell('haste')] },
  ]
  for (const { race, rewards, purchases } of oldCampaigns) {
    const raw = { ...legacy, version: 1, race, rewards }
    const { campaign, canonical } = reopen(normalizeLegacyCampaign(raw), campaignCodec)
    assert.deepEqual(canonical, { ...legacy, playerColor, race: race === 'humans' ? 52749 : 14373, rewards: purchases })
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
  const { campaign } = reopen(normalizeLegacyCampaign({ ...untouched, lineDrawn: true }), campaignCodec)
  assert.equal(campaign.race, 'humans')
  assert.equal(campaign.lineDrawn, true)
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

test('published v3 grids and regions keep their captures and checkpoint on the connected world', () => {
  const world = planWorld(publishedV3.seed, worldLayout(1))
  for (const [layout, village, town] of [
    [1, { col: -1, row: 0 }, { col: -1, row: 1 }],
    [2, { col: 1, row: 0 }, { col: 2, row: 0 }],
  ]) {
    const raw = { ...publishedV3, layout, owned: [capital, village], lastVictory: village, battle: town }
    const { campaign, canonical } = reopen(normalizeLegacyCampaign(raw), campaignCodec)
    assert.equal(worldLayout(campaign.layout), 3)
    assert.deepEqual(canonical, {
      ...midgame, layout, owned: raw.owned, lastVictory: village, battle: town,
      playerColor: raw.playerColor, rewards: [10863, 15602, 25633],
    })
    const { at, frontier } = campaignSites(world, campaign)
    const owned = new Map()
    for (const { col, row } of campaign.owned) {
      const site = at(col, row)
      assert.ok(frontier(owned).has(site))
      owned.set(site.id, site)
    }
    assert.ok(frontier(owned).has(at(campaign.battle.col, campaign.battle.row)))
    const replay = campaignSites(world, { ...campaign, battle: campaign.lastVictory })
    assert.equal(replay.at(village.col, village.row), at(village.col, village.row))
  }

  const lastVictory = { col: 190, row: 114 }
  const battle = { col: 258, row: 98 }
  const { campaign } = reopen({ ...midgame, layout: 3, owned: [capital, lastVictory], lastVictory, battle }, campaignCodec)
  const { at } = campaignSites(world, campaign)
  assert.equal(worldLayout(campaign.layout), 3)
  assert.equal(at(lastVictory.col, lastVictory.row).seed, 62963757)
  assert.equal(at(battle.col, battle.row).seed, 4032905128)
})

test('layout 4 captures and checkpoints stay on their original map when new campaigns use layout 5', () => {
  const lastVictory = { col: 194, row: 210 }
  const battle = { col: 190, row: 206 }
  const { campaign } = reopen({ ...midgame, layout: 4, owned: [capital, lastVictory], lastVictory, battle }, campaignCodec)
  const world = planWorld(campaign.seed, worldLayout(campaign.layout))
  const { at } = campaignSites(world, campaign)
  assert.equal(world.drainage.layout, 4)
  const position = ({ x, y }) => [x, y]
  assert.deepEqual(position(at(campaign.lastVictory.col, campaign.lastVictory.row)), [-5952, -5184])
  assert.deepEqual(position(at(campaign.battle.col, campaign.battle.row)), [-7488, -5184])
  const fresh = { ...freshCampaign(campaign.seed, false), runId: 'new-world', revision: 0 }
  assert.equal(reopen(campaignCodec.encode(fresh), campaignCodec).campaign.layout, 5)
})

test('retiring a first recruit preserves the expedition path and never pays twice', () => {
  const { humans, demons } = unitCatalogs
  const retiredFrontline = 10863
  const medic = 61883
  const entries = humans.order.map(spec => spec.slot === unit.infantry ? { ...spec, contentId: 75627 } : spec)
  const catalogs = defineUnitCatalogs({
    humans: { ...humans, entries, retired: [retiredFrontline] },
    demons: { ...demons, entries: demons.order, retired: [] },
  })
  const codec = createCampaignCodec(catalogs, new Map([
    [retiredFrontline, { race: 'humans', limit: 1, replacement: medic, refund: 1 }],
  ]), catalogVersion + 1)
  const plan = createArmyPlan(catalogs.humans)
  const locked = {
    ...midgame, points: 1, owned: [capital], lastVictory: capital, battle: null,
    openingMilestone: openingMilestones.factionLocked, rewards: [retiredFrontline],
  }
  assert.ok(codec.decode(locked).rewrite)
  const { campaign } = reopen(locked, codec)
  assert.deepEqual(campaign.rewards, [recruit(unit.medic)])
  assert.equal(campaign.points, 2)
  assert.equal(campaign.openingMilestone, openingMilestones.factionLocked)
  const openingPair = [recruit(unit.infantry), recruit(unit.archer)]
  const next = prepareArmy(plan, campaign.rewards, campaign.points, openingPair, campaign.openingMilestone)
  assert.deepEqual(next.selected, openingPair)
  assert.equal(next.remaining, 0)
  assert.equal(next.openingMilestone, openingMilestones.expeditionAvailable)

  const earned = { ...midgame, points: 0, rewards: [retiredFrontline, 15602, medic] }
  const { campaign: refunded, canonical } = reopen(earned, codec)
  assert.deepEqual(refunded.rewards, [recruit(unit.archer), recruit(unit.medic)])
  assert.equal(refunded.points, 1)
  assert.equal(refunded.openingMilestone, openingMilestones.expeditionAvailable)
  assert.throws(() => campaignCodec.decode(canonical), UnsupportedCampaignSave)
})

test('onboarding unlocks controls in order and capture limits attacks until the first purchase', () => {
  const start = restoreOnboardings(freshCampaign(42, false))
  const locked = { moveWizard: false, confined: false, zoomLimited: false, zoom: false, pan: false, upgrade: false, switch: false }
  const openingCamera = { ...locked, confined: true, zoomLimited: true, zoom: true, pan: true }
  assert.deepEqual(onboardingControls(start, 0, 0, [], true), { step: 'draw', ...openingCamera, attack: true })
  assert.deepEqual(onboardingControls({ ...start, draw: false }, 0, 0, [], false), { step: 'capture', ...openingCamera, attack: true })
  assert.deepEqual(onboardingControls({ ...start, draw: false }, 0, 0, [], true), { step: 'erase', ...openingCamera, attack: true })
  const held = { ...opening, owned: [capital], lastVictory: capital, battle: null, points: 2,
    ...saveOnboardings({ ...start, capture: false }) }
  const afterHold = restoreOnboardings(reopen(held, campaignCodec).campaign)
  assert.deepEqual(onboardingControls(afterHold, 1, 2, [], false), { step: 'draw', ...locked, attack: false })
  const upgrade = { ...afterHold, draw: false, erase: false }
  assert.deepEqual(onboardingControls(upgrade, 1, 2, [], false),
    { step: 'upgrade', ...openingCamera, upgrade: true, attack: false })
  const replay = onboardingControls({ ...upgrade, capture: true }, 1, 2, [], false)
  assert.equal(replay.step, 'upgrade')
  assert.equal(replay.attack, false)
  const change = { ...upgrade, upgrade: false }
  const skills = [train('march'), spell('haste')]
  assert.equal(onboardingControls(change, 1, 0, skills, false).step, 'pan')
  assert.equal(onboardingControls({ ...change, pan: false, zoom: false, home: false }, 1, 0, skills, false).moveWizard, true)
  assert.equal(onboardingControls(change, 2, 1, skills, false).step, 'switch')
  const recruits = [recruit(unit.infantry), recruit(unit.archer)]
  assert.deepEqual(onboardingControls(change, 1, 0, recruits, false),
    { step: 'switch', ...openingCamera, upgrade: true, switch: true, attack: true })
  const pan = { ...change, switch: false }
  const unlocked = { moveWizard: true, confined: false, zoomLimited: false, zoom: true, pan: true, upgrade: true, switch: true, attack: true }
  const skipped = reopen({ ...opening, ...saveOnboardings(skippedOnboardings) }, campaignCodec).campaign
  assert.deepEqual(onboardingControls(restoreOnboardings(skipped), 0, 0, [], true), { step: undefined, ...unlocked })
  assert.deepEqual(onboardingControls(pan, 1, 0, recruits, false), { step: 'pan', ...unlocked, zoomLimited: true, moveWizard: false })
  const zoom = { ...pan, pan: false }
  assert.deepEqual(onboardingControls(zoom, 1, 0, recruits, false), { step: 'zoom', ...unlocked, moveWizard: false })
  const overview = { ...held, ...saveOnboardings({ ...zoom, zoom: false }) }
  const home = restoreOnboardings(reopen(overview, campaignCodec).campaign)
  assert.deepEqual(onboardingControls(home, 1, 0, recruits, false), { step: 'home', ...unlocked, moveWizard: false })
  assert.deepEqual(onboardingControls({ ...pan, zoom: false }, 1, 0, recruits, false), { step: 'pan', ...unlocked, moveWizard: false })
  const wizard = restoreOnboardings(reopen({ ...held, ...saveOnboardings({ ...home, home: false }) }, campaignCodec).campaign)
  assert.deepEqual(onboardingControls(wizard, 1, 0, recruits, false), { step: 'wizard', ...unlocked })
  const final = { ...midgame, layout: 5, ...saveOnboardings({ ...wizard, wizard: false }) }
  const pending = restoreOnboardings(reopen(final, campaignCodec).campaign)
  assert.deepEqual(onboardingControls(pending, 2, 0, recruits, false), { step: 'village', ...unlocked })
  const captured = { ...final, owned: [capital, { col: -1, row: 0 }, village] }
  const done = restoreOnboardings(reopen(captured, campaignCodec).campaign)
  assert.deepEqual(onboardingControls(done, 3, 0, recruits, false), { step: undefined, ...unlocked })
  assert.deepEqual(onboardingControls(upgrade, 0, 0, [], false),
    { step: 'upgrade', ...unlocked, switch: false, moveWizard: false })
  assert.equal(onboardingControls(upgrade, 1, 0, [], false).confined, false)
})

test('the upgrade restriction applies only near enemy settlements', () => {
  const home = { id: 0, x: 0, y: 0 }
  const neighbor = { id: 1, x: -1152, y: 48 }
  const owned = new Map([[home.id, home]])
  const sites = [home, neighbor]
  assert.equal(nearEnemy({ x: -150, y: 90 }, sites, owned), false)
  assert.equal(nearEnemy({ x: 1600, y: 800 }, sites, owned), false)
  assert.equal(nearEnemy({ x: -1050, y: 160 }, sites, owned), true)
})

test('old campaigns skip only recorded lessons and manual choices survive reopening', () => {
  const prior = restoreOnboardings(reopen(midgame, campaignCodec).campaign)
  assert.deepEqual(prior, { draw: false, erase: true, capture: false, zoom: true, pan: true, upgrade: false, switch: true, home: true, wizard: true, village: true })
  const finishedZoom = reopen({ ...midgame, onboardings: { zoom: false } }, campaignCodec).campaign
  assert.equal(restoreOnboardings(finishedZoom).home, false)
  assert.equal(restoreOnboardings(finishedZoom).wizard, false)
  const finishedHome = reopen({ ...midgame, onboardings: { zoom: false, home: false } }, campaignCodec).campaign
  assert.equal(restoreOnboardings(finishedHome).wizard, false)
  const finishedWizard = reopen({ ...midgame, onboardings: { wizard: false } }, campaignCodec).campaign
  assert.equal(restoreOnboardings(finishedWizard).village, false)
  const manual = { ...prior, erase: false, pan: false, draw: true, upgrade: true, home: false, village: false }
  const saved = { ...midgame, ...saveOnboardings(manual) }
  assert.deepEqual(restoreOnboardings(reopen(saved, campaignCodec).campaign), manual)
  assert.equal(onboardingControls({ ...manual, upgrade: false }, 2, 7, [], false).attack, true)
  assert.throws(() => campaignCodec.decode({ ...saved, onboardings: { zoom: 'false' } }), InvalidCampaignSave)
})

test('only left-hand shortcuts select tools, leaving movement and Army & Skills alone', () => {
  for (const prefix of ['Digit', 'Numpad']) {
    for (const key of '12345') assert.equal(shortcutForCode(prefix + key), key)
    for (const key of '67890') assert.equal(shortcutForCode(prefix + key), undefined)
  }
  for (const key of 'QERFZXCV') assert.equal(shortcutForCode('Key' + key), key)
  for (const key of 'WASDB') assert.equal(shortcutForCode('Key' + key), undefined)
  assert.equal(shortcutForCode('F1'), undefined)
})

test('old number shortcuts move to nearby letters while Q and E keep their assignments', () => {
  const { campaign } = campaignCodec.decode({ ...midgame, hotbar: { 0: 5, '-1': 9, 39246: 10, 13289: 11 } })
  const army = armyFor(plans.humans, campaign.rewards)
  const slots = restoreSlots(army, campaign.hotbar)
  const at = key => slots[shortcuts.indexOf(key)]
  assert.equal(at('R'), 'eraser')
  assert.equal(at('C'), unit.worker)
  assert.equal(at('Q'), 'haste')
  assert.equal(at('E'), 'aegis')
  assert.equal(at('F'), 'recallAll')
  assert.equal(at('V'), undefined)
})

test('hotbar keeps swaps and cleared slots across reload, including both recall skills and spells', () => {
  const { campaign } = campaignCodec.decode(midgame)
  const army = armyFor(plans.humans, campaign.rewards)
  const original = restoreSlots(army, campaign.hotbar)
  assert.deepEqual(original.slice(0, 4), ['eraser', unit.worker, unit.infantry, unit.archer])
  const q = shortcuts.indexOf('Q'), e = shortcuts.indexOf('E'), v = shortcuts.indexOf('V')
  assert.deepEqual(original.slice(q, q + 3), ['recallAll', 'haste', 'aegis'])
  const swapped = assign(original, unit.infantry, q)
  assert.equal(swapped[2], 'recallAll')
  assert.equal(swapped[q], unit.infantry)
  const cleared = assign(assign(swapped, 'eraser', undefined), 'haste', undefined)
  const moved = assign(cleared, unit.worker, v)
  const saved = campaignCodec.encode({ ...campaign, hotbar: saveBindings(army, moved) })
  const { campaign: loaded } = reopen(saved, campaignCodec)
  const restored = restoreSlots(army, loaded.hotbar)
  assert.deepEqual(restored, moved)
  assert.equal(restored[0], undefined)
  assert.equal(restored[e], undefined)
  assert.equal(restored[v], unit.worker)
  const removed = assign(restored, 'recallAll', undefined)
  assert.deepEqual(restoreSlots(army, saveBindings(army, removed)), removed)
  const replaced = assign(restored, 'eraser', q)
  assert.equal(replaced[q], 'eraser')
  assert.ok(!replaced.includes(unit.infantry))
  assert.equal(assign(replaced, 'eraser', e)[q], undefined)
})

test('new spells prefer free letter keys, honor earlier assignments and never overwrite a full bar', () => {
  const initial = armyFor(plans.demons, [])
  const q = shortcuts.indexOf('Q')
  const slots = assign(restoreSlots(initial, undefined), unit.worker, q)
  const learned = armyFor(plans.demons, [spell('fury'), spell('haste'), learn('sappers'), train('march')])
  const added = restoreSlots(learned, saveBindings(initial, slots))
  assert.deepEqual(added.slice(q, q + 3), [unit.worker, 'fury', 'haste'])
  assert.deepEqual(added.slice(0, 2), ['eraser', 'recallAll'])
  assert.equal(added.filter(action => action !== undefined).length, 5)
  const full = armyFor(plans.demons, plans.demons.catalog.order.slice(1).map(spec => recruit(spec.slot)))
  const filled = restoreSlots(full, undefined)
  assert.deepEqual(restoreSlots({ ...full, spells: learned.spells }, saveBindings(full, filled)), filled)
  assert.equal(restoreSlots(initial, freshCampaign(123, false).hotbar)[0], 'eraser')
})
