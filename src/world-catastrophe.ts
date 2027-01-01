import type { DisasterSound } from './audio.ts'
import { playDisasterAudio } from './disaster-audio.ts'
import { preferences } from './preferences.ts'
import { spellStats } from './content/spells.ts'
import { armyUnitFor } from './content/units.ts'
import { meteorShower } from './meteor-shower.ts'
import { createDisasterFrame, type DisasterView } from './rendering/disaster-frame.ts'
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
  const survey = await world.survey(spell === 'armageddon' ? showers.flat() : [{ ...targets[0], front: true }])
  const { impacts } = survey
  const impact = spell === 'armageddon' ? targets[0] : impacts[0]
  const sites: Location[] = impacts.flatMap(s => s.destroyed.map(id => world.byId(id)!))
  const [refuge] = await Promise.all([world.wizardRefuge(impact, atlas.wizard.point),
    ...sites.filter(site => !site.town).map(site => world.rate(site))])
  const timing = spellStats(spell, army.upgrades)
  const project = spell === 'blackHole' || spell === 'cataclysm'
    ? createDisasterFrame(impact, frame(), campaign.site, campaign.level, field, atlas.strays.troops) : undefined
  campaign.sound?.(impact, radius, (context, output) => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || !preferences.effects
    return playDisasterAudio(context, output, spell, reduced ? .95 : timing.duration, timing.count)
  })
  // The battle clock is frozen. Resolve every footprint together after the last visible hit.
  await Promise.all(targets.map((target, i) => {
    const count = showers[i].length
    const shower = impacts.slice(i * count, (i + 1) * count)
    const strikes = sites.map(site => {
      if (shower.length) {
        const index = shower.findIndex(disk => disk.destroyed.includes(site.id))
        return { site, at: index < 0 ? Infinity : (index + 1) / shower.length }
      }
      const distance = Math.hypot(site.x - target.x, site.y - target.y)
      return { site, at: spell === 'cataclysm' ? Math.min(1, distance / radius) : 1 }
    }).sort((a, b) => a.at - b.at)
    let next = 0
    return playDisaster(target, shower, project?.traces ?? [], timing.duration, disasters, campaign.disasterDetail, () => atlas.spellView, progress => {
      while (next < strikes.length && strikes[next].at <= progress) atlas.hideImpact(strikes[next++].site.id)
      if (project && atlas.visible) campaign.project(project(progress))
    })
  }))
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
