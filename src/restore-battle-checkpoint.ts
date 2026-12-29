import { invalidSave, whole, type BattleArena } from './campaign-codec.ts'
import { biomeFor } from './content/biomes.ts'
import { buildingCatalogs, type Garrison } from './content/buildings.ts'
import { settlementUnit } from './content/creatures.ts'
import { grounds, type Ground } from './content/ground.ts'
import { materialFor } from './content/materials.ts'
import { races, type Race } from './content/races.ts'
import { guardStrike, tuneStrike, unitCatalogs } from './content/units.ts'
import { fortGeometry, fortPoint, worldPoint, fortProfiles, initialFortOverlap, moatGeometry, overlaps, overlapsWater, type FortProfile, type Moat } from './fort.ts'
import { obstruction, tile, type Terrain } from './terrain.ts'
import {
  radius, recruitDoor, siteFootprint, siteSpec,
  type DefenderTuning, type GuardHome, type Level, type Point,
} from './world.ts'

type Area = Pick<Level, 'width' | 'height'>

export class UnavailableBattleArena extends Error {}

function invalid(field: string): never {
  return invalidSave(`The saved battlefield has invalid ${field}.`)
}

function list(value: unknown, min: number, max: number, field: string): readonly unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) invalid(field)
  return value
}

const tuple = (value: unknown, size: number, field: string) => list(value, size, size, field)

function integer(value: unknown, min: number, max: number, field: string): number {
  if (!whole(value, min, max)) invalid(field)
  return value
}

function positive(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > Number.MAX_SAFE_INTEGER) invalid(field)
  return value
}

function point(x: unknown, y: unknown, { width, height }: Area, margin: number, field: string): Point {
  if (typeof x !== 'number' || typeof y !== 'number'
    || !(Math.abs(x) <= width / 2 + margin && Math.abs(y) <= height / 2 + margin)) invalid(field)
  return { x, y }
}

function catalogReference<T>(value: unknown, resolve: (id: number) => T, field: string): T {
  const id = integer(value, 1, Number.MAX_SAFE_INTEGER, field)
  try {
    return resolve(id)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return invalid(field)
  }
}

function readGarrison(value: unknown): Garrison | undefined {
  if (value === null) return
  const field = 'garrison settings'
  const [shots, reload, distance] = tuple(value, 3, field)
  const range = positive(distance, field)
  if (range > 2048) invalid(field)
  return { shots: integer(shots, 1, 1024, field), reloadTicks: integer(reload, 1, 1_000_000, field), range }
}

function readCells(value: unknown, count: number): Ground[] {
  const runs = list(value, 2, count * 2, 'terrain runs')
  if (runs.length % 2) invalid('terrain runs')
  const cells = new Array<Ground>(count)
  let start = 0
  for (let i = 0; i < runs.length; i += 2) {
    const id = runs[i]
    if (typeof id !== 'number' || !Object.hasOwn(grounds, id)) invalid('ground ID')
    const length = integer(runs[i + 1], 1, count - start, 'terrain run length')
    cells.fill(id as Ground, start, start + length)
    start += length
  }
  if (start !== count) invalid('terrain cell count')
  return cells
}

function readPoints(value: unknown, area: Area, max: number, margin: number, field: string): Point[] {
  const coordinates = list(value, 0, max * 2, field)
  if (coordinates.length % 2) invalid(field)
  const points: Point[] = []
  for (let i = 0; i < coordinates.length; i += 2) {
    points.push(point(coordinates[i], coordinates[i + 1], area, margin, field))
  }
  return points
}

