import type { DisasterSound } from './audio.ts'
import { playDisasterAudio } from './disaster-audio.ts'
import { preferences } from './preferences.ts'
import { spellStats } from './content/spells.ts'
import { armyUnitFor } from './content/units.ts'
import { landingOrder, meteorShower } from './meteor-shower.ts'
import { createDisasterFrame, createImpactFrame, type DisasterView } from './rendering/disaster-frame.ts'
import { troopImpact, type Scar } from './generation/scars.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
import type { WorldMap } from './campaign.ts'
import type { Army } from './input/hotbar-layout.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import { playDisaster } from './rendering/disaster-animation.ts'
import type { bindSimulation } from './simulation/worker-client.ts'
import type { GameSnapshot, Level, Point } from './world.ts'

type Campaign = {
  site: Location
  level: Level
  project: (view: DisasterView | undefined) => void
  world: Kingdom
  atlas: WorldMap
  field: ReturnType<WorldMap['createBattlefield']>
  simulation: ReturnType<typeof bindSimulation>
  army: Army
  stats: KingdomStats
  disasters: ImageBitmap
  disasterDetail: ImageBitmap
  sound?: (point: Point, radius: number, start: DisasterSound) => void
  frame: () => GameSnapshot
}

export async function resolveCatastrophe(targets: readonly Scar[], campaign: Campaign) {
  try {
    return await cast(targets, campaign)
  } finally {
    campaign.project(undefined)
    campaign.atlas.finishImpacts()
  }
}

async function cast(targets: readonly Scar[], campaign: Campaign) {
  const { spell, radius } = targets[0]
  const { world, atlas, field, simulation, army, stats, disasters, frame } = campaign
  const showers = targets.map(target => spell === 'armageddon' ? meteorShower(target, target.radius) : [])
  const survey = await world.survey(spell === 'armageddon' ? landingOrder(showers) : [{ ...targets[0], front: true }])
  const { impacts } = survey
  const impact = spell === 'armageddon' ? targets[0] : impacts[0]
  const sites: Location[] = impacts.flatMap(s => s.destroyed.map(id => world.byId(id)!))
  const [refuge] = await Promise.all([world.wizardRefuge(impact, atlas.wizard.point),
    ...sites.filter(site => !site.town).map(site => world.rate(site))])
  const timing = spellStats(spell, army.upgrades)
  const project = spell === 'blackHole' || spell === 'cataclysm'
    ? createDisasterFrame(impact, frame(), campaign.site, campaign.level, field, atlas.strays.troops) : undefined
  const land = spell === 'armageddon' || spell === 'moonfall'
    ? createImpactFrame(frame(), campaign.site, campaign.level, field, atlas.strays.troops) : undefined
  const strikes = land ? [] : sites.map(site => {
    const distance = Math.hypot(site.x - impact.x, site.y - impact.y)
    return { id: site.id, at: spell === 'cataclysm' ? Math.min(1, distance / radius) : 1 }
  }).sort((a, b) => a.at - b.at)
  let next = 0
  function advance(progress: number) {
    if (land) {
      const end = Math.round(progress * impacts.length)
      if (end <= next) return
      // The final batch goes straight to the committed terrain, including skipped and reduced-motion casts.
      if (end < impacts.length) {
        atlas.landMeteors(impacts.slice(next, end), survey.areas.filter(area => area.index >= next && area.index < end))
      }
      while (next < end) for (const id of impacts[next++].destroyed) atlas.hideImpact(id)
      campaign.project(land(impacts.slice(0, end)))
      return
    }
    while (next < strikes.length && strikes[next].at <= progress) atlas.hideImpact(strikes[next++].id)
    if (project && atlas.visible) campaign.project(project(progress))
  }
  campaign.sound?.(impact, radius, (context, output) => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || !preferences.effects
    return playDisasterAudio(context, output, spell, reduced ? .95 : timing.duration, timing.count)
  })
  // All showers share a clock. Commit the paused battle once after the last visible hit.
  const started = performance.now()
  await Promise.all(targets.map((target, i) => playDisaster(target, showers[i], project?.traces ?? [],
    timing.duration, started, disasters, campaign.disasterDetail, () => atlas.spellView, advance)))
  field.detachRegion()
  const losses = atlas.strays.catastrophe(impacts.map(troopImpact))
  simulation.send({ type: 'catastrophe', impacts, sites: sites.map(site => site.id) })
  await simulation.drain()
  const resolved = frame()
  const result = resolved.catastrophe
  if (!result) throw new Error('The battle worker did not resolve the spell.')
  resolved.catastrophe = undefined
  atlas.strays.resettle(result.survivors)
  for (const [slot, count] of result.losses) losses.set(slot, (losses.get(slot) ?? 0) + count)
  stats.receive(new Map([...losses].map(([slot, count]) => ['fallen:' + armyUnitFor(slot).contentId, count])))
  for (const id of result.conquered) sites.push(field.byId.get(id)!)
  await Promise.all(sites.filter(site => !site.difficulty).map(site => world.rate(site)))
  const { affected, areas } = world.scar(survey)
  atlas.scars(impacts, areas)
  for (const id of affected) field.districts.delete(id)
  if (spell === 'moonfall') atlas.wizard.relocate(refuge, impact)
  return { sites, affected }
}
