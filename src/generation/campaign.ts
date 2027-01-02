import { hitBy, touches, type Scar, type SurveyedScar } from './scars.ts'
import { pursuitRadius } from '../world-core.ts'
import type { CampaignProgress } from '../campaign-codec.ts'
import type { Ability } from '../progression.ts'
import type { Town } from '../kingdom.ts'
import { indexLand, townPresence } from '../town-presence.ts'
import { LoadError } from '../lazy.ts'
import { parcelRadius, territoryPath, type Territory } from '../rendering/territory.ts'
import type { Level, Point } from '../world.ts'
import type { GroundHit, GroundPoint } from '../input/inspect-ground.ts'
import { identity, type Location } from './campaign-base.ts'
import { districtBounds } from './settlement-size.ts'
import type { Footprint } from './impact-terrain.ts'
import type { Soundscape } from './soundscape.ts'
import type { BattleGround, districtDetails, RecordedDistrict } from './world-settlements.ts'
import type { WorldPlan, WorldRoad, WorldSite } from './world-network.ts'

export type { Location }
export type GuardianParcel = { radius: number, edges: Int32Array, contains: ReturnType<typeof indexLand> }
type Plan = Pick<WorldPlan, 'sites' | 'capital' | 'crossings'> & { roads: Pick<WorldRoad, 'a' | 'b'>[] }
export type DistrictRating = ReturnType<typeof districtDetails>
type Progress = Pick<CampaignProgress, 'mode' | 'layout' | 'battle' | 'scars' | 'towns' | 'owned' | 'rewards'>
export type Area = Point & { radius: number }
type Survey = { impacts: readonly SurveyedScar[], areas: (Area & { index: number })[] }
type Size = Pick<Level, 'width' | 'height'>

// A change can affect road aprons and tree cover beyond both the old and new corners.
function rebuildRadius(before: Size, after: Size) {
  return Math.max(Math.hypot(before.width, before.height), Math.hypot(after.width, after.height)) / 2 + 512
}