function readTerrain(value: unknown, area: Area): Terrain {
  const [runs, road, localPaths, fields] = tuple(value, 4, 'terrain')
  const count = (area.width / tile) * (area.height / tile)
  const cells = readCells(runs, count)
  // Approach roads extend 256 units beyond the battlefield and into the scenery.
  const trail = readPoints(road, area, count * 4, 256 + 1e-6, 'road coordinates')
  const paths = localPaths === null ? undefined : readPoints(localPaths, area, count * 4, 0, 'path coordinates')
  const plots = fields === null ? undefined : Array.from(list(fields, 0, 64, 'plots'), value => {
    const [x, y, w, h] = tuple(value, 4, 'plot')
    const { x: px, y: py } = point(x, y, area, 0, 'plot coordinates')
    const width = positive(w, 'plot width'), height = positive(h, 'plot height')
    if (Math.abs(px) + width / 2 > area.width / 2 || Math.abs(py) + height / 2 > area.height / 2) invalid('plot bounds')
    return { x: px, y: py, width, height }
  })
  return { cells, trail, ...(paths && { paths }), ...(plots && { plots }) }
}

const readMaterial = (value: unknown) => catalogReference(value, materialFor, 'material ID').id

function readSite(value: unknown, race: Race, area: Area) {
  const row = list(value, 6, 8, 'structure')
  if (row.length === 7) invalid('structure')
  const [x, y, buildingId, material, maxHp, garrison, radius, height] = row
  const spec = typeof buildingId === 'number' ? buildingCatalogs[race].byId.get(buildingId) : undefined
  if (!spec || !('radius' in spec)) invalid('structure ID for the defending faction')
  const footprint = row.length === 8 ? {
    radius: positive(radius, 'structure radius'), height: positive(height, 'structure height'),
  } : undefined
  return { spec, site: { ...point(x, y, area, -(footprint ?? spec).radius, 'structure coordinates'), buildingId: spec.contentId,
    material: readMaterial(material), maxHp: positive(maxHp, 'structure health'), garrison: readGarrison(garrison),
    ...(footprint && { footprint }) } }
}

function readFort(value: unknown, race: Race, area: Area, buildings: Level['buildings']): NonNullable<Level['fort']> {
  const [host, moat, x, y, hp, wallId, gateId, wallMaterial, gateMaterial, garrison, sections, profileId] = tuple(value, 12, 'fort')
  if (typeof profileId !== 'number' || !Object.hasOwn(fortProfiles, profileId)) invalid('fort geometry profile')
  const profile = profileId as FortProfile
  const geometry = fortProfiles[profile]
  const { span, extent, thickness } = geometry
  const keep = integer(host, 0, buildings.length - 1, 'fort host')
  const center = buildings[keep]
  point(center.x, center.y, area, -extent - thickness / 2, 'fort bounds')
  if (moat !== null && moat !== 'full' && moat !== 'left' && moat !== 'right') invalid('moat')
  const gate = point(x, y, area, -span / 2, 'gate coordinates')
  const { byId } = buildingCatalogs[race]
  const wallSpec = typeof wallId === 'number' ? byId.get(wallId) : undefined
  const gateSpec = typeof gateId === 'number' ? byId.get(gateId) : undefined
  if (wallSpec?.art !== 'rampart' || gateSpec?.art !== 'gate') invalid('fortification IDs for the defending faction')
  const placed = new Set<string>()
  const walls = Array.from(list(sections, 1, 128, 'wall sections'), value => {
    const [x, y, vertical] = tuple(value, 3, 'wall section')
    if (typeof vertical !== 'boolean') invalid('wall orientation')
    const footprint = { width: area.width - (vertical ? thickness : span), height: area.height - (vertical ? span : thickness) }
    const wall = { ...point(x, y, footprint, 0, 'wall coordinates'), vertical }
    const key = `${wall.x},${wall.y},${vertical}`
    const local = fortPoint(center, wall.x, wall.y, geometry)
    const across = vertical ? local.x - center.x : local.y - center.y
    const along = vertical ? local.y - center.y : local.x - center.x
    if (Math.abs(across) !== extent || Math.abs(along) > extent - span / 2
      || placed.has(key) || overlaps(wall, gate.x, gate.y, radius, geometry)) invalid('wall sections or gate opening')
    placed.add(key)
    return wall
  })
  const opening = fortPoint(center, gate.x, gate.y, geometry)
  const vertical = geometry.diagonal && opening.x - center.x === extent
  if ((vertical ? opening.x - center.x : opening.y - center.y) !== extent
    || Math.abs(vertical ? opening.y - center.y : opening.x - center.x) > extent - span / 2
    || !walls.some(wall => {
      const p = fortPoint(center, wall.x, wall.y, geometry)
      return wall.vertical === vertical && (vertical ? p.x === opening.x && Math.abs(p.y - opening.y) <= 2 * span
        : p.y === opening.y && Math.abs(p.x - opening.x) <= 2 * span)
    })) {
    invalid('gate position')
  }
  const fort: NonNullable<Level['fort']> = {
    keep, profile, ...(moat !== null && { moat }), gate, walls, maxHp: positive(hp, 'fort health'),
    buildingIds: { rampart: wallSpec.contentId, gate: gateSpec.contentId },
    materials: { rampart: readMaterial(wallMaterial), gate: readMaterial(gateMaterial) },
    garrison: readGarrison(garrison),
  }
  const bank = moatGeometry(fort, center)
  if (bank && [bank.deck, ...bank.water].some(({ left, top, right, bottom }) =>
    left > right || top > bottom || [left, right].some(x => [top, bottom].some(y => {
      const p = worldPoint(center, x, y, geometry)
      return Math.abs(p.x) > area.width / 2 || Math.abs(p.y) > area.height / 2
    })))) invalid('moat bounds')
  if (bank && overlapsWater(bank, gate.x, bank.bridge.bottom, radius)) invalid('moat bridge clearance')
  return fort
}

