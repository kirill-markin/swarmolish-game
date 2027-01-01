import { settlementMoat } from './city-moat.ts'
import { invalidSave, compactArenaLimits, whole, type BattleArena } from './campaign-codec.ts'
import { isGrandMetropolis, keepCenter, faceLength, perimeterGeometry, citySectionCount, sideStart, wardGate, wardCount, wardSections, wardWidth, citySections, crossesCityWall, insideCity, cityClearance, type CitySection } from './city-wall.ts'
import { biomeFor } from './content/biomes.ts'
import { buildingCatalogs, type Garrison } from './content/buildings.ts'
import { settlementUnit } from './content/creatures.ts'
import { ground, grounds, type Ground } from './content/ground.ts'
import { materialFor } from './content/materials.ts'
import { races, type Race } from './content/races.ts'
import { guardStrike, tuneStrike, unitCatalogs } from './content/units.ts'
import { fortGeometry, fortPoint, worldPoint, fortProfiles, initialFortOverlap, moatGeometry, overlaps, crossesWater, type CityWall, type FortProfile, type Moat, type Outwork } from './fort.ts'
import { fortifiedGiantCapacity, fortifiedRegionalCapacity, giantCapacity, giantSide, metropolisCapacity, metropolisSize, regionalCapacity } from './generation/settlement-size.ts'
import { sanctumRadius } from './generation/settlement-squares.ts'
import { cellAt, obstruction, tile, type Street, type Terrain } from './terrain.ts'
import {
  maxPatrolPoints, radius, producerAt, producerDoor, producerSite, siteFootprint, siteSpec,
  type DefenderTuning, type GuardHome, type Level, type Point,
} from './world.ts'

type Area = Pick<Level, 'width' | 'height'>
const cityLimits = { side: 3072, keeps: 256, towers: 256, guards: 512, plots: 1024 }
const metropolis = metropolisSize(6)
const metropolisLimits = [
  { layout: 11, side: 2 * metropolis.reserve, capacity: fortifiedRegionalCapacity, guardians: 1 },
  { layout: 11, side: giantSide, capacity: fortifiedGiantCapacity, guardians: 2 },
  { layout: 10, side: 2 * metropolis.reserve, capacity: regionalCapacity, guardians: 1 },
  { layout: 6, side: 2 * metropolis.reserve, capacity: metropolisCapacity, guardians: 1 },
  { layout: 10, side: giantSide, capacity: giantCapacity, guardians: 2 },
]

function expandedMetropolis(area: Area) {
  return metropolisLimits.some(({ side }) => area.width === side && area.height === side)
}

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

function readStreets(value: unknown, area: Area): Street[] {
  return Array.from(list(value, 0, 2048, 'streets'), segment => {
    const [x, y, endX, endY, halfWidth, kind, surface] = tuple(segment, 7, 'street')
    const a = point(x, y, area, 0, 'street start')
    const b = point(endX, endY, area, 0, 'street end')
    const radius = positive(halfWidth, 'street radius')
    const plaza = radius === sanctumRadius && kind === 'main' && surface === 'paving' && expandedMetropolis(area)
    if ((radius > 64 && !plaza) || (a.x === b.x && a.y === b.y)) invalid('street dimensions')
    if (kind !== 'main' && kind !== 'secondary' && kind !== 'lane') invalid('street hierarchy')
    if (surface !== 'trail' && surface !== 'dirt' && surface !== 'gravel' && surface !== 'paving') invalid('street surface')
    return { a, b, radius, kind, surface }
  })
}

function readTerrain(value: unknown, area: Area, maxPlots: number, streets: unknown): Terrain {
  const [runs, road, localPaths, fields] = tuple(value, 4, 'terrain')
  const count = (area.width / tile) * (area.height / tile)
  const cells = readCells(runs, count)
  // Approach roads extend 256 units beyond the battlefield and into the scenery.
  const trail = readPoints(road, area, count * 4, 256 + 1e-6, 'road coordinates')
  const paths = localPaths === null ? undefined : readPoints(localPaths, area, count * 4, 0, 'path coordinates')
  const plots = fields === null ? undefined : Array.from(list(fields, 0, maxPlots, 'plots'), value => {
    const [x, y, w, h] = tuple(value, 4, 'plot')
    const { x: px, y: py } = point(x, y, area, 0, 'plot coordinates')
    const width = positive(w, 'plot width'), height = positive(h, 'plot height')
    if (Math.abs(px) + width / 2 > area.width / 2 || Math.abs(py) + height / 2 > area.height / 2) invalid('plot bounds')
    return { x: px, y: py, width, height }
  })
  return { cells, trail, ...(paths && { paths }), ...(plots && { plots }),
    ...(streets !== null && { streets: readStreets(streets, area) }) }
}

