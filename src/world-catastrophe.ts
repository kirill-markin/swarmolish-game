import type { DisasterSound } from './audio.ts'
import { playDisasterAudio } from './disaster-audio.ts'
import { preferences } from './preferences.ts'
import { spellStats } from './content/spells.ts'
import { armyUnitFor, type UnitSlot } from './content/units.ts'
import { hitByAny, troopImpact, type Scar } from './generation/scars.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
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

export async function resolveCatastrophe(impacts: readonly Scar[], campaign: Campaign) {
  const impact = impacts[0]
  const { spell, radius } = impact
  const { world, atlas, field, simulation, army, stats, disasters, frame } = campaign
  const sites: Location[] = world.plan.sites.filter(site => hitByAny(impacts, site.x, site.y))
  const [refuge] = await Promise.all([world.wizardRefuge(impact, atlas.wizard.point),
    ...sites.filter(site => !site.town).map(site => world.rate(site))])
  const timing = spellStats(spell, army.upgrades)
  for (const target of impacts) playDisaster(spell, target, radius, timing, disasters)
  campaign.sound?.(impact, radius, (context, output) => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || !preferences.effects
    return playDisasterAudio(context, output, spell, reduced ? .95 : timing.duration, timing.count)
  })
  field.detachRegion()
  const losses = new Map<UnitSlot, number>()
  for (const target of impacts) {
    for (const [slot, count] of atlas.strays.catastrophe(troopImpact(target))) losses.set(slot, (losses.get(slot) ?? 0) + count)
  }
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
  const affected = new Set<number>()
  for (const target of impacts) {
    const scar = { ...target, reserveGrowth: true } as const
    const change = world.scar(scar)
    for (const id of change.affected) affected.add(id)
    atlas.scar(scar, change.area)
  }
  for (const id of affected) field.districts.delete(id)
  if (spell === 'moonfall') atlas.wizard.relocate(refuge, impact)
  return { sites, affected }
}
