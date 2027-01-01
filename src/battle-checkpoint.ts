import { arenaVersion, invalidSave, compactArenaLimits, type BattleArena, type CampaignProgress } from './campaign-codec.ts'
import type { Garrison } from './content/buildings.ts'
import { faction } from './content/creatures.ts'
import type { Ground } from './content/ground.ts'
import { races, type Race } from './content/races.ts'
import { unitCatalogs } from './content/units.ts'
import { originalFortProfile, outworks, type CityWall } from './fort.ts'
import type { Terrain } from './terrain.ts'
import { fortMaterial, fortSpec, producerAt, siteFootprint, siteMaterial, siteSpec, type GuardHome, type Level, type Point } from './world.ts'

type CheckpointCampaign = Pick<CampaignProgress, 'seed' | 'layout' | 'battle'>

function writeGarrison(garrison: Garrison | undefined) {
  return garrison ? [garrison.shots, garrison.reloadTicks, garrison.range] : null
}

function cellRuns(cells: readonly Ground[]): number[] {
  const runs: number[] = []
  for (const cell of cells) {
    if (runs.at(-2) === cell) runs[runs.length - 1]++
    else runs.push(cell, 1)
  }
  return runs
}

function writePoints(points: readonly Point[]): number[] {
  const coordinates: number[] = []
  for (const { x, y } of points) coordinates.push(x, y)
  return coordinates
}

function writeTerrain(terrain: Terrain) {
  const { cells, trail, paths, plots } = terrain
  return [cellRuns(cells), writePoints(trail), paths ? writePoints(paths) : null,
    plots?.map(({ x, y, width, height }) => [x, y, width, height]) ?? null]
}

function writeFort(race: Race, fort: NonNullable<Level['fort']>) {
  const rampart = fortSpec(race, fort, 'rampart')
  const garrison = fort.buildingIds !== undefined && !Object.hasOwn(fort, 'garrison') ? rampart.garrison : fort.garrison
  return [
    fort.keep, fort.moat ?? null, fort.gate.x, fort.gate.y, fort.maxHp,
    rampart.contentId, fortSpec(race, fort, 'gate').contentId,
    fortMaterial(race, fort, 'rampart'), fortMaterial(race, fort, 'gate'),
    writeGarrison(garrison),
    fort.walls.map(({ x, y, vertical }) => [x, y, vertical]), fort.profile ?? originalFortProfile,
  ]
}

function writePerimeter(wall: CityWall) {
  return [wall.center.x, wall.center.y, wall.columns, wall.rows, wall.material,
    wall.maxHp, wall.gateMaxHp, [...wall.gates], [...wall.posts]]
}

function writeGuard(level: Level, { x, y, creature, reserveFor, patrol, tuning }: GuardHome) {
  const { race, reserveTicks } = level
  if (!('id' in creature) || creature.race !== race || creature.faction !== faction.enemy) invalidSave('Cannot record a creature from outside the defending faction.')
  const spec = unitCatalogs[race].bySlot.get(creature.id)
  if (!spec) invalidSave('Cannot record a defender without its faction catalog ID.')
  const ticks = reserveFor === undefined ? null
    : reserveTicks?.[reserveFor] ?? producerAt(level, reserveFor).recruit?.ticks
  if (reserveFor !== undefined && !ticks) invalidSave('Cannot record a reserve without its training time.')
  return [x, y, spec.contentId, reserveFor ?? null, patrol ? writePoints(patrol) : null,
    tuning ? [tuning.maxHp, tuning.damage, tuning.areaRadius] : null, ticks, creature.body.radius]
}

export function recordBattleArena({ seed, layout, battle }: CheckpointCampaign, level: Level): BattleArena {
  if (!battle || !level.terrain) invalidSave('Cannot record a battlefield without an active settlement and terrain.')
  const { buildings, towers, fort, cityWall, guards, race, terrain } = level
  const sites = [...buildings, ...towers].map((site, i) => {
    const { x, y, maxHp } = site
    const spec = siteSpec(level, i)
    const garrison = site.buildingId !== undefined && !Object.hasOwn(site, 'garrison') ? spec.garrison : site.garrison
    const { radius, height } = siteFootprint(site, spec)
    return [x, y, spec.contentId, siteMaterial(level, i), maxHp, writeGarrison(garrison), radius, height]
  })
  const data: unknown[] = [
    level.seed, level.version, level.number, races[race].contentId, level.biome, level.width, level.height,
    sites.slice(0, buildings.length), sites.slice(buildings.length), fort ? writeFort(race, fort) : null,
    guards.map(guard => writeGuard(level, guard)), writeTerrain(terrain.world?.checkpoint ?? terrain),
  ]
  const limits = compactArenaLimits
  const extended = cityWall !== undefined || terrain.streets !== undefined || (terrain.plots?.length ?? 0) > limits.plots
    || level.width > limits.side || level.height > limits.side || buildings.length > limits.keeps
    || towers.length > limits.towers || guards.length > limits.guards
  const current = cityWall?.profile === 3
  const shaped = current || cityWall?.cuts || cityWall?.ward
  const ward = cityWall?.ward
  if (extended) {
    data.push(cityWall ? [
      ...writePerimeter(cityWall), writeGarrison(cityWall.garrison),
      ...(shaped ? [cityWall.cuts ?? null, ward ? [ward.split, ward.gates, ward.material, ward.maxHp] : null] : []),
      ...(current ? [!!cityWall.cliff] : []),
      ...(cityWall.expansion ? [cityWall.expansion] : []),
      ...(cityWall.growthSide === undefined ? [] : [cityWall.growthSide]),
    ] : null, terrain.streets?.map(({ a, b, radius, kind, surface }) => [a.x, a.y, b.x, b.y, radius, kind, surface]) ?? null)
  }
  const version = cityWall?.winding ? 10 : cityWall?.growthSide !== undefined ? 9 : cityWall?.expansion ? 8
    : cityWall?.bastion ? 7 : current ? 6 : cityWall?.cliff ? 5 : shaped ? 4 : extended ? 3 : guards.some(({ tuning }) => tuning?.areaRadius === null) ? 2 : 1
  const forts = outworks(cityWall).map(wall => [...writePerimeter(wall), [...wall.cuts]])
  if (forts.length) data.push(forts.length === 1 ? [version, ...forts[0]] : forts)
  return { version: forts.length > 1 ? arenaVersion : forts.length ? 11 : version, campaignSeed: seed, layout, col: battle.col, row: battle.row, level: data }
}