export function campaignSites(plan: Plan, holdings?: () => Territory | undefined) {
  const { sites, capital } = plan
  const restored = new Map(sites.map(site => [site.id, site]))
  const guardians = new Map<number, GuardianParcel>()
  function guardianParcel(site: Location) {
    if (site.kind !== 'Metropolis' || site.town) return
    const saved = guardians.get(site.id)
    if (saved) return saved
    const radius = parcelRadius(restored.get(site.id)!)
    const local = sites.filter(s => (s.x - site.x) ** 2 + (s.y - site.y) ** 2 <= (radius + parcelRadius(s)) ** 2)
    const { edges } = territoryPath(local, new Set([site.id]))
    if (!edges) throw new RangeError(`Missing territory for Metropolis ${site.id}`)
    const parcel = { radius, edges, contains: indexLand(edges) }
    guardians.set(site.id, parcel)
    return parcel
  }
  const adjacent = new Map(sites.map(site => [site.id, new Set<WorldSite>()]))
  for (const { a, b } of [...plan.roads, ...plan.crossings]) {
    adjacent.get(a.id)!.add(b)
    adjacent.get(b.id)!.add(a)
  }
  function frontier(owned: ReadonlyMap<number, Location>) {
    if (!owned.size) return new Set([capital])
    const result = new Set<WorldSite>()
    for (const id of owned.keys()) {
      for (const next of adjacent.get(id)!) if (!owned.has(next.id)) result.add(next)
    }
    return result
  }
  return {
    at: (col: number, row: number) => restored.get(identity(col, row)),
    byId: (id: number) => restored.get(id),
    townPresence: (towns: readonly Town[], abilities: ReadonlySet<Ability>) => townPresence(towns, restored, abilities, holdings?.()),
    // Owned sites include both ruins and rebuilt towns. Disconnected islands count too.
    isLastEnemy: (owned: ReadonlyMap<number, Location>, id: number) =>
      owned.size + 1 === restored.size && restored.has(id) && !owned.has(id),
    frontier, guardianParcel,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: Error) => void
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

export async function createKingdom(seed: number, progress: Progress, arena: Level | undefined) {
  const worker = new Worker(new URL('./world-plan.worker.ts', import.meta.url), { type: 'module' })
  const pending = new Map<number, ReturnType<typeof deferred<Level>>>()
  const cache = new Map<number, Level>()
  const ratings = new Map<number, ReturnType<typeof deferred<DistrictRating>>>()
  const overviews = new Map<number, DistrictRating>()
  const ready = deferred<Plan & { lost: Set<number>, footprints: readonly Footprint[] }>()
  const surveys = new Map<number, ReturnType<typeof deferred<Survey>>>()
  const probes = new Map<number, ReturnType<typeof deferred<boolean>>>()
  const inspections = new Map<number, ReturnType<typeof deferred<GroundHit>>>()
  const listeners = new Map<number, ReturnType<typeof deferred<Soundscape>>>()
  const walks = new Map<number, ReturnType<typeof deferred<Point[]>>>()
  const approaches = new Map<number, ReturnType<typeof deferred<BattleGround>>>()
  const borders = new Map<number, ReturnType<typeof deferred<Territory>>>()
  let rebuilding: ReturnType<typeof deferred<Level | undefined>> | undefined
  let revision = 0
  let sequence = 0
  let failure: LoadError | undefined
  worker.onerror = event => {
    event.preventDefault()
    worker.terminate()
    failure = new LoadError(event.message || 'The world planner could not start.', { cause: event })
    ready.reject(failure)
    rebuilding?.reject(failure)
    for (const request of pending.values()) request.reject(failure)
    pending.clear()
    for (const request of ratings.values()) request.reject(failure)
    ratings.clear()
    for (const probe of probes.values()) probe.reject(failure)
    probes.clear()
    for (const request of inspections.values()) request.reject(failure)
    inspections.clear()
    for (const request of surveys.values()) request.reject(failure)
    surveys.clear()
    for (const request of listeners.values()) request.reject(failure)
    listeners.clear()
    for (const request of walks.values()) request.reject(failure)
    walks.clear()
    for (const request of approaches.values()) request.reject(failure)
    approaches.clear()
    for (const request of borders.values()) request.reject(failure)
    borders.clear()
  }
  worker.onmessage = event => ready.resolve(event.data)
  const { layout } = progress
  const scars = [...(progress.scars ?? [])]
  worker.postMessage({ seed, layout, mode: progress.mode, scars, towns: progress.towns })
  const { lost, footprints, ...plan } = await ready.promise
  let holdings: Territory | undefined
  const campaign = campaignSites(plan, () => holdings)
  const sizes = new Map(plan.sites.map(site => [site.id, districtBounds(site)]))
  function rememberRating(id: number, { difficulty, materials }: DistrictRating) {
    campaign.byId(id)!.difficulty = difficulty
    overviews.set(id, { difficulty, materials })
  }
  function remember(id: number, level: Level, rating: DistrictRating) {
    rememberRating(id, rating)
    sizes.set(id, { width: level.width, height: level.height })
    if (cache.size >= 48) cache.delete(cache.keys().next().value!)
    cache.set(id, level)
  }
  if (arena?.terrain && progress.battle) {
    const { col, row } = progress.battle
    const site = campaign.at(col, row)
    if (site && !site.town) {
      sizes.set(site.id, { width: arena.width, height: arena.height })
      worker.postMessage({ recorded: { ...arena, id: site.id, terrain: arena.terrain } satisfies RecordedDistrict })
    }
  }
  worker.onmessage = ({ data }: MessageEvent<(DistrictRating & { id: number, level: Level, revision: number }) | { probe: number, open: boolean }
    | (DistrictRating & { town: Town, level: Level }) | { town: Town, error: string } | { town: Town, blocked: true }
    | { listen: number, scene: Soundscape } | { inspect: number, surface: GroundHit } | (Survey & { survey: number })
    | (DistrictRating & { id: number }) | { walk: number, path: Point[] }
    | { approach: number, ground: BattleGround } | { border: number, territory: Territory }>) => {
    if ('town' in data) {
      const request = rebuilding!
      rebuilding = undefined
      if ('error' in data) return request.reject(new RangeError(data.error))
      if ('blocked' in data) return request.resolve(undefined)
      const { town, level } = data
      const site = campaign.byId(town.id)!
      const prior = sizes.get(site.id)!
      if (town.level === 0) delete site.town
      else site.town = town
      const area = { x: site.x, y: site.y, radius: rebuildRadius(prior, level) }
      change = { id: site.id, area, affected: invalidate([area]) }
      remember(site.id, level, data)
      request.resolve(level)
      return
    }
    if ('survey' in data) {
      surveys.get(data.survey)!.resolve(data)
      surveys.delete(data.survey)
      return
    }
    if ('listen' in data) {
      listeners.get(data.listen)!.resolve(data.scene)
      listeners.delete(data.listen)
      return
    }
    if ('walk' in data) {
      walks.get(data.walk)!.resolve(data.path)
      walks.delete(data.walk)
      return
    }
    if ('border' in data) {
      borders.get(data.border)!.resolve(data.territory)
      borders.delete(data.border)
      return
    }
    if ('difficulty' in data && !('level' in data)) {
      rememberRating(data.id, data)
      ratings.get(data.id)!.resolve(data)
      ratings.delete(data.id)
      return
    }
    if ('approach' in data) {
      approaches.get(data.approach)!.resolve(data.ground)
      approaches.delete(data.approach)
      return
    }
    if ('probe' in data) {
      probes.get(data.probe)!.resolve(data.open)
      probes.delete(data.probe)
      return
    }
    if ('inspect' in data) {
      inspections.get(data.inspect)!.resolve(data.surface)
      inspections.delete(data.inspect)
      return
    }
    const { id, level } = data
    if (data.revision !== revision) {
      worker.postMessage(id)
      return
    }
    remember(id, level, data)
    pending.get(id)!.resolve(level)
    pending.delete(id)
  }
  const prepared = new Map<number, { arena: BattleGround, response: Promise<BattleGround> }>()
  async function approach(site: Location, arena: BattleGround) {
    if (failure) throw failure
    const cached = prepared.get(site.id)
    if (cached?.arena === arena) return cached.response
    const { width, height, terrain } = arena
    const approach = ++sequence
    const response = deferred<BattleGround>()
    approaches.set(approach, response)
    if (cached) prepared.delete(site.id)
    else if (prepared.size >= 4) prepared.delete(prepared.keys().next().value!)
    prepared.set(site.id, { arena, response: response.promise })
    const movement = terrain && { cells: terrain.cells, trail: terrain.trail, paths: terrain.paths }
    worker.postMessage({ approach, id: site.id, arena: { width, height, terrain: movement } })
    return response.promise
  }
  async function soundscape(x: number, y: number, width: number, height: number): Promise<Soundscape> {
    if (failure) throw failure
    const listen = ++sequence
    const response = deferred<Soundscape>()
    listeners.set(listen, response)
    worker.postMessage({ listen, area: { x, y, width, height } })
    return response.promise
  }
  async function inspectGround(point: GroundPoint) {
    if (failure) throw failure
    const inspect = ++sequence
    const response = deferred<GroundHit>()
    inspections.set(inspect, response)
    worker.postMessage({ inspect, point })
    return response.promise
  }
  async function openGround(point: Point, radius: number) {
    if (failure) throw failure
    const probe = ++sequence
    const response = deferred<boolean>()
    probes.set(probe, response)
    worker.postMessage({ probe, point, radius })
    return response.promise
  }
  async function requestWalk(from: Point, to: Point | { lessonStart: Point } | { refuge: Scar } | { landing: Point }) {
    if (failure) throw failure
    const walk = ++sequence
    const response = deferred<Point[]>()
    walks.set(walk, response)
    worker.postMessage({ walk, from, to })
    return response.promise
  }
  async function wizardRefuge(impact: Scar, from: Point) {
    if (impact.spell !== 'moonfall' || !hitBy(impact, from.x, from.y)) return from
    const [safe] = await requestWalk(from, { refuge: impact })
    if (!safe) throw new RangeError('There is no dry ground for the wizard near this impact.')
    return safe
  }
  async function wizardLanding({ x, y }: Point) {
    const point = { x, y }
    const [safe] = await requestWalk(point, { landing: point })
    if (!safe) throw new RangeError('No safe landing for the wizard near this settlement.')
    return safe
  }
  const wizardRoute = (from: Point, to: Point) => requestWalk(from, to)
  async function wizardTarget(from: Point, start: Point) {
    const point = (await requestWalk(from, { lessonStart: start })).at(-1)
    if (!point) throw new RangeError(`No reachable wizard lesson target for campaign ${seed} from ${from.x}, ${from.y}.`)
    return point
  }
  let outlined = 0
  async function border(owned: number[]) {
    if (holdings && owned.length === outlined) return holdings
    if (failure) throw failure
    const border = ++sequence
    const response = deferred<Territory>()
    borders.set(border, response)
    worker.postMessage({ border, owned })
    const territory = await response.promise
    if (owned.length > outlined) {
      outlined = owned.length
      holdings = territory
    }
    return territory
  }
  async function overview(site: Location): Promise<DistrictRating> {
    const cached = overviews.get(site.id)
    if (cached) return cached
    if (failure) throw failure
    let request = ratings.get(site.id)
    if (!request) {
      request = deferred<DistrictRating>()
      ratings.set(site.id, request)
      worker.postMessage({ rate: true, id: site.id })
    }
    return request.promise
  }
  async function rate(site: Location) {
    if (!site.difficulty) site.difficulty = (await overview(site)).difficulty
    return site.difficulty
  }
  async function district(site: Location) {
    if (rebuilding) await rebuilding.promise
    const cached = cache.get(site.id)
    if (cached) {
      cache.delete(site.id)
      cache.set(site.id, cached)
      return cached
    }
    if (failure) throw failure
    let request = pending.get(site.id)
    if (!request) {
      request = deferred<Level>()
      pending.set(site.id, request)
      worker.postMessage(site.id)
    }
    return request.promise
  }
  // Keep the large terrain graph off the input thread, including when several painters start together.
  function connectPainter(painter: Worker) {
    if (failure) throw failure
    const { port1, port2 } = new MessageChannel()
    worker.postMessage(port1, [port1])
    painter.postMessage(port2, [port2])
  }
  function invalidate(areas: readonly Area[]) {
    const affected: number[] = []
    for (const site of plan.sites) {
      const { id, x, y } = site
      const { width, height } = sizes.get(id)!
      const dx = width / 2 + pursuitRadius, dy = height / 2 + pursuitRadius
      if (areas.some(area => touches(area, x - dx, y - dy, x + dx, y + dy))) {
        affected.push(id)
        cache.delete(id)
        prepared.delete(id)
      }
    }
    return affected
  }
  let change: { id: number, area: Area, affected: number[] } | undefined
  function townChange(id: number) {
    if (change?.id !== id) throw new RangeError('No matching settlement rebuild.')
    return change
  }
  function rebuild(town: Town) {
    if (failure) throw failure
    if (rebuilding) throw new Error('Already rebuilding a settlement.')
    if (!campaign.byId(town.id) || lost.has(town.id)) throw new RangeError('Settlement outside playable land.')
    rebuilding = deferred<Level | undefined>()
    revision++
    worker.postMessage({ town })
    return rebuilding.promise
  }
  function survey(impacts: readonly Scar[]) {
    if (failure) return Promise.reject<Survey>(failure)
    const survey = ++sequence
    const response = deferred<Survey>()
    surveys.set(survey, response)
    worker.postMessage({ survey, impacts })
    return response.promise
  }
  function scar({ impacts, areas: surveyed }: Survey) {
    scars.push(...impacts)
    revision++
    const areas: Area[] = [...surveyed]
    for (const impact of impacts) for (const id of impact.destroyed) {
      const site = campaign.byId(id)!
      lost.add(id)
      delete site.town
      const prior = sizes.get(site.id)!
      const next = districtBounds(site)
      sizes.set(site.id, next)
      areas.push({ x: site.x, y: site.y, radius: rebuildRadius(prior, next) })
    }
    const affected = invalidate(areas)
    worker.postMessage({ scars: impacts })
    return { affected, areas }
  }
  // Restore distant coverage before the first wizard update can dismiss surviving armies.
  if (progress.owned.length && progress.rewards.some(reward => reward.kind === 'ability' && reward.id === 'royalRoads')) {
    await border(progress.owned.map(({ col, row }) => identity(col, row)))
  }
  const scarred = (site: Pick<Location, 'id'>) => lost.has(site.id)
  const bounds = (site: Location) => sizes.get(site.id)!
  return { seed, plan, bounds, footprints, scars, scar, scarred, survey, get revision() { return revision }, wizardRefuge, wizardLanding, capital: plan.capital, rate, overview, district, approach, openGround, soundscape, wizardRoute, wizardTarget, border, connectPainter,
    inspectGround, rebuild, affectedByTown: (id: number) => townChange(id).affected, townArea: (id: number) => townChange(id).area, ...campaign }
}

export type Kingdom = Awaited<ReturnType<typeof createKingdom>>