const readMaterial = (value: unknown) => catalogReference(value, materialFor, 'material ID').id

function readSite(value: unknown, race: Race, area: Area) {
  const [x, y, buildingId, material, maxHp, garrison, radius, height] = tuple(value, 8, 'structure')
  const spec = typeof buildingId === 'number' ? buildingCatalogs[race].byId.get(buildingId) : undefined
  if (!spec || !('radius' in spec)) invalid('structure ID for the defending faction')
  const footprint = {
    radius: positive(radius, 'structure radius'), height: positive(height, 'structure height'),
  }
  return { spec, site: { ...point(x, y, area, -footprint.radius, 'structure coordinates'), buildingId: spec.contentId,
    material: readMaterial(material), maxHp: positive(maxHp, 'structure health'), garrison: readGarrison(garrison),
    footprint } }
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
  if (moat !== null && moat !== 'tiered' && moat !== 'double' && moat !== 'full' && moat !== 'left' && moat !== 'right') invalid('moat')
  const gate = point(x, y, area, -span / 2, 'gate coordinates')
  const { byId } = buildingCatalogs[race]
  const wallSpec = typeof wallId === 'number' ? byId.get(wallId) : undefined
  const gateSpec = typeof gateId === 'number' ? byId.get(gateId) : undefined
  if (wallSpec?.art !== 'rampart' || gateSpec?.art !== 'gate') invalid('fortification IDs for the defending faction')
  // Fractional keep centers can round a projected module off its axis. Normalize
  // only the validation offsets, never the saved world coordinates.
  function offset(value: number) {
    const nearest = Math.round(value / (span / 2)) * (span / 2)
    return Math.abs(value - nearest) < 1e-9 ? nearest : value
  }
  function local(point: Point) {
    const p = fortPoint(center, point.x, point.y, geometry)
    return { x: offset(p.x - center.x), y: offset(p.y - center.y) }
  }
  const placed = new Set<string>()
  const walls = Array.from(list(sections, 1, 128, 'wall sections'), value => {
    const [x, y, vertical] = tuple(value, 3, 'wall section')
    if (typeof vertical !== 'boolean') invalid('wall orientation')
    const footprint = { width: area.width - (vertical ? thickness : span), height: area.height - (vertical ? span : thickness) }
    const wall = { ...point(x, y, footprint, 0, 'wall coordinates'), vertical }
    const p = local(wall)
    const key = `${p.x},${p.y},${vertical}`
    const across = vertical ? p.x : p.y
    const along = vertical ? p.y : p.x
    if (Math.abs(across) !== extent || Math.abs(along) > extent - span / 2
      || placed.has(key) || overlaps(wall, gate.x, gate.y, radius, geometry)) invalid('wall sections or gate opening')
    placed.add(key)
    return wall
  })
  const opening = local(gate)
  const vertical = geometry.diagonal && opening.x === extent
  if ((vertical ? opening.x : opening.y) !== extent
    || Math.abs(vertical ? opening.y : opening.x) > extent - span / 2
    || !walls.some(wall => {
      const p = local(wall)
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
  if (bank) {
    const end = bank.geometry.outerBank
    const exit = worldPoint(center, center.x + (vertical ? end : opening.x), center.y + (vertical ? opening.y : end), geometry)
    if (crossesWater(bank, gate.x, gate.y, exit.x, exit.y, radius)) invalid('moat bridge clearance')
  }
  return fort
}

function readCityWall(value: unknown, area: Area, version: BattleArena['version']): CityWall {
  const [x, y, cols, rows, material, hp, gateHp, entrances, sentries, archery, corners, inner, ridge, expansion, growthSide] = tuple(value, version >= 9 ? 15 : version === 8 ? 14 : version >= 6 ? 13 : version >= 4 ? 12 : 10, 'city wall')
  if (version >= 6 && typeof ridge !== 'boolean') invalid('cliff flag')
  const city = {
    center: point(x, y, area, 0, 'city center'),
    ...(version >= 6 && { profile: 3 as const }),
    columns: integer(cols, 3, 96, 'city columns'), rows: integer(rows, 3, 96, 'city rows'),
  }
  const { span, thickness, scaleY } = perimeterGeometry(city)
  const reach = (city.columns + city.rows) * span / 2 + thickness / 2
  if (Math.abs(city.center.x) + reach * 2 / 3 > area.width / 2
    || Math.abs(city.center.y) + reach / (2 * scaleY) > area.height / 2) invalid('city wall bounds')
  const cuts = corners == null ? undefined : tuple(corners, 4, 'city corners').map((n, i) => {
    const cut = integer(n, i % 2 ? version >= 7 ? -7 : -4 : 0, i % 2 ? 7 : 9, 'corner trim')
    if (cut < 0 && cut > -3) invalid('short recessed flank')
    if (!(i % 2) && cut % 3) invalid('horizontal wall length')
    return cut
  })
  if (cuts && cuts.some((n, i) => Math.abs(n) + Math.abs(cuts[(i + 1) % 4]) + 3 > (i % 2 ? city.rows : city.columns))) invalid('short city face')
  const cliff = version === 5 || ridge === true
  if (cliff && (city.columns !== 14 || city.rows !== 14 || cuts?.[0] !== 6 || inner != null)) invalid('cliff perimeter')
  const outline = { ...city, ...(cuts && { cuts }), ...(cliff && { cliff: true as const }) }
  const annex = version >= 9 ? integer(growthSide, 0, 3, 'growth side') : undefined
  if (annex !== undefined && (annex % 2 ? city.columns : city.rows) < Math.max(city.columns, city.rows)) invalid('metropolis orientation')
  function readWard() {
    if (inner == null) return
    const [split, doors, id, life] = tuple(inner, 4, 'inner ward')
    if (typeof split !== 'boolean' || Math.min(city.columns, city.rows) < 23 || (split && (city.columns % 2 || city.rows % 2))) invalid('ward dimensions')
    const length = (city.columns - wardWidth) / 2
    const size = split ? 6 : 4
    const seen = new Set<number>()
    const gates = tuple(doors, size, 'ward gates').map((value, i) => {
      const index = integer(value, 0, wardCount(annex) + 2 * length - 1, 'ward gate')
      if (i < 4) {
        const face = [0, 1, 2, 3].find(side => index === wardGate(split, side, -1, annex) || index === wardGate(split, side, 1, annex))
        if (face === undefined || seen.has(face)) invalid('ward gate placement')
        seen.add(face)
      } else if (index !== wardSections + (i - 3) * length - 4) invalid('district gate')
      return index
    })
    return { split, gates, material: readMaterial(id), maxHp: integer(life, 2, Number.MAX_SAFE_INTEGER, 'ward health') }
  }
  const ward = readWard()
  if (version === 4 && !cuts && !ward) invalid('missing wall design')
  const bastion = version >= 7
  if (version >= 8) {
    const expanded = version === 10 && expandedMetropolis(area)
    const validSize = expanded ? isGrandMetropolis(city) && Math.min(city.columns, city.rows) > metropolis.block[1] - metropolis.aspects
      : city.columns + city.rows === 82
    if (!validSize || !cuts) invalid('expanded city dimensions')
  }
  if (bastion && (cliff || !ward || ward.split || Math.min(city.columns, city.rows) < (version >= 8 ? 36 : 38))) invalid('metropolis walls')
  const design = { ...outline, ...(ward && { ward }), ...(bastion && { bastion: true as const }),
    ...(version >= 8 && { expansion: integer(expansion, 1, 255, 'city expansion') }),
    ...(annex !== undefined && { growthSide: annex }), ...(version >= 10 && { winding: true as const }) }
  const defenses = readDefenses(design, entrances, sentries, material, hp, gateHp)
  const garrison = readGarrison(archery)
  if (!!defenses.posts.length !== !!garrison) invalid('city garrison')
  return { ...design, ...defenses, ...(garrison && { garrison }) }
}

function readDefenses(design: Parameters<typeof sideStart>[0], entrances: unknown, sentries: unknown,
  material: unknown, hp: unknown, gateHp: unknown) {
  const occupied = new Set<number>()
  function slots(value: unknown, min: number, max: number, sections: number, field: string) {
    return Array.from(list(value, min, max, field), slot => {
      const index = integer(slot, 0, sections - 1, field)
      if (occupied.has(index)) invalid('duplicate city section')
      occupied.add(index)
      return index
    })
  }
  const count = design.cliff ? citySectionCount(design) : sideStart(design, 4)
  const gates = slots(entrances, 1, 16, count, 'city gates')
  for (const index of gates) {
    const side = [3, 2, 1, 0].find(i => sideStart(design, i) <= index)!
    const slot = index - sideStart(design, side)
    const length = faceLength(design, side)
    if (!slot || slot >= length - 1 || occupied.has(index + 1)) invalid('city gate spacing')
  }
  const spans = design.bastion ? citySectionCount(design) : count
  const posts = slots(sentries, 0, design.bastion ? spans : 32, spans, 'city defensive posts')
  const maxHp = positive(hp, 'city wall health'), gateMaxHp = positive(gateHp, 'city gate health')
  if (gateMaxHp >= maxHp) invalid('city gate health')
  return { material: readMaterial(material), maxHp, gateMaxHp, gates, posts }
}

function readOutwork(value: unknown, area: Area, city: CityWall, others: readonly Outwork[]): Outwork {
  const [x, y, cols, rows, material, hp, gateHp, gates, posts, corners] = tuple(value, 10, 'outwork')
  const center = point(x, y, area, 0, 'outwork center')
  if (!Number.isInteger(center.x) || !Number.isInteger(center.y) || insideCity(city, center.x, center.y, 0)) invalid('outwork center')
  const outline = {
    profile: 3 as const, center,
    columns: integer(cols, 5, 14, 'outwork columns'), rows: integer(rows, 5, 14, 'outwork rows'),
    cuts: tuple(corners, 4, 'outwork corners').map((n, i) => integer(n, 0, i % 2 ? 2 : 0, 'outwork trim')),
  }
  const outwork = { ...outline, ...readDefenses(outline, gates, posts, material, hp, gateHp) }
  if (outwork.gates.length > 2 || !outwork.posts.length) invalid('outwork defenses')
  if (others.some(other => other.material !== outwork.material)) invalid('outwork material')
  if (others.some(other => insideCity(outwork, other.center.x, other.center.y, 0))) invalid('outwork overlap')
  for (const section of citySections(outwork)) {
    point(section.x, section.y, area, -24, 'outwork bounds')
    if (cityClearance(city, section.x, section.y) > -24
      || others.some(other => cityClearance(other, section.x, section.y) > -24)) invalid('outwork separation')
  }
  return outwork
}

function readFortifiedCity(perimeter: unknown, detached: unknown, area: Area, version: BattleArena['version']): CityWall {
  if (version === 11) {
    const [base, ...wall] = tuple(detached, 11, 'outwork')
    if (base !== 6 && base !== 10) invalid('outwork city version')
    const city = readCityWall(perimeter, area, base)
    if (!city.garrison || city.cliff) invalid('outwork city')
    return { ...city, outwork: readOutwork(wall, area, city, []) }
  }
  const city = readCityWall(perimeter, area, 10)
  if (!city.garrison) invalid('outwork city')
  const forts: Outwork[] = []
  for (const wall of list(detached, 2, 4, 'outworks')) forts.push(readOutwork(wall, area, city, forts))
  const [outwork, ...additionalOutworks] = forts
  return { ...city, outwork, additionalOutworks }
}

function validateCity(level: Level, city: CityWall, sections: readonly CitySection[], moat: Moat | undefined) {
  const { buildings, towers, fort } = level
  if (!buildings.length) invalid('city without a stronghold')
  if (city.cliff) {
    // The full north seam must be impassable even to the smallest ground unit.
    const seam = (city.rows - city.cuts![0]) * perimeterGeometry(city).stepY
    for (let x = -144 + tile / 2; x < 144; x += tile) {
      const i = cellAt(level, city.center.x + x, city.center.y - seam - tile / 2)
      if (level.terrain!.cells[i] !== ground.mountain) invalid('unprotected cliff perimeter')
    }
  }
  if (fort) {
    const geometry = fortGeometry(fort)
    const center = buildings[fort.keep]
    if (city.growthSide !== undefined) {
      const expected = keepCenter(city)
      if (center.x !== expected.x || center.y !== expected.y) invalid('metropolis keep position')
    }
    const reach = moat?.geometry.outerBank ?? geometry.extent + geometry.thickness / 2
    for (const dx of [-reach, reach]) {
      for (const dy of [-reach, reach]) {
        const p = worldPoint(center, center.x + dx, center.y + dy, geometry)
        if (!insideCity(city, p.x, p.y, 0)) invalid('inner fort bounds')
      }
    }
  }
  for (const [i, site] of [...buildings, ...towers].entries()) {
    const { radius } = siteFootprint(site, siteSpec(level, i))
    if (crossesCityWall(sections, site, site, radius)) invalid('structure on city wall')
    if (moat?.belt && crossesWater(moat, site.x, site.y, site.x, site.y, radius)) invalid('structure on moat')
  }
}

function readTuning(value: unknown, version: BattleArena['version']): DefenderTuning | undefined {
  if (value === null) return
  const [health, damage, area] = tuple(value, 3, 'defender tuning')
  const areaRadius = version >= 2 && area === null ? null : positive(area, 'strike radius')
  if (areaRadius !== null && areaRadius > 2048) invalid('strike radius')
  return { maxHp: positive(health, 'defender health'), damage: positive(damage, 'strike damage'), areaRadius }
}

type RecordedGuard = { reserveFor: number | undefined, training: number, guard: GuardHome }

function readGuard(value: unknown, level: Level, moat: Moat | undefined, walls: readonly CitySection[], version: BattleArena['version']): RecordedGuard {
  const [x, y, id, producer, route, stats, ticks, size] = tuple(value, 8, 'defender')
  const { race, towers, buildings, fort } = level
  const { content } = unitCatalogs[race]
  const entry = typeof id === 'number' ? content.get(id) : undefined
  if (entry?.status !== 'active') invalid('defender ID for the defending faction')
  const home = point(x, y, level, 0, 'defender coordinates')
  const tuning = readTuning(stats, version)
  const recordedSize = positive(size, 'defender footprint')
  const reserveFor = producer === null ? undefined : integer(producer, 0, towers.length + buildings.length - 1, 'recruit link')
  if (reserveFor === undefined ? ticks !== null : route !== null || !producerAt(level, reserveFor).recruit) invalid('recruit link')
  const training = reserveFor === undefined ? 0 : integer(ticks, 1, Number.MAX_SAFE_INTEGER, 'recruit training time')
  let patrol: GuardHome['patrol']
  if (route !== null) {
    const [first, second, ...rest] = readPoints(route, level, maxPatrolPoints, 0, 'patrol')
    if (!second) invalid('patrol')
    patrol = [first, second, ...rest]
  }

  function footprintIssue(size: number): string | undefined {
    function blocked(point: Point) {
      return (fort && initialFortOverlap(fort, moat, point, size))
        || crossesCityWall(walls, point, point, size)
        || obstruction(level, point.x, point.y, size)
    }
    if (blocked(home)) return 'defender footprint'
    if (patrol?.some(blocked)) return 'patrol footprint'
    if (reserveFor !== undefined) {
      const door = producerDoor(level, reserveFor, size)
      const source = producerSite(level, reserveFor)
      if (blocked(door)
        || [...buildings, ...towers].some((site, i) => site !== source
          && Math.hypot(site.x - door.x, site.y - door.y) < siteFootprint(site, siteSpec(level, i)).radius + size)) return 'recruit exit footprint'
    }
  }

  const recordedIssue = footprintIssue(recordedSize)
  if (recordedIssue) invalid(recordedIssue)
  const creature = settlementUnit(race, entry.unit.slot)
  const strike = tuning && guardStrike(creature.powers)
  if (tuning && (!strike || (strike.shape === 'forwardCircle' && tuning.areaRadius === null))) invalid('defender strike tuning')
  const guard: GuardHome = {
    ...home, ...(reserveFor !== undefined && { reserveFor }), ...(patrol && { patrol }), ...(tuning && { tuning }),
    creature: tuning && strike ? {
      ...creature, body: { ...creature.body, maxHp: tuning.maxHp, radius: recordedSize },
      powers: tuneStrike(creature.powers, strike, tuning.damage, tuning.areaRadius),
    } : { ...creature, body: { ...creature.body, radius: recordedSize } },
  }
  return { reserveFor, training, guard }
}

export function restoreBattleArena(arena: BattleArena): Level {
  const extended = arena.version >= 3
  const [battleSeed, version, difficulty, factionId, biomeId, w, h, keeps, outposts, fortification, posts, ground, perimeter, streets, detached] =
    tuple(arena.level, arena.version >= 11 ? 15 : extended ? 14 : 12, 'layout')
  const grand = arena.version >= 10 && metropolisLimits.find(({ layout, side }) => arena.layout >= layout && w === side && h === side)
  if (arena.version === 12 && (!grand || grand.layout < 11)) invalid('outwork layout')
  const limits = grand ? { ...cityLimits, side: grand.side, keeps: grand.capacity, towers: grand.capacity }
    : extended ? cityLimits : compactArenaLimits
  const seed = integer(battleSeed, 0, 0xffffffff, 'seed')
  const number = integer(difficulty, 1, Number.MAX_SAFE_INTEGER, 'difficulty')
  const race = (Object.keys(races) as Race[]).find(race => races[race].contentId === factionId)
  if (!race) invalid('defending faction')
  const area = { width: integer(w, tile, limits.side, 'width'), height: integer(h, tile, limits.side, 'height') }
  if (area.width % tile || area.height % tile) invalid('grid dimensions')
  const buildings = Array.from(list(keeps, number === 1 && arena.col === 0 && arena.row === 0 ? 0 : 1, limits.keeps, 'strongholds'), value => {
    const { site, spec } = readSite(value, race, area)
    if (!('durability' in spec)) invalid('stronghold role')
    return site
  })
  const towers = Array.from(list(outposts, 0, limits.towers, 'outposts'), value => {
    const { site, spec } = readSite(value, race, area)
    if (!('maxHp' in spec)) invalid('outpost role')
    return site
  })
  const fort = fortification === null ? undefined : readFort(fortification, race, area, buildings)
  const cityWall = arena.version >= 11 ? readFortifiedCity(perimeter, detached, area, arena.version)
    : extended && perimeter !== null ? readCityWall(perimeter, area, arena.version) : undefined
  if (grand && (!cityWall?.bastion || buildings.length + towers.length > grand.capacity)) invalid('metropolis size')
  const level: Level = {
    ...area, seed, version: integer(version, 1, Number.MAX_SAFE_INTEGER, 'generator version'), number, race,
    biome: catalogReference(biomeId, biomeFor, 'biome ID').id,
    buildings, towers, guards: [], ...(fort && { fort }), ...(cityWall && { cityWall }),
    terrain: readTerrain(ground, area, limits.plots, extended ? streets : null),
  }
  const sections = cityWall ? citySections(cityWall) : []
  if (arena.version === 5 && !cityWall?.cliff) invalid('missing cliff')
  if (arena.version >= 6 && !cityWall) invalid('missing city')
  if (fort?.moat === 'tiered' && !cityWall?.expansion) invalid('tiered moat')
  if (fort?.moat === 'double' && arena.version !== 7) invalid('double moat')
  if (cityWall?.bastion && (!fort || fort.profile !== 3 || sections.some(w => w.gate && w.post))) invalid('metropolis defenses')
  const moat = fort && settlementMoat(fort, buildings[fort.keep], cityWall)
  if (cityWall) validateCity(level, cityWall, sections, moat)
  const guards: GuardHome[] = []
  const keepRecruits = buildings.some((_, index) => producerAt(level, towers.length + index).recruit)
  const reserveTicks = new Array<number>(towers.length + (keepRecruits ? buildings.length : 0)).fill(0)
  for (const post of list(posts, 0, limits.guards, 'defenders')) {
    const defender = readGuard(post, level, moat, sections, arena.version)
    const { reserveFor, training } = defender
    if (reserveFor !== undefined) {
      if (reserveTicks[reserveFor]) invalid('duplicate recruit link')
      reserveTicks[reserveFor] = training
    }
    guards.push(defender.guard)
  }
  if (grand && guards.filter(g => g.creature.art === 'legendary').length > grand.guardians) invalid('guardian count')
  if (!buildings.length && (!guards.length || towers.length || race !== 'humans'
    || guards.some(({ creature }) => !('id' in creature) || creature.id !== unitCatalogs.humans.opening.starter))) invalid('opening defenders')
  return { ...level, guards, reserveTicks }
}
