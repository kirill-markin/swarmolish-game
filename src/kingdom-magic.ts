import { track } from './analytics.ts'
import type { WorldMap } from './campaign.ts'
import type { Race } from './content/races.ts'
import { armyUnit } from './content/units.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
import { townCapacity } from './generation/town.ts'
import type { Army } from './input/hotbar-layout.ts'
import type { KingdomControls } from './journal-controls.ts'
import { conversionTicks, kingdomAction, type KingdomAction, type KingdomState, type Town } from './kingdom.ts'
import { lazy } from './lazy.ts'
import { kingdomTitle, blockedConstruction } from './locale/en/kingdom.ts'
import { inWizardRange, magicRange } from './wizard.ts'
import type { Level } from './world.ts'

const castScreen = lazy(kingdomTitle, () => import('./town-cast.ts'))

const unlocked = (army: Army) => [...new Set(army.roster.map(slot => armyUnit(slot).race))]

type Context = {
  aim: KingdomControls['aim']
  pause: () => Promise<void>
  resume: (cast: boolean) => void
  map: WorldMap
  owned: ReadonlyMap<number, Location>
  notice: (message: string) => void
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

  let reach: { x: number, y: number, radius: number, size: number, scars: number, nearby: Set<number> } | undefined

  function inReach(world: Kingdom, army: Army) {
    const radius = magicRange(army.abilities)
    const { x, y } = map.wizard.point
    const scars = world.scars.length
    if (reach && reach.x === x && reach.y === y && reach.radius === radius
      && reach.size === owned.size && reach.scars === scars) return reach.nearby
    const nearby = new Set<number>()
    for (const point of owned.values()) {
      if (inWizardRange(map.wizard.point, point, army.abilities) && !world.scarred(point)) nearby.add(point.id)
    }
    reach = { x, y, radius, size: owned.size, scars, nearby }
    return nearby
  }

  function state(id: number) {
    const world = context.world()
    const army = context.army()
    const progress = context.progress()
    const town = progress.towns.find(town => town.id === id)
    const location = owned.get(id)
    const site = location && world.at(location.col, location.row)
    const nearby = inReach(world, army)
    return { ...progress, nearby, races: unlocked(army), abilities: army.abilities, originalLevel: location?.difficulty,
      capacity: site && !world.scarred(site) ? townCapacity({ ...site, town }, army.abilities) : 0 }
  }

  async function apply(site: Location, action: KingdomAction, screen: typeof import('./town-cast.ts')) {
    if (!await context.begin(action)) return false
    const { id } = site
    let fade: (() => void) | undefined
    try {
      const world = context.world()
      const input = state(id)
      const cast = kingdomAction(action, input)
      if (!cast) return false
      const previous = input.towns.find(town => town.id === id)
      const origin = map.wizard.point
      if (cast.kind === 'teleport') {
        map.wizard.teleport(await world.wizardLanding(site))
      } else if (cast.kind === 'capital' || cast.kind === 'ally') {
        await context.govern(cast.town)
      } else {
        const level = await world.rebuild(cast.town)
        if (!level) {
          context.notice(blockedConstruction(site.name))
          return false
        }
        fade = screen.settlementLight(site, cast.town.race)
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
      await context.save()
      if (cast.kind === 'teleport') {
        screen.kingdomEffect(map, origin, 'depart', town.race)
        screen.kingdomEffect(map, map.wizard.point, 'teleport', town.race)
      } else {
        screen.kingdomEffect(map, site, cast.kind === 'raise' && !previous?.level ? 'found' : cast.kind, town.race)
      }
      return true
    } finally {
      fade?.()
      context.end()
    }
  }

  return {
    state,
    rate: site => context.world().rate(site),
    aim: context.aim,
    focus(id) {
      const site = owned.get(id)
      if (!site) return
      map.jump(site)
      track('settlement_focused', { site: id })
    },
    async confirm(spell, id) {
      let committed = false
      try {
        const [screen] = await Promise.all([castScreen(), context.pause()])
        const army = context.army()
        if (!army.abilities.has(spell)) return
        if (spell === 'divineConquest') {
          const choice = await screen.conquestChoice(unlocked(army), context.progress().conquestRace)
          if (choice) {
            context.setConquestRace(choice.race)
            committed = true
          }
          return
        }
        if (id === undefined) return
        const site = owned.get(id)
        if (!site) return
        if (spell === 'raiseSettlement' && army.abilities.has('reconstruction')) await context.world().rate(site)
        const action = await screen.townChoice(spell, state(site.id), site, owned)
        if (action) committed = await apply(site, action, screen)
      } finally {
        context.resume(committed)
      }
    },
  }
}
