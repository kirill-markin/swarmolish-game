import type { CampaignProgress } from '../campaign-codec.ts'
import { LoadError } from '../lazy.ts'
import type { Territory } from '../rendering/territory.ts'
import { inWizardRange } from '../wizard.ts'
import type { Level, Point } from '../world.ts'
import { identity, worldLayout, type Location } from './campaign-base.ts'
import { districtBounds } from './settlement-size.ts'
import type { BattleGround, RecordedDistrict } from './world-settlements.ts'
import type { WorldPlan, WorldRoad, WorldSite } from './world-network.ts'

export type { Location }
type Plan = Pick<WorldPlan, 'sites' | 'capital' | 'crossings'> & { roads: Pick<WorldRoad, 'a' | 'b'>[] }
type Progress = Pick<CampaignProgress, 'mode' | 'layout' | 'owned' | 'battle'>

// Older layouts had unrelated coordinates. Keep conquest order and replays
// together on a connected breadth-first prefix, then save the new addresses.
export function campaignSites(plan: Plan, progress: Progress) {
  const { sites, capital } = plan
  const restored = new Map<number, WorldSite>()
  if (progress.layout === worldLayout(progress.layout)) {
    for (const site of sites) restored.set(site.id, site)
  } else {
    restored.set(0, capital)
    for (const { col, row } of [...progress.owned, ...(progress.battle ? [progress.battle] : [])]) {
      const key = identity(col, row)
      // The previous map was unbounded. A larger kingdom owns the entire
      // new world, with its remaining addresses pointing at the final site.
      if (!restored.has(key)) restored.set(key, sites[Math.min(restored.size, sites.length - 1)])
    }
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
    frontier,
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
  const ratings = new Map<number, ReturnType<typeof deferred<number>>>()
  const ready = deferred<Plan>()
  const probes = new Map<number, ReturnType<typeof deferred<boolean>>>()
  const walks = new Map<number, ReturnType<typeof deferred<Point[]>>>()
  const approaches = new Map<number, ReturnType<typeof deferred<BattleGround>>>()
  const borders = new Map<number, ReturnType<typeof deferred<Territory>>>()
  let sequence = 0
  let failure: LoadError | undefined
  worker.onerror = event => {
    event.preventDefault()
    worker.terminate()
    failure = new LoadError(event.message || 'The world planner could not start.')
    ready.reject(failure)
    for (const request of pending.values()) request.reject(failure)
    pending.clear()
    for (const request of ratings.values()) request.reject(failure)
    ratings.clear()
    for (const probe of probes.values()) probe.reject(failure)
    probes.clear()
    for (const request of walks.values()) request.reject(failure)
    walks.clear()
    for (const request of approaches.values()) request.reject(failure)
    approaches.clear()
    for (const request of borders.values()) request.reject(failure)
    borders.clear()
  }
  worker.onmessage = event => ready.resolve(event.data)
  const layout = worldLayout(progress.layout)
  const preserved = arena && arena.version < 21 && progress.battle && progress.layout === layout
    ? identity(progress.battle.col, progress.battle.row) : undefined
  worker.postMessage({ seed, layout, mode: progress.mode, preserved })
  const plan = await ready.promise
  const campaign = campaignSites(plan, progress)
  const sizes = new Map(plan.sites.map(site => [site.id, districtBounds(site)]))
  if (arena?.terrain && progress.battle) {
    const { col, row } = progress.battle
    const site = campaign.at(col, row)
    if (site) {
      sizes.set(site.id, { width: arena.width, height: arena.height })
      worker.postMessage({ recorded: { ...arena, id: site.id, terrain: arena.terrain } satisfies RecordedDistrict })
    }
  }
  worker.onmessage = ({ data }: MessageEvent<{ id: number, level: Level } | { probe: number, open: boolean }
    | { id: number, difficulty: number } | { walk: number, path: Point[] }
    | { approach: number, ground: BattleGround } | { border: number, territory: Territory }>) => {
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
    if ('difficulty' in data) {
      ratings.get(data.id)!.resolve(data.difficulty)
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
    const { id, level } = data
    sizes.set(id, { width: level.width, height: level.height })
    if (cache.size >= 48) cache.delete(cache.keys().next().value!)
    cache.set(id, level)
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
  async function openGround(point: Point, radius: number) {
    if (failure) throw failure
    const probe = ++sequence
    const response = deferred<boolean>()
    probes.set(probe, response)
    worker.postMessage({ probe, point, radius })
    return response.promise
  }
  async function requestWalk(from: Point, to: Point | { lessonStart: Point }) {
    if (failure) throw failure
    const walk = ++sequence
    const response = deferred<Point[]>()
    walks.set(walk, response)
    worker.postMessage({ walk, from, to })
    return response.promise
  }
  const wizardRoute = (from: Point, to: Point) => requestWalk(from, to)
  // Pre-wizard checkpoints can lock the camera and the wizard at different settlements.
  async function checkpointWizard(start: Point, site: Point, notice: (message: string) => void) {
    if (inWizardRange(start, site)) return start
    const landing = (await wizardRoute(start, { x: site.x, y: site.y })).at(-1)
    if (landing) return landing
    notice('No route to the saved battle. Your wizard is at the capital.')
    return start
  }
  async function wizardTarget(from: Point, start: Point) {
    const point = (await requestWalk(from, { lessonStart: start })).at(-1)
    if (!point) throw new RangeError(`No reachable wizard lesson target for campaign ${seed} from ${from.x}, ${from.y}.`)
    return point
  }
  async function border(owned: number[]) {
    if (failure) throw failure
    const border = ++sequence
    const response = deferred<Territory>()
    borders.set(border, response)
    worker.postMessage({ border, owned })
    return response.promise
  }
  async function rate(site: Location) {
    if (site.difficulty) return site.difficulty
    if (failure) throw failure
    let request = ratings.get(site.id)
    if (!request) {
      request = deferred<number>()
      ratings.set(site.id, request)
      worker.postMessage({ rate: true, id: site.id })
    }
    site.difficulty = await request.promise
    return site.difficulty
  }
  async function district(site: Location) {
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
  const bounds = (site: Location) => sizes.get(site.id)!
  return { seed, plan, bounds, capital: plan.capital, rate, district, approach, openGround, wizardRoute, checkpointWizard, wizardTarget, border, connectPainter, ...campaign }
}

export type Kingdom = Awaited<ReturnType<typeof createKingdom>>
