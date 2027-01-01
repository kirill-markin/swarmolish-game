import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import type { Race } from './content/races.ts'
import { armyUnit } from './content/units.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
import { townCapacity } from './generation/town.ts'
import type { Army } from './input/hotbar-layout.ts'
import type { KingdomControls } from './journal-controls.ts'
import { conversionTicks, kingdomAction, type KingdomAction, type KingdomState, type Town } from './kingdom.ts'
import { inWizardRange } from './wizard.ts'
import type { Level } from './world.ts'

type Context = {
  map: WorldMap
  owned: ReadonlyMap<number, Location>
  world: () => Kingdom
  army: () => Army
  progress: () => Pick<KingdomState, 'towns' | 'points' | 'tick' | 'conversionReady'> & { conquestRace?: Race }
  setConquestRace: (race: Race | undefined) => void
  govern: (town: Town) => Promise<void>
  begin: (action: KingdomAction) => Promise<boolean>
  end: () => void
  rebuild: (town: Town, level: Level, cost: number, ready: number) => Promise<void>
  save: () => Promise<void>
}

export function kingdomMagic(context: Context): KingdomControls {
  const { map, owned } = context

  function state(id: number) {
    const world = context.world()
    const army = context.army()
    const progress = context.progress()
    const town = progress.towns.find(town => town.id === id)
    const location = owned.get(id)
    const site = location && world.at(location.col, location.row)
    const nearby = new Set<number>()
    for (const point of owned.values()) {
      if (!world.scarred(point) && inWizardRange(map.wizard.point, point, army.abilities)) nearby.add(point.id)
    }
    const races = new Set(army.roster.map(slot => armyUnit(slot).race))
    return { ...progress, nearby, races: [...races], abilities: army.abilities, originalLevel: location?.difficulty,
      capacity: site && !world.scarred(site) ? townCapacity({ ...site, town }, army.abilities) : 0 }
  }

  return {
    state,
    rate: site => context.world().rate(site),
    setConquestRace: context.setConquestRace,
    focus(id) {
      const site = owned.get(id)
      if (!site) return
      map.jump(site)
      track('settlement_focused', { site: id })
    },
    async cast(action) {
      const { id } = action
      const site = owned.get(id)
      if (!site || !await context.begin(action)) return
      try {
        const world = context.world()
        const input = state(id)
        const cast = kingdomAction(action, input)
        if (!cast || !input.capacity) return
        const previous = input.towns.find(town => town.id === id)
        if (cast.kind === 'teleport') {
          map.wizard.teleport(await world.wizardLanding(site))
        } else if (cast.kind === 'capital' || cast.kind === 'ally') {
          await context.govern(cast.town)
        } else {
          const level = await world.rebuild(cast.town)
          const ready = input.abilities.has('instantTransfiguration') ? 0
            : cast.kind === 'convert' ? input.tick + conversionTicks : input.conversionReady
          await context.rebuild(cast.town, level, cast.cost, ready)
          map.rebuild(cast.town)
          map.wizard.teleport(await world.wizardLanding(map.wizard.point))
        }
        const town = cast.kind === 'teleport' ? previous! : cast.town
        const cost = cast.kind === 'teleport' ? 0 : cast.cost
        track('kingdom_action', { kind: cast.kind === 'raise' && !previous ? 'found' : cast.kind,
          site: id, faction: cast.kind === 'ally' ? town.ally! : town.race, level: town.level, cost, balance: input.points - cost })
        map.jump(site)
        await context.save()
      } finally {
        context.end()
      }
    },
  }
}
