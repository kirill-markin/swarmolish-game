import type { DisasterSound } from './audio.ts'
import { playDisasterAudio } from './disaster-audio.ts'
import { preferences } from './preferences.ts'
import { isLegendary, spellStats, type Spell } from './content/spells.ts'
import { armyUnitFor } from './content/units.ts'
import { hitBy, type Scar } from './generation/scars.ts'
import type { Kingdom } from './generation/campaign.ts'
import type { WorldMap } from './campaign.ts'
import type { Army } from './input/hotbar-layout.ts'
import type { KingdomStats } from './kingdom-stats.ts'
import { playDisaster } from './rendering/disaster-animation.ts'
import type { bindSimulation } from './simulation/worker-client.ts'
import type { GameSnapshot, Point } from './world.ts'

type Campaign = {
  world: Kingdom
  atlas: WorldMap
  field: ReturnType<WorldMap['createBattlefield']>
  simulation: ReturnType<typeof bindSimulation>
  army: Army
  stats: KingdomStats
  disasters: ImageBitmap
  sound?: (point: Point, radius: number, start: DisasterSound) => void
  frame: () => GameSnapshot
}

export async function resolveCatastrophe(spell: Spell, target: Point, radius: number, campaign: Campaign) {
  if (!isLegendary(spell)) throw new RangeError('Only legendary spells can reshape the world.')
  const { world, atlas, field, simulation, army, stats, disasters, frame } = campaign
  const impact: Scar = { spell, x: target.x, y: target.y, radius, reserveGrowth: true }
  const sites = world.plan.sites.filter(site => hitBy(impact, site.x, site.y))
  const [refuge] = await Promise.all([world.wizardRefuge(impact, atlas.wizard.point),
    ...sites.filter(site => !site.town).map(site => world.rate(site))])
  const timing = spellStats(spell, army.upgrades)
  playDisaster(spell, target, radius, timing, disasters)
  campaign.sound?.(target, radius, (context, output) => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || !preferences.effects
    return playDisasterAudio(context, output, spell, reduced ? .95 : timing.duration, timing.count)
  })
  field.detachRegion()
  const losses = atlas.strays.catastrophe(impact)
  simulation.send({ type: 'catastrophe', impact, sites: sites.map(site => site.id) })
  await simulation.drain()
  const resolved = frame()
  const result = resolved.catastrophe
  if (!result) throw new Error('The battle worker did not resolve the spell.')
  resolved.catastrophe = undefined
  atlas.strays.resettle(result.survivors)
  for (const [slot, count] of result.losses) losses.set(slot, (losses.get(slot) ?? 0) + count)
  stats.receive(new Map([...losses].map(([slot, count]) => ['fallen:' + armyUnitFor(slot).contentId, count])))
  const { affected, area } = world.scar(impact)
  for (const id of affected) field.districts.delete(id)
  atlas.scar(impact, area)
  if (spell === 'moonfall') atlas.wizard.relocate(refuge, impact)
  return { sites, affected }
}
