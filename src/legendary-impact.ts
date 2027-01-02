import type { Kingdom, Location } from './generation/campaign.ts'
import type { Scar } from './generation/scars.ts'
import type { Town } from './kingdom-army.ts'
import { landingOrder, meteorShower } from './meteor-shower.ts'
import { capturePoints } from './progression.ts'

export type LegendaryImpact = Awaited<ReturnType<typeof surveyStrike>>

export async function surveyStrike(world: Kingdom, targets: readonly Scar[]) {
  const { revision } = world
  const first = targets[0]
  const meteors = first.spell === 'armageddon'
  const showers = targets.map(target => meteors ? meteorShower(target, target.radius) : [])
  const survey = await world.survey(meteors ? landingOrder(showers) : [{ ...first, front: true }])
  const sites = survey.impacts.flatMap(impact => impact.destroyed.map(id => world.byId(id)!))
  await Promise.all(sites.filter(site => !site.town).map(site => world.rate(site)))
  return { revision, targets, showers, survey, sites }
}

export function impactPoints(sites: readonly Location[], owned: ReadonlyMap<number, Location>, towns: readonly Town[]) {
  let ordinal = owned.size
  let points = 0
  for (const site of sites) {
    if (!owned.has(site.id)) points += capturePoints(site.difficulty, ++ordinal, towns, 'legendary')
  }
  return points
}
