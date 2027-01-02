import assert from 'node:assert/strict'
import test from 'node:test'
import { campaignCodec, campaignVersion, catalogVersion, InvalidCampaignSave } from '../src/campaign-codec.ts'
import { keyCommand } from '../src/input/commands.ts'
import { assign, restoreSlots, saveBindings, shortcuts } from '../src/input/hotbar-layout.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { nearEnemy, onboardingControls, restoreOnboardings, saveOnboardings, skippedOnboardings } from '../src/onboarding.ts'
import { defaultPlayerColor } from '../src/content/player-color.ts'
import { armySlot, unit, unitCatalogs } from '../src/content/units.ts'
import { abilityIds, armyFor, impReward, openingMilestones, spellIds } from '../src/progression.ts'
import { prepareUpgrades } from '../src/upgrade-draft.ts'
import { magicRange, wizardRadius } from '../src/wizard.ts'

const capital = { col: 0, row: 0 }
const village = { col: 1, row: -1 }
const nextSite = { col: 2, row: -1 }
const midgame = {
  version: campaignVersion, catalogVersion, runId: '1909039760-944656736-3241170261-175383729', revision: 28, seed: 4142725101, layout: 5,
  points: 7, owned: [capital, village], lastVictory: village, battle: nextSite, lineDrawn: true,
  playerColor: defaultPlayerColor, openingMilestone: openingMilestones.expeditionAvailable,
  rewards: [44593, 10863, 15602, 'humans.archer.limit.1', 'humans.archer.limit.2', 'humans.archer.range.1',
    abilityIds.sappers, spellIds.fireball, spellIds.healing],
}
const opening = {
  ...midgame, revision: 0, points: 0, owned: [], lastVictory: null, battle: capital, lineDrawn: false,
  openingMilestone: openingMilestones.unspent, rewards: [18792],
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

test('v5 saves keep the starter, removed shortcuts and fifth-capture reward without extra points', () => {
  const owned = [capital, village, nextSite, { col: -2, row: 1 }, { col: 3, row: 0 }]
  const old = { ...opening, version: 5, rewards: [], race: null }
  assert.deepEqual(reopen(old, campaignCodec).canonical, opening)
  for (const [race, starter, gift] of [[52749, 44593, 12834], [14373, 18792, 32273]]) {
    for (const rewards of [[], [gift]]) {
      const wire = { ...old, race, points: 6, owned, lastVictory: owned.at(-1), battle: null, rewards, hotbar: { '-1': -1, [gift]: 2 } }
      assert.equal(campaignCodec.decode(wire).rewrite, true)
      const { campaign, canonical } = reopen(wire, campaignCodec)
      assert.equal('race' in canonical, false)
      assert.deepEqual(canonical.rewards, [starter, gift])
      assert.deepEqual(canonical.hotbar, { [starter]: -1, [gift]: 2 })
      assert.equal(canonical.points, 6)
      const army = armyFor(campaign.rewards)
      assert.equal(restoreSlots(army, campaign.hotbar).includes(army.roster[0]), false)
    }
  }
})

test('campaigns keep the starred quest and bounded combat progress across reloads', () => {
  const saved = { ...midgame, trackedQuest: 'enemies', questCounts: [499, 300] }
  assert.deepEqual(reopen(saved, campaignCodec).canonical, saved)
  for (const questCounts of [[-1, 0], [501, 0], [1, 301], [1.5, 0], [2], [1, 2, 3], null]) {
    assert.throws(() => campaignCodec.decode({ ...saved, questCounts }), InvalidCampaignSave)
  }
  for (const fields of [{ trackedQuest: 'village' }, { questCounts: [0, 0] }]) {
    assert.throws(() => campaignCodec.decode({ ...midgame, mode: 'freePlay', ...fields }), InvalidCampaignSave)
  }
})

test('a pinned upgrade uses purchase IDs without granting the upgrade', () => {
  for (const [upgradeGoal, reward] of [
    [32273, recruit(armySlot('demons', unit.engineer))],
    [abilityIds.wideBrush, learn('wideBrush')],
    [spellIds.moonfall, spell('moonfall')],
    ['fireball.radius.1', train('fireball.radius.1')],
  ]) {
    const saved = { ...opening, upgradeGoal }
    const { campaign, canonical } = reopen(saved, campaignCodec)
    assert.deepEqual(canonical, saved)
    assert.deepEqual(campaign.upgradeGoal, reward)
    assert.deepEqual(campaign.rewards, [impReward])
  }
  for (const upgradeGoal of [null, 18792, 'unknown', 0, 'fireball.radius.2']) {
    assert.throws(() => campaignCodec.decode({ ...opening, upgradeGoal }), InvalidCampaignSave)
  }
})

test('towns require captured sites and old campaigns keep their ruins', () => {
  const { campaign } = reopen({ ...midgame, version: 7 }, campaignCodec)
  assert.equal(campaign.towns, undefined)
  const town = [0, 52749, 4]
  const built = { ...midgame, towns: [town], conversionReady: 3700 }
  const restored = reopen({ ...built, version: 8 }, campaignCodec)
  assert.deepEqual(restored.canonical, built)
  assert.deepEqual(restored.campaign.towns, [{ id: 0, race: 'humans', level: 4 }])
  for (const towns of [[town, town], [[1, 52749, 1]], [[0, 0, 1]], [[0, 52749, 0]]]) {
    assert.throws(() => campaignCodec.decode({ ...built, towns }), InvalidCampaignSave)
  }
  assert.throws(() => campaignCodec.decode({ ...built, conversionReady: -1 }), InvalidCampaignSave)
})

test('only one capital, distinct allies and an unlocked auto-founding faction survive a campaign reload', () => {
  const rewards = [...midgame.rewards, 18792, abilityIds.capital, abilityIds.alliance, abilityIds.divineConquest]
  const built = { ...midgame, rewards, towns: [[0, 52749, 4, 14373, 1], [7, 14373, 2, 52749]], conquestRace: 14373 }
  const { campaign, canonical } = reopen(built, campaignCodec)
  assert.deepEqual(canonical, built)
  assert.equal(campaign.conquestRace, 'demons')
  assert.deepEqual(campaign.towns, [
    { id: 0, race: 'humans', level: 4, ally: 'demons', capital: true },
    { id: 7, race: 'demons', level: 2, ally: 'humans' },
  ])
  for (const fields of [
    { towns: [[0, 52749, 4, 0, 1], [7, 14373, 2, 0, 1]] },
    { towns: [[0, 52749, 4, 52749]] }, { towns: [[0, 52749, 4, 42]] },
    { conquestRace: 0 }, { rewards: rewards.filter(id => id !== 18792) },
    { towns: [], rewards: rewards.filter(id => id !== 18792) },
    ...[abilityIds.capital, abilityIds.alliance, abilityIds.divineConquest].map(remove => ({ rewards: rewards.filter(id => id !== remove) })),
  ]) assert.throws(() => campaignCodec.decode({ ...built, ...fields }), InvalidCampaignSave)
})

test('legacy ranks merge once and removed purchases refund their original prices', () => {
  const training = ['humans.infantry.health.1', 'humans.infantry.health.2',
    12834, 'humans.engineer.health.1', 'humans.engineer.roof.1',
    ...[1, 2, 3, 4].map(rank => 'humans.engineer.limit.' + rank),
    ...[1, 2, 3, 4, 5].map(rank => 'fireball.damage.' + rank), 'fireball.cooldown.1']
  const kept = [...midgame.rewards, 'humans.infantry.shieldDurability.1', 12834, 'humans.engineer.roof.1',
    'humans.engineer.limit.1', 'humans.engineer.limit.2', 'fireball.damage.1']
  const refunded = 2 + 1 + (3 + 5) + (2 + 3 + 5 + 8) + 1
  for (const version of [5, 6]) {
    const rewards = [...midgame.rewards.slice(version === 5 ? 1 : 0), ...training]
    const wire = { ...midgame, version, rewards, ...(version === 5 && { race: 52749 }) }
    assert.equal(campaignCodec.decode(wire).rewrite, true)
    const { canonical } = reopen(wire, campaignCodec)
    assert.deepEqual(canonical, { ...midgame, points: midgame.points + refunded, rewards: kept })
    for (const id of ['fireball.cooldown.1', 'fireball.cooldown.4', 'humans.worker.limit.1', 'unknown.stat.1']) {
      assert.throws(() => campaignCodec.decode({ ...wire, rewards: [...rewards, id] }), InvalidCampaignSave)
    }
    assert.throws(() => campaignCodec.decode({ ...wire, points: Number.MAX_SAFE_INTEGER }), InvalidCampaignSave)
  }
  assert.throws(() => campaignCodec.decode({ ...midgame, rewards: [...midgame.rewards, ...training] }), InvalidCampaignSave)
})

test('mixed armies, one-time training nodes, both colossi and all wizard skills survive a reload', () => {
  for (const first of ['humans', 'demons']) {
    const recruits = ['humans', 'demons'].flatMap(race => unitCatalogs[race].order
      .filter(spec => race !== first || spec.slot !== unit.worker)
      .map(spec => recruit(armySlot(race, spec.slot))))
    const rewards = [recruit(armySlot(first, unit.worker)), ...recruits, ...Object.keys(abilityIds).map(learn), ...Object.keys(spellIds).map(spell),
      ...[1, 2, 3, 4].map(rank => train('humans.archer.limit.' + rank)), train('demons.archer.limit.1'),
      train('humans.archer.fireArrows.1'), train('fireball.radius.1')]
    const army = armyFor(rewards)
    const slots = assign(restoreSlots(army), 'moonfall', 3)
    const progress = { ...campaignCodec.decode(midgame).campaign, rewards, hotbar: saveBindings(army, slots),
      wizard: { x: 18, y: -64 }, wizardHp: 29, phoenixUsed: true }
    const { campaign } = reopen(campaignCodec.encode(progress), campaignCodec)
    const restored = armyFor(campaign.rewards)
    assert.deepEqual(restored, army)
    assert.equal(restored.unitRanks[armySlot('humans', unit.archer)], 5)
    assert.equal(restored.unitRanks[armySlot('demons', unit.archer)], 2)
    assert.deepEqual(restoreSlots(restored, campaign.hotbar), slots)
    assert.deepEqual(campaign, progress)
  }
  for (const id of [10863, 44593, spellIds.fireball, 'humans.archer.limit.1', 'humans.worker.limit.1', 'fireball.radius.6', 'unknown']) {
    assert.throws(() => campaignCodec.decode({ ...midgame, rewards: [...midgame.rewards, id] }), InvalidCampaignSave)
  }
})

test('Magical Presence doubles range twice and preserves existing purchases as rank I', () => {
  const first = learn('magicalPresence')
  const second = learn('magicalPresenceII')
  const { campaign } = reopen({ ...midgame, rewards: [...midgame.rewards, 82002], points: 50 }, campaignCodec)
  const range = rewards => magicRange(armyFor(rewards).abilities)
  assert.deepEqual(prepareUpgrades([impReward], 60, [second]).selected, [])
  const bought = prepareUpgrades([impReward], 10, [first])
  assert.equal(bought.remaining, 0)
  assert.equal(range(bought.draft), 2 * wizardRadius)
  assert.equal(range(campaign.rewards), 2 * wizardRadius)
  const upgraded = prepareUpgrades(campaign.rewards, campaign.points, [second])
  assert.equal(upgraded.remaining, 0)
  assert.equal(range(upgraded.draft), 4 * wizardRadius)
})

test('saved wizard health preserves defeat and rejects malformed state', () => {
  const wizard = { x: -8, y: 7 }
  assert.deepEqual(reopen(opening, campaignCodec).canonical, opening)
  const lost = { ...opening, wizard, wizardHp: 0, battle: null }
  assert.deepEqual(reopen(lost, campaignCodec).canonical, lost)
  for (const invalid of [{ wizardHp: -1 }, { phoenixUsed: 1 }, { scars: [{ x: 5, y: NaN, spell: 'moonfall', radius: 5 }] }]) {
    assert.throws(() => campaignCodec.decode({ ...lost, ...invalid }), InvalidCampaignSave)
  }
})

test('onboarding limits attacks until buying Fireball, then teaches selection and casting before panning', () => {
  const start = restoreOnboardings(freshCampaign(42, false))
  const locked = { moveWizard: false, confined: false, zoomLimited: false, zoom: false, pan: false, upgrade: false }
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
  const purchased = { ...upgrade, upgrade: false, closeUpgrades: false }
  const skills = [train('fireball.radius.1'), spell('fireball')]
  const recruits = [recruit(unit.infantry), recruit(unit.archer)]
  assert.equal(onboardingControls(upgrade, 1, 1, recruits, false).step, 'upgrade')
  assert.equal(onboardingControls(purchased, 1, 0, recruits, false).step, 'pan')
  const closing = { ...upgrade, upgrade: false }
  assert.deepEqual(onboardingControls(closing, 1, 0, skills, false),
    { step: 'closeUpgrades', ...openingCamera, upgrade: true, attack: true })
  const reloaded = restoreOnboardings(reopen({ ...midgame, ...saveOnboardings(closing) }, campaignCodec).campaign)
  assert.equal(onboardingControls(reloaded, 1, 0, skills, false).step, 'selectFireball')
  assert.deepEqual(onboardingControls(purchased, 1, 0, skills, false),
    { step: 'selectFireball', ...openingCamera, upgrade: true, attack: true })
  assert.equal(onboardingControls(purchased, 2, 1, [...recruits, ...skills], false).step, 'selectFireball')
  const selected = { ...purchased, selectFireball: false }
  const resumed = reopen({ ...midgame, ...saveOnboardings(selected) }, campaignCodec).campaign
  assert.equal(onboardingControls(restoreOnboardings(resumed), 2, 7, resumed.rewards, false).step, 'castFireball')
  const pan = { ...selected, castFireball: false }
  assert.equal(onboardingControls(pan, 1, 0, skills, false).step, 'pan')
  assert.equal(onboardingControls({ ...pan, pan: false, zoom: false, home: false }, 1, 0, skills, false).moveWizard, true)
  const unlocked = { moveWizard: true, confined: false, zoomLimited: false, zoom: true, pan: true, upgrade: true, attack: true }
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
  assert.deepEqual(onboardingControls(pending, 2, 0, recruits, false), { step: 'openJournal', ...unlocked })
  const opened = { ...pending, openJournal: false }
  assert.equal(onboardingControls(opened, 2, 0, recruits, false).step, 'starQuest')
  const starred = { ...opened, starQuest: false }
  assert.equal(onboardingControls(starred, 2, 0, recruits, false).step, 'closeJournal')
  const tracked = { ...final, ...saveOnboardings(starred), trackedQuest: 'village' }
  const restored = reopen(tracked, campaignCodec).campaign
  assert.equal(restored.trackedQuest, 'village')
  assert.equal(onboardingControls(restoreOnboardings(restored), 2, 0, recruits, false).step, undefined)
  assert.throws(() => campaignCodec.decode({ ...tracked, trackedQuest: 'unknown' }), InvalidCampaignSave)
  const captured = { ...final, owned: [capital, { col: -1, row: 0 }, village] }
  const done = restoreOnboardings(reopen(captured, campaignCodec).campaign)
  assert.equal(done.starQuest, false)
  assert.equal(onboardingControls(done, 3, 0, recruits, false).step, 'openJournal')
  assert.equal(onboardingControls({ ...done, openJournal: false }, 3, 0, recruits, false).step, 'closeJournal')
  assert.deepEqual(onboardingControls(upgrade, 0, 0, [], false),
    { step: 'upgrade', ...unlocked, moveWizard: false })
  assert.deepEqual(onboardingControls(upgrade, 1, 0, [], false), { step: 'pan', ...unlocked, zoomLimited: true, moveWizard: false })
  const replayPurchase = { ...skippedOnboardings, upgrade: true, wizard: true }
  assert.deepEqual(onboardingControls(replayPurchase, 1, 0, recruits, false), { step: 'wizard', ...unlocked })
  assert.deepEqual(onboardingControls(replayPurchase, 2, 1, recruits, false),
    { step: 'upgrade', ...unlocked, moveWizard: false, attack: false })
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

test('campaigns skip only recorded lessons and manual choices survive reopening', () => {
  const prior = restoreOnboardings(reopen(midgame, campaignCodec).campaign)
  assert.deepEqual(prior, { draw: false, erase: true, capture: false, zoom: true, pan: true, upgrade: false,
    selectFireball: false, castFireball: false, home: true, wizard: true, closeUpgrades: false,
    openJournal: true, starQuest: true, closeJournal: true })
  const legacy = { ...midgame, onboardings: { upgrade: true, switch: true } }
  const owned = restoreOnboardings(reopen(legacy, campaignCodec).campaign)
  assert.deepEqual(owned, { ...prior, selectFireball: true, castFireball: true })
  const spent = { ...legacy, rewards: [44593, 10863], onboardings: { upgrade: false, switch: true } }
  assert.deepEqual(restoreOnboardings(reopen(spent, campaignCodec).campaign), prior)
  const finishedZoom = reopen({ ...midgame, onboardings: { zoom: false } }, campaignCodec).campaign
  assert.equal(restoreOnboardings(finishedZoom).home, false)
  assert.equal(restoreOnboardings(finishedZoom).wizard, false)
  const finishedHome = reopen({ ...midgame, onboardings: { zoom: false, home: false } }, campaignCodec).campaign
  assert.equal(restoreOnboardings(finishedHome).wizard, false)
  const finishedWizard = reopen({ ...midgame, onboardings: { wizard: false } }, campaignCodec).campaign
  assert.equal(restoreOnboardings(finishedWizard).openJournal, false)
  const oldVillage = reopen({ ...midgame, onboardings: { wizard: false, village: true } }, campaignCodec).campaign
  assert.equal(restoreOnboardings(oldVillage).openJournal, true)
  const manual = { ...prior, erase: false, pan: false, draw: true, selectFireball: true, home: false, openJournal: false }
  const saved = { ...midgame, ...saveOnboardings(manual) }
  assert.deepEqual(restoreOnboardings(reopen(saved, campaignCodec).campaign), manual)
  assert.equal(onboardingControls({ ...manual, upgrade: false }, 2, 7, [], false).attack, true)
  assert.throws(() => campaignCodec.decode({ ...saved, onboardings: { zoom: 'false' } }), InvalidCampaignSave)
})

test('keyboard commands use hotbar slots and leave movement and modified keys alone', () => {
  for (const prefix of ['Digit', 'Numpad']) {
    for (const key of '12345') assert.deepEqual(keyCommand({ code: prefix + key }), { slot: Number(key) - 1 })
    for (const key of '67890') assert.equal(keyCommand({ code: prefix + key }), undefined)
  }
  let slot = 5
  for (const key of 'QERTFZXCV') assert.deepEqual(keyCommand({ code: 'Key' + key }), { slot: slot++ })
  for (const key of 'WASD') assert.equal(keyCommand({ code: 'Key' + key }), undefined)
  assert.equal(keyCommand({ code: 'F1' }), undefined)
  assert.equal(keyCommand({ code: 'KeyB' }), 'army')
  assert.equal(keyCommand({ code: 'KeyJ' }), 'journal')
  assert.equal(keyCommand({ code: 'Space' }), 'pause')
  assert.equal(keyCommand({ code: 'Escape' }), 'menu')
  for (const modifier of ['repeat', 'shiftKey', 'metaKey', 'ctrlKey', 'altKey']) {
    assert.equal(keyCommand({ code: 'Space', [modifier]: true }), undefined)
  }
})

test('Move to Point prefers E without replacing an older shortcut and stays removed across reloads', () => {
  const { campaign } = campaignCodec.decode(opening)
  const army = armyFor(campaign.rewards)
  const q = shortcuts.indexOf('Q'), e = shortcuts.indexOf('E')
  const defaults = restoreSlots(army, undefined)
  assert.deepEqual(defaults.slice(0, 2), ['eraser', army.roster[0]])
  assert.equal(defaults[q], 'recallAll')
  assert.equal(defaults[e], 'moveWizard')
  assert.deepEqual(keyCommand({ code: 'KeyE', shiftKey: true }, e), { slot: e })
  assert.equal(keyCommand({ code: 'KeyZ', shiftKey: true }, e), undefined)
  const slots = restoreSlots(army, { [opening.rewards[0]]: e, 0: 0, '-2': q })
  assert.equal(slots[e], army.roster[0])
  assert.ok(slots.includes('moveWizard'))
  const removed = assign(slots, 'moveWizard', undefined)
  const saved = campaignCodec.encode({ ...campaign, hotbar: saveBindings(army, removed) })
  assert.deepEqual(restoreSlots(army, campaignCodec.decode(saved).campaign.hotbar), removed)
})

test('adding T keeps saved F and ZXCV bindings and lets T hold a new assignment across reloads', () => {
  const hotbar = { 0: 8, '-2': 9, '-3': 10, [spellIds.fireball]: 11, [spellIds.healing]: 12 }
  const { campaign } = campaignCodec.decode({ ...midgame, hotbar })
  const army = armyFor(campaign.rewards)
  const slots = restoreSlots(army, campaign.hotbar)
  const t = keyCommand({ code: 'KeyT' }).slot
  assert.deepEqual(slots.slice(t), [undefined, 'eraser', 'recallAll', 'moveWizard', 'fireball', 'healing'])
  const assigned = assign(slots, army.roster[0], t)
  const saved = campaignCodec.encode({ ...campaign, hotbar: saveBindings(army, assigned) })
  assert.equal(saved.hotbar[midgame.rewards[0]], 13)
  assert.deepEqual(restoreSlots(army, campaignCodec.decode(saved).campaign.hotbar), assigned)
})

test('hotbar keeps swaps and cleared slots across reload, including both recall skills and spells', () => {
  const q = shortcuts.indexOf('Q'), e = shortcuts.indexOf('E'), v = shortcuts.indexOf('V'), z = shortcuts.indexOf('Z')
  const hotbar = { '-3': 9, [spellIds.fireball]: e, [spellIds.healing]: shortcuts.indexOf('R') }
  const { campaign } = campaignCodec.decode({ ...midgame, hotbar })
  const worker = armySlot('humans', unit.worker)
  const infantry = armySlot('humans', unit.infantry)
  const archer = armySlot('humans', unit.archer)
  const army = armyFor(campaign.rewards)
  const original = restoreSlots(army, campaign.hotbar)
  assert.deepEqual(original.slice(0, 4), ['eraser', worker, infantry, archer])
  assert.deepEqual(original.slice(q, q + 3), ['recallAll', 'fireball', 'healing'])
  assert.equal(original[z], 'moveWizard')
  const swapped = assign(original, infantry, q)
  assert.equal(swapped[2], 'recallAll')
  assert.equal(swapped[q], infantry)
  const cleared = assign(assign(swapped, 'eraser', undefined), 'fireball', undefined)
  const moved = assign(cleared, worker, v)
  const saved = campaignCodec.encode({ ...campaign, hotbar: saveBindings(army, moved) })
  const { campaign: loaded } = reopen(saved, campaignCodec)
  const restored = restoreSlots(army, loaded.hotbar)
  assert.deepEqual(restored, moved)
  assert.equal(restored[0], undefined)
  assert.equal(restored[e], undefined)
  assert.equal(restored[v], worker)
  const removed = assign(restored, 'recallAll', undefined)
  assert.deepEqual(restoreSlots(army, saveBindings(army, removed)), removed)
  const replaced = assign(restored, 'eraser', q)
  assert.equal(replaced[q], 'eraser')
  assert.ok(!replaced.includes(infantry))
  assert.equal(assign(replaced, 'eraser', e)[q], undefined)
})

test('Kingdom casts fill spare shortcuts and preserve existing assignments and explicit removals', () => {
  const { campaign } = campaignCodec.decode(midgame)
  const before = armyFor(campaign.rewards)
  const original = assign(restoreSlots(before), 'moveWizard', undefined)
  const bindings = saveBindings(before, original)
  const casts = ['raiseSettlement', 'transfiguration', 'teleport', 'capital', 'alliance', 'divineConquest']
  const rewards = [...campaign.rewards, ...casts.map(learn), learn('returnHome'), learn('secondLife')]
  const army = armyFor(rewards)
  const slots = restoreSlots(army, bindings)
  assert.ok(casts.every(id => slots.includes(id)))
  assert.ok(!slots.includes('moveWizard'))
  assert.ok(original.every((id, i) => id === undefined || slots[i] === id))
  assert.ok(!slots.includes('returnHome') && !slots.includes('secondLife'))
  const moved = assign(assign(slots, 'teleport', 0), 'capital', undefined)
  const { campaign: loaded } = reopen(campaignCodec.encode({ ...campaign, rewards, hotbar: saveBindings(army, moved) }), campaignCodec)
  assert.equal(loaded.hotbar[abilityIds.teleport], 0)
  assert.equal(loaded.hotbar[abilityIds.capital], -1)
  assert.deepEqual(restoreSlots(armyFor(loaded.rewards), loaded.hotbar), moved)
})

test('new spells fill the first free slots, honor earlier assignments and never overwrite a full bar', () => {
  const initial = armyFor([impReward])
  const q = shortcuts.indexOf('Q')
  const defaults = restoreSlots(initial, freshCampaign(123, false).hotbar)
  const firstSpell = armyFor([impReward, spell('fireball')])
  assert.deepEqual(restoreSlots(firstSpell, undefined).slice(0, 3), ['eraser', unit.worker, 'fireball'])
  assert.equal(restoreSlots(firstSpell, saveBindings(initial, defaults))[2], 'fireball')
  const slots = assign(defaults, unit.worker, q)
  const learned = armyFor([impReward, spell('timeStop'), spell('fireball'), learn('sappers'), train('fireball.radius.1')])
  const added = restoreSlots(learned, saveBindings(initial, slots))
  assert.deepEqual(added.slice(q, q + 2), [unit.worker, 'moveWizard'])
  assert.deepEqual(added.slice(0, 4), ['eraser', 'recallAll', 'timeStop', 'fireball'])
  assert.equal(added.filter(action => action !== undefined).length, 6)
  const full = armyFor([...unitCatalogs.demons.order.map(spec => recruit(spec.slot)),
    ...unitCatalogs.humans.order.map(spec => recruit(armySlot('humans', spec.slot)))])
  const filled = restoreSlots(full, undefined)
  assert.deepEqual(restoreSlots({ ...full, spells: learned.spells }, saveBindings(full, filled)), filled)
})
