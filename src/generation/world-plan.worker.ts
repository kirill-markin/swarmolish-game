import { impactFringe, type Scar } from './scars.ts'
import { hitsSettlement, surveyImpacts } from './impact-sites.ts'
import { affectedRidges, cliffRidge } from './world-scenery.ts'
import type { WorldLayout } from './campaign-base.ts'
import type { GameMode } from '../game-mode.ts'
import type { Town } from '../kingdom.ts'
import type { Point } from '../world.ts'
import type { GroundPoint } from '../input/inspect-ground.ts'
import { territoryPath } from '../rendering/territory.ts'
import { atlasPlan, materializeWorld, planWorld } from './world-network.ts'
import { soundscape, type ListeningArea } from './soundscape.ts'
import { wizardLanding, wizardLessonRoute, wizardRefuge, wizardRoute } from './wizard-route.ts'
import { applyTown, approachGround, districtDetails, districtOverview, inspectWorldGround, openCountryGround, worldDistrict, type BattleGround, type RecordedDistrict } from './world-settlements.ts'

self.onmessage = ({ data }: MessageEvent<{ seed: number, layout: WorldLayout, mode: GameMode, preserved?: number, scars: Scar[], towns?: readonly Town[] }>) => {
  const plan = planWorld(data.seed, data.layout, data)
  const atlas = atlasPlan(plan)
  const scars = data.scars
  const world = materializeWorld({ ...plan, scars })
  const sites = new Map(plan.sites.map(site => [site.id, site]))
  function siteFor(id: number) {
    const site = sites.get(id)
    if (!site) throw new RangeError(`Settlement ${id} outside the generated world.`)
    return site
  }
  for (const town of data.towns ?? []) {
    const site = siteFor(town.id)
    applyTown(world, site, town)
    site.difficulty = town.level
  }
  const roads = plan.roads.map(({ a, b }) => ({ a, b }))
  self.postMessage({ sites: plan.sites, roads, capital: plan.capital, crossings: plan.crossings, lost: world.impacts.lost,
    footprints: world.impacts.footprints })
  let recorded: RecordedDistrict | undefined
  let openGround: ReturnType<typeof openCountryGround> | undefined
  let latestWalk = 0
  let revision = 0
  self.onmessage = ({ data }: MessageEvent<number | MessagePort | { scars: readonly Scar[] } | { recorded: RecordedDistrict } | { border: number, owned: number[] }
    | { town: Town } | { survey: number, impacts: readonly Scar[] }
    | { listen: number, area: ListeningArea }
    | { inspect: number, point: GroundPoint }
    | { rate: true, id: number } | { walk: number, from: Point, to: Point | { lessonStart: Point } | { refuge: Scar } | { landing: Point } }
    | { approach: number, id: number, arena: BattleGround } | { probe: number, point: Point, radius: number }>) => {
    if (data instanceof MessagePort) {
      data.postMessage({ ...atlas, recorded, scars })
      data.close()
      return
    }
    if (typeof data !== 'number' && 'survey' in data) {
      const impacts = surveyImpacts(world, recorded, data.impacts)
      const areas = impacts.map(({ x, y, radius }, index) => ({ index, x, y, radius: radius + impactFringe }))
      areas.push(...affectedRidges(world.ridges, impacts))
      self.postMessage({ survey: data.survey, impacts, areas })
      return
    }
    if (typeof data !== 'number' && 'scars' in data) {
      revision++
      scars.push(...data.scars)
      for (const scar of data.scars) world.impacts.add(scar)
      for (const site of plan.sites) if (site.town && world.impacts.lost.has(site.id)) applyTown(world, site, undefined)
      if (recorded && world.impacts.lost.has(recorded.id)) recorded = undefined
      openGround = undefined
      latestWalk = 0
      return
    }
    if (typeof data !== 'number' && 'border' in data) {
      const owned = new Set(data.owned)
      const territory = territoryPath(plan.sites, owned)
      territory.roads = plan.roads.filter(({ a, b }) => owned.has(a.id) && owned.has(b.id))
        .map(({ a, b, points }) => {
          const path = new Float32Array(points.length * 2)
          for (let i = 0; i < points.length; i++) {
            path[i * 2] = points[i].x
            path[i * 2 + 1] = points[i].y
          }
          return { a: a.id, b: b.id, points: path }
        })
      self.postMessage({ border: data.border, territory })
      return
    }
    if (typeof data !== 'number' && 'recorded' in data) {
      if (!world.impacts.lost.has(data.recorded.id) && !sites.get(data.recorded.id)?.town) recorded = data.recorded
      openGround = undefined
      return
    }
    if (typeof data !== 'number' && 'town' in data) {
      revision++
      const { town } = data
      const site = siteFor(town.id)
      const previous = site.town
      const next = recorded?.id === site.id ? undefined : recorded
      try {
        applyTown(world, site, town.level === 0 ? undefined : town)
        const level = worldDistrict(world, site, true, next)
        if (town.level && scars.length) {
          const dx = level.width / 2, dy = level.height / 2
          const areas = world.impacts.crop(site.x - dx, site.y - dy, site.x + dx, site.y + dy)
          if (level.cityWall?.cliff && !cliffRidge(world.ridges, site)
            || areas.some(area => area.destroyed && hitsSettlement(area, site, level))) {
            applyTown(world, site, previous)
            self.postMessage({ town, blocked: true })
            return
          }
        }
        recorded = next
        openGround = undefined
        latestWalk = 0
        self.postMessage({ town, level, ...districtDetails(site, level) })
      } catch (error) {
        applyTown(world, site, previous)
        if (!(error instanceof RangeError)) throw error
        self.postMessage({ town, error: error.message })
      }
      return
    }
    if (typeof data !== 'number' && 'walk' in data) {
      const { walk, from, to } = data
      const lesson = 'lessonStart' in to
      if (!lesson) latestWalk = walk
      const route = lesson ? wizardLessonRoute(world, recorded, from, to.lessonStart)
        : 'landing' in to ? wizardLanding(world, recorded, to.landing)
        : 'refuge' in to ? wizardRefuge(world, recorded, from, to.refuge) : wizardRoute(world, recorded, from, to)
      function advance() {
        if (!lesson && walk !== latestWalk) return self.postMessage({ walk, path: [] })
        const deadline = performance.now() + 8
        do {
          const result = route.next()
          if (result.done) return self.postMessage({ walk, path: result.value })
        } while (performance.now() < deadline)
        setTimeout(advance, 0)
      }
      advance()
      return
    }
    if (typeof data !== 'number' && 'listen' in data) {
      self.postMessage({ listen: data.listen, scene: soundscape(world, data.area) })
      return
    }
    if (typeof data !== 'number' && 'inspect' in data) {
      self.postMessage({ inspect: data.inspect, surface: inspectWorldGround(world, recorded, data.point) })
      return
    }
    if (typeof data !== 'number' && 'probe' in data) {
      openGround ??= openCountryGround(world, recorded)
      const { probe, point: { x, y }, radius } = data
      self.postMessage({ probe, open: openGround(x, y, radius) })
      return
    }
    const id = typeof data === 'number' ? data : data.id
    const site = siteFor(id)
    if (typeof data !== 'number' && 'rate' in data) {
      self.postMessage({ id, ...districtOverview(world, site, recorded) })
      return
    }
    if (typeof data !== 'number') {
      self.postMessage({ approach: data.approach, ground: approachGround(world, site, data.arena, recorded) })
      return
    }
    const level = worldDistrict(world, site, true, recorded)
    self.postMessage({ id, level, revision, ...districtDetails(site, level) })
  }
}
