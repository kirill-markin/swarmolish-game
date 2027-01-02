import assert from 'node:assert/strict'
import test from 'node:test'
import { armySlot, unit } from '../src/content/army-slots.ts'
import { freshCampaign } from '../src/campaign-save.ts'
import { identity } from '../src/generation/campaign-base.ts'
import { planWorld } from '../src/generation/world-network.ts'
import { createQuestLog } from '../src/quest-log.ts'
import { campaignQuests } from '../src/quests.ts'

const campaign = freshCampaign(1, false)
const { sites, capital } = planWorld(campaign.seed, campaign.layout, { mode: campaign.mode })
const anySite = () => true
const holdings = locations => new Map(locations.map(site => [site.id, site]))

test('only the western village opens the campaign, then each main goal unlocks a growing chapter', () => {
  const [, village] = sites
  const owned = holdings([capital, ...sites.slice(4, 8)])
  const first = campaignQuests(sites, owned, 0, 0, anySite)
  assert.equal(first.length, 1)
  assert.equal(first[0].target.id, village.id)
  owned.clear()
  owned.set(village.id, village)
  const clearing = campaignQuests(sites, owned, 0, 0, anySite).at(-1)
  assert.equal(clearing.target.id, identity(-3, 0))
  owned.set(capital.id, capital)
  let previous = 1, step = 1
  for (const [index, count] of [1, 1, 2, 2, 2, 3, 3, 4, 1].entries()) {
    const quests = campaignQuests(sites, owned, 0, 0, anySite)
    const current = quests.filter(q => q.chapter === index + 2)
    assert.equal(current.length, count)
    const main = current.find(q => !q.optional)
    assert.equal(main.status, 'open')
    assert.equal(quests.at(-1).chapter, main.chapter)
    assert.ok(!owned.has(main.target.id))
    const next = main.goal - previous
    assert.ok(next > step)
    previous = main.goal
    step = next
    if (main.id === 'domination') break
    while (owned.size <= main.goal) {
      const site = sites[owned.size]
      owned.set(site.id, site)
    }
  }
})

test('capture suggestions skip stone until the player unlocks a siege unit or destructive spell', () => {
  const farm = sites.find(site => site.id === identity(-3, 0))
  const castle = sites.find(site => site.kind === 'Castle')
  const nearby = sites.map(site => site === castle ? { ...site, x: 1, y: 0 } : site)
  const owned = holdings([capital, sites[1], farm])
  const rewards = [...campaign.rewards, { kind: 'spell', id: 'fireball' }]
  const open = rewards => createQuestLog({ ...campaign, rewards, questCounts: [0, 0] },
    () => new Map(), () => nearby, owned, {})
  const log = open(rewards)
  const clearing = () => log.list().find(q => q.id === 'clearing')
  assert.equal(clearing().progress, 2)
  assert.equal(clearing().target.id, identity(-3, 2))
  for (const counter of [
    { kind: 'unit', troop: armySlot('demons', unit.engineer) },
    { kind: 'unit', troop: armySlot('humans', unit.engineer) },
    { kind: 'spell', id: 'earthquake' },
    { kind: 'spell', id: 'giantsFist' },
  ]) {
    log.updateTargets([...rewards, counter])
    assert.equal(clearing().target.id, castle.id)
    log.updateTargets(rewards)
    assert.equal(clearing().target.id, identity(-3, 2))
  }
  for (const site of sites) if (site.kind === 'Village' || site.kind === 'Farmstead') owned.set(site.id, site)
  const remaining = open(rewards).list().filter(q => q.status === 'open')
  assert.ok(remaining.some(q => q.id === 'castle'))
  assert.ok(remaining.every(q => !q.target))
  owned.set(castle.id, castle)
  assert.equal(open(rewards).list().find(q => q.id === 'castle').status, 'completed')
})

test('new chapters star the main quest unless an unfinished side quest is starred', () => {
  const owned = holdings([capital])
  let tracked
  const log = createQuestLog(campaign, () => new Map(), () => sites, owned, {
    award: amount => amount, announceFinal: () => {}, notice: () => {},
    show: id => tracked = id,
  })
  function finishChapter() {
    const main = log.list().find(q => !q.optional && q.status === 'open')
    for (const site of sites.slice(owned.size, main.goal + 1)) owned.set(site.id, site)
    log.refresh(tracked)
  }

  tracked = log.open(tracked)
  log.refresh(tracked)
  assert.equal(tracked, undefined)
  tracked = 'village'
  finishChapter()
  assert.equal(tracked, 'clearing')
  tracked = undefined
  log.refresh(tracked)
  assert.equal(tracked, undefined)
  for (const next of ['threat', 'siege', 'destruction']) {
    finishChapter()
    assert.equal(tracked, next)
  }
  tracked = 'buildings'
  finishChapter()
  assert.equal(tracked, 'buildings')
})

test('prior conquests and battle counters count independently, including when the clearing falls last', () => {
  const owned = holdings(sites.filter(site => site.id && site.race === 'humans'))
  const quests = campaignQuests(sites, owned, 499, 300, anySite)
  const find = id => quests.find(q => q.id === id)
  assert.equal(find('factions').progress, 10)
  assert.equal(find('factions').target.race, 'demons')
  assert.equal(find('buildings').status, 'completed')
  assert.equal(find('enemies').status, 'open')
  assert.equal(find('metropolis').status, 'completed')
  for (const site of sites.slice(1)) owned.set(site.id, site)
  const pending = campaignQuests(sites, owned, 500, 300, anySite)
  assert.equal(pending.at(-1).target.id, capital.id)
  assert.equal(pending.at(-1).status, 'open')
  owned.set(capital.id, capital)
  assert.ok(campaignQuests(sites, owned, 500, 300, anySite).every(q => q.status === 'completed'))
})

test('combat rewards, mass captures and the final announcement survive reload without replaying', () => {
  const owned = holdings(sites.slice(0, 301))
  let balance = 0, announcements = 0, tracked = 'enemies'
  const totals = () => new Map([['killed:1', 498], ['destroyed:2', 400]])
  const open = questCounts => createQuestLog({ ...campaign, questCounts }, totals, () => sites, owned, {
    award: amount => balance += amount,
    announceFinal: () => announcements++,
    notice: () => {},
    show: id => tracked = id,
  })
  const log = open(undefined)
  const earned = () => log.list().filter(q => q.optional && q.status === 'completed').length
  assert.equal(balance, earned())
  const initial = balance
  log.combat(new Map([['killed:2', 1]]), tracked)
  assert.equal(log.list().find(q => q.id === tracked).progress, 499)
  log.combat(new Map([['killed:3', 5]]), tracked)
  assert.equal(tracked, undefined)
  assert.equal(balance, initial + 1)
  assert.deepEqual(log.counts, [500, 300])
  for (const site of sites.slice(301, -1)) owned.set(site.id, site)
  log.refresh(tracked)
  assert.equal(announcements, 1)
  assert.equal(balance, earned())
  const before = balance
  const restored = open(log.counts)
  restored.refresh('domination')
  assert.equal(tracked, 'domination')
  assert.equal(balance, before)
  const last = sites.at(-1)
  owned.set(last.id, last)
  restored.refresh(tracked)
  assert.equal(tracked, undefined)
  assert.equal(balance, 10)
  assert.equal(announcements, 1)
})
