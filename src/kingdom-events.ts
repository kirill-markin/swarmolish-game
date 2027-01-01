import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import type { Race } from './content/races.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
import { townCapacity } from './generation/town.ts'
import type { Army } from './input/hotbar-layout.ts'
import { foundingLevel, updateTown, type Town } from './kingdom.ts'
import { autoFound, secondLife } from './locale/en/game.ts'
import { blockedConstruction } from './locale/en/kingdom.ts'
import { kingdomEffect } from './rendering/kingdom-effect.ts'
import type { Level, Point } from './world.ts'

type Context = {
  world: Kingdom
  map: WorldMap
  army: Army
  balance: number
  notice: (message: string) => void
  rebuild: (town: Town, level: Level, landing?: Point) => Promise<void>
}

export function governedTowns(world: Kingdom, towns: readonly Town[], town: Town) {
  const next = updateTown(towns, town)
  for (const updated of next) {
    const site = world.byId(updated.id)!
    if (site.town !== updated) site.town = updated
  }
  return next
}

export type Foundation = { site: Location, race: Race }

// The planner and terrain painter commit one district at a time, in the same order.
export async function resolveKingdomEvents(capital: Town | undefined, captures: Foundation[], context: Context) {
  const { world, map, army, balance, notice, rebuild } = context
  if (capital) {
    const site = world.byId(capital.id)!
    const ruins = { ...capital, level: 0 }
    const level = await world.rebuild(ruins)
    if (!level) throw new RangeError('A capital sacrifice cannot be blocked by terrain.')
    const landing = await world.wizardLanding(site)
    map.strays.setWizard(landing)
    await rebuild(ruins, level, landing)
    map.rebuild(ruins)
    map.wizard.teleport(landing)
    map.jump(site)
    kingdomEffect(map, landing, 'secondLife', capital.race)
    track('kingdom_action', { kind: 'secondLife', site: site.id, faction: capital.race, level: capital.level, cost: 0, balance })
    notice(secondLife(site.name))
  }
  for (const { site, race } of captures) {
    const target = world.byId(site.id)!
    if (world.scarred(target) || target.town) continue
    const level = foundingLevel(site.difficulty, townCapacity(target), army.abilities)
    const town = { id: site.id, race, level }
    const district = await world.rebuild(town)
    if (!district) {
      notice(blockedConstruction(site.name))
      continue
    }
    await rebuild(town, district)
    map.rebuild(town)
    kingdomEffect(map, site, 'autoFound', race)
    track('kingdom_action', { kind: 'autoFound', site: site.id, faction: race, level, cost: 0, balance })
    notice(autoFound(site.name, level))
  }
  if (captures.length) {
    const here = map.wizard.point
    const safe = await world.wizardLanding(here)
    if (safe.x !== here.x || safe.y !== here.y) map.wizard.teleport(safe)
  }
}