function readTuning(value: unknown, version: BattleArena['version']): DefenderTuning | undefined {
  if (value === null) return
  const [health, damage, area] = tuple(value, 3, 'defender tuning')
  const areaRadius = version === 2 && area === null ? null : positive(area, 'strike radius')
  if (areaRadius !== null && areaRadius > 2048) invalid('strike radius')
  return { maxHp: positive(health, 'defender health'), damage: positive(damage, 'strike damage'), areaRadius }
}

type RecordedGuard = { reserveFor: number | undefined, training: number } & (
  | { guard: GuardHome } | { retired: number }
)

function readGuard(value: unknown, level: Level, moat: Moat | undefined, version: BattleArena['version']): RecordedGuard {
  const [x, y, id, producer, route, stats, ticks, size] = tuple(value, 8, 'defender')
  const { race, towers, buildings, fort } = level
  const { content } = unitCatalogs[race]
  const entry = typeof id === 'number' ? content.get(id) : undefined
  if (!entry) invalid('defender ID for the defending faction')
  const home = point(x, y, level, 0, 'defender coordinates')
  const tuning = readTuning(stats, version)
  const recordedSize = positive(size, 'defender footprint')
  const reserveFor = producer === null ? undefined : integer(producer, 0, towers.length - 1, 'recruit link')
  if (reserveFor === undefined ? ticks !== null : route !== null) invalid('recruit link')
  const training = reserveFor === undefined ? 0 : integer(ticks, 1, Number.MAX_SAFE_INTEGER, 'recruit training time')
  let patrol: GuardHome['patrol']
  if (route !== null) {
    const [ax, ay, bx, by] = tuple(route, 4, 'patrol')
    patrol = [point(ax, ay, level, 0, 'patrol point'), point(bx, by, level, 0, 'patrol point')]
  }

  function footprintIssue(size: number): string | undefined {
    function blocked(point: Point) {
      return (fort && initialFortOverlap(fort, moat, point, size))
        || obstruction(level, point.x, point.y, size)
    }
    if (blocked(home)) return 'defender footprint'
    if (patrol?.some(blocked)) return 'patrol footprint'
    if (reserveFor !== undefined) {
      const door = recruitDoor(race, towers[reserveFor], size)
      if (blocked(door)
        || [...buildings, ...towers].some((site, i) => i !== buildings.length + reserveFor
          && Math.hypot(site.x - door.x, site.y - door.y) < siteFootprint(site, siteSpec(level, i)).radius + size)) return 'recruit exit footprint'
    }
  }

  const recordedIssue = footprintIssue(recordedSize)
  if (recordedIssue) invalid(recordedIssue)
  const replacement = entry.status === 'retired' && entry.arenaReplacement !== undefined
    ? content.get(entry.arenaReplacement) : entry
  const spec = replacement?.status === 'active' ? replacement.unit : undefined
  const link = { reserveFor, training }
  if (!spec) {
    if (entry.status === 'retired') return { ...link, retired: entry.id }
    invalid('defender ID for the defending faction')
  }
  const creature = settlementUnit(race, spec.slot)
  const strike = tuning && guardStrike(creature.powers)
  const issue = entry.status === 'retired' && creature.body.radius !== recordedSize ? footprintIssue(creature.body.radius) : undefined
  if (issue || (tuning && (!strike || (strike.shape === 'forwardCircle' && tuning.areaRadius === null)))) {
    if (entry.status === 'retired') return { ...link, retired: entry.id }
    invalid(issue ?? 'defender strike tuning')
  }
  const guard: GuardHome = {
    ...home, ...(reserveFor !== undefined && { reserveFor }), ...(patrol && { patrol }), ...(tuning && { tuning }),
    creature: tuning && strike ? {
      ...creature, body: { ...creature.body, maxHp: tuning.maxHp, radius: recordedSize },
      powers: tuneStrike(creature.powers, strike, tuning.damage, tuning.areaRadius),
    } : { ...creature, body: { ...creature.body, radius: recordedSize } },
  }
  return { ...link, guard }
}

