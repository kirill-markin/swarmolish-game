import { settlementUnit } from '../src/content/creatures.ts'
import { unit, unitCatalogs, type UnitCatalog } from '../src/content/units.ts'
import { latestLayout } from '../src/generation/campaign-base.ts'
import { firstBattle } from '../src/generation/opening-level.ts'
import { materializeWorld, planWorld } from '../src/generation/world-network.ts'
import { approachGround, worldDistrict } from '../src/generation/world-settlements.ts'
import { kingdomBonuses } from '../src/kingdom-army.ts'
import * as defenses from '../src/simulation/defenses.ts'
import { createBattleHorde } from '../src/simulation/battle-horde.ts'
import { createHorde, resolveCatalogBattle } from '../src/simulation/horde.ts'
import { nativeTerrain } from '../src/simulation/native-terrain.ts'
import { createStroke } from '../src/simulation/stroke.ts'
import { levelViewport, stepMs, troopSpacing, type Level, type Point } from '../src/world.ts'

const seed = 42
const plan = planWorld(seed, latestLayout)
const world = materializeWorld(plan)
const farm = world.sites.filter(site => site.id && site.kind === 'Farmstead')
  .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0]
const raid = firstBattle(seed, latestLayout)
const village = worldDistrict(world, world.sites[1])
const farmstead = worldDistrict(world, farm)
const second = Math.round(1000 / stepMs)

type Battle = ReturnType<typeof createHorde>

function draw(battle: Battle, x: number, y: number, count: number) {
  const stroke = createStroke(battle.spawn)
  stroke.sample({ type: 'down', x, y })
  stroke.sample({ type: 'up', x, y: y + (count - 1) * troopSpacing })
}

function result(battle: Battle) {
  const { tick, count, casualties } = battle.snapshot(undefined)
  return { outcome: battle.cleared ? 'captured' : count ? 'timeout' : 'repelled',
    seconds: +(tick * stepMs / 1000).toFixed(1), survivors: count, casualties }
}

function encounter(arena: Level, origin: Point, catalog: UnitCatalog) {
  const input = resolveCatalogBattle(arena, catalog, catalog.order.map(spec => spec.slot))
  const { biomeAt } = nativeTerrain({ seed, footprints: [] })
  const summons = { tick: 0, changes: new Map(), ready: {}, reserved: {}, deployed: {}, castAt: {}, biomeAt }
  return { battle: createBattleHorde(input, 1, defenses, summons, origin), summons }
}

function attack(level: Level, interval: number, fronts: readonly number[]) {
  const opening = level === raid
  const arena = opening ? { ...level, roaming: true } : level
  const origin = opening ? plan.capital : level === farmstead ? farm : world.sites[1]
  const { battle, summons } = encounter(arena, origin, unitCatalogs.demons)
  if (opening) {
    draw(battle, 0, -90, 20)
    battle.expand(approachGround(world, plan.capital, raid))
    battle.raid(defenses, levelViewport(1728, 997, raid))
  }
  let wave = 0
  for (let tick = 0; tick < 90 * second && !battle.cleared; tick++) {
    summons.tick = tick
    if ((!opening || tick > 0) && tick % (interval * second) === 0) draw(battle, fronts[wave++ % fronts.length], -90, 20)
    battle.advance()
  }
  return result(battle)
}

const assaults = [
  ['Opening raid', raid, [90]],
  ['Village from east', village, [210]],
  ['Village from both sides', village, [210, -332]],
  ['Nearest farmstead', farmstead, [210]],
] as const
console.log('Seed', seed, '• 20 Imps per stroke, no spells or upgrades')
console.table([4, 8].flatMap(interval => assaults.map(([site, level, fronts]) =>
  ({ site, interval, ...attack(level, interval, fronts) }))))

console.log('Two packed ranks of Imps against a single armored guard on Grassland')
console.table([settlementUnit('humans', unit.infantry), settlementUnit('demons', unit.infantry)].map(creature => {
  const battle = createHorde({ ...raid, race: creature.race, number: 2, terrain: undefined,
    guards: [{ x: 0, y: 0, creature }] }, 1, unitCatalogs.demons)
  draw(battle, 80, -42, 10)
  draw(battle, 90, -42, 10)
  for (let tick = 0; tick < 60 * second && battle.count && !battle.cleared; tick++) battle.advance()
  return { guard: creature.name, ...result(battle) }
}))

// Keep the expensive siege optional. Isolate combat from wizard travel and reinforcement range.
if (process.argv.includes('--siege')) {
  const city = world.sites.find(s => s.kind === 'Metropolis' && !s.giant && s.race === 'demons')!
  const level = worldDistrict(world, city)
  const bonuses = kingdomBonuses([{ id: 1, race: 'humans', level: 8 }])
  const { battle, summons } = encounter({ ...level, bonuses }, city, unitCatalogs.humans)
  const formation = [unit.engineer, unit.flier, unit.fast, unit.archer, unit.infantry, unit.infantry]
  console.log('Metropolis', city.id, '• level 8 Human settlement, mixed waves, no spells or training')
  const interval = 15 * second
  for (let tick = 0; tick < 310 * second && !battle.cleared; tick++) {
    summons.tick = tick
    if (tick % interval === 0 && battle.count < 150) {
      const side = (tick / interval) % 2 ? 1 : -1
      for (let j = 0; j < 30; j++) {
        battle.select(formation[j % formation.length])
        const x = side * (level.width / 2 - 85 - (j % 2) * 37)
        battle.spawn({ x, y: (Math.floor(j / 2) - 7) * 33, automatic: 'flank' })
      }
    }
    battle.advance()
    if (tick % (30 * second) === 0) {
      const { hp, casualties } = battle.snapshot(undefined)
      console.log(tick / second, 's • structures left', hp.filter(value => value > 0).length, '• casualties', casualties)
    }
  }
  console.log(result(battle))
}