export function restoreBattleArena(arena: BattleArena): Level {
  const [battleSeed, version, difficulty, factionId, biomeId, w, h, keeps, outposts, fortification, posts, ground] =
    tuple(arena.level, 12, 'layout')
  const seed = integer(battleSeed, 0, 0xffffffff, 'seed')
  const number = integer(difficulty, 1, Number.MAX_SAFE_INTEGER, 'difficulty')
  const race = (Object.keys(races) as Race[]).find(race => races[race].contentId === factionId)
  if (!race) invalid('defending faction')
  const area = { width: integer(w, tile, 1536, 'width'), height: integer(h, tile, 1536, 'height') }
  if (area.width % tile || area.height % tile) invalid('grid dimensions')
  const buildings = Array.from(list(keeps, number === 1 && arena.col === 0 && arena.row === 0 ? 0 : 1, 32, 'strongholds'), value => {
    const { site, spec } = readSite(value, race, area)
    if (!('durability' in spec)) invalid('stronghold role')
    return site
  })
  const towers = Array.from(list(outposts, 0, 64, 'outposts'), value => {
    const { site, spec } = readSite(value, race, area)
    if (!('maxHp' in spec)) invalid('outpost role')
    return site
  })
  const fort = fortification === null ? undefined : readFort(fortification, race, area, buildings)
  const level: Level = {
    ...area, seed, version: integer(version, 1, Number.MAX_SAFE_INTEGER, 'generator version'), number, race,
    biome: catalogReference(biomeId, biomeFor, 'biome ID').id,
    buildings, towers, guards: [], ...(fort && { fort }), terrain: readTerrain(ground, area),
  }
  const moat = fort && moatGeometry(fort, buildings[fort.keep])
  const guards: GuardHome[] = []
  const reserveTicks = towers.map(() => 0)
  const retired = new Set<number>()
  for (const post of list(posts, 0, 128, 'defenders')) {
    const defender = readGuard(post, level, moat, arena.version)
    const { reserveFor, training } = defender
    if (reserveFor !== undefined) {
      if (reserveTicks[reserveFor]) invalid('duplicate recruit link')
      reserveTicks[reserveFor] = training
    }
    if ('guard' in defender) guards.push(defender.guard)
    else retired.add(defender.retired)
  }
  if (retired.size) {
    throw new UnavailableBattleArena(`The saved battlefield needs compatible ${race} defenders for retired IDs ${[...retired].join(', ')}.`)
  }
  if (!buildings.length && (!guards.length || towers.length || race !== 'humans'
    || guards.some(({ creature }) => !('id' in creature) || creature.id !== unitCatalogs.humans.opening.starter))) invalid('opening defenders')
  return { ...level, guards, reserveTicks }
}
