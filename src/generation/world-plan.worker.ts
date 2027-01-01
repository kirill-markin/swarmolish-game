import type { Scar } from './scars.ts'
import type { WorldLayout } from './campaign-base.ts'
import type { GameMode } from '../game-mode.ts'
import type { Point } from '../world.ts'
import { territoryPath } from '../rendering/territory.ts'
import { atlasPlan, materializeWorld, planWorld } from './world-network.ts'
import { soundscape, type ListeningArea } from './soundscape.ts'
import { wizardLessonRoute, wizardRefuge, wizardRoute } from './wizard-route.ts'
import { approachGround, districtDifficulty, openCountryGround, worldDistrict, type BattleGround, type RecordedDistrict } from './world-settlements.ts'

self.onmessage = ({ data }: MessageEvent<{ seed: number, layout: WorldLayout, mode: GameMode, preserved?: number, scars: Scar[] }>) => {
  const plan = planWorld(data.seed, data.layout, data)
  const atlas = atlasPlan(plan)
  const scars = data.scars
  const world = materializeWorld({ ...plan, scars })
  const roads = plan.roads.map(({ a, b }) => ({ a, b }))
  self.postMessage({ sites: plan.sites, roads, capital: plan.capital, crossings: plan.crossings, lost: world.impacts.lost })
  let recorded: RecordedDistrict | undefined
  let openGround: ReturnType<typeof openCountryGround> | undefined
  let latestWalk = 0
  const sites = new Map(plan.sites.map(site => [site.id, site]))
  self.onmessage = ({ data }: MessageEvent<number | MessagePort | { scar: Scar } | { recorded: RecordedDistrict } | { border: number, owned: number[] }
    | { listen: number, area: ListeningArea }
    | { rate: true, id: number } | { walk: number, from: Point, to: Point | { lessonStart: Point } | { refuge: Scar } }
    | { approach: number, id: number, arena: BattleGround } | { probe: number, point: Point, radius: number }>) => {
    if (data instanceof MessagePort) {
      data.postMessage({ ...atlas, recorded, scars })
      data.close()
      return
    }
    if (typeof data !== 'number' && 'scar' in data) {
      scars.push(data.scar)
      world.impacts.add(data.scar)
      if (recorded && world.impacts.lost.has(recorded.id)) {
        recorded = undefined
        openGround = undefined
      }
      latestWalk = 0
      return
    }
    if (typeof data !== 'number' && 'border' in data) {
      self.postMessage({ border: data.border, territory: territoryPath(plan.sites, new Set(data.owned)) })
      return
    }
    if (typeof data !== 'number' && 'recorded' in data) {
      if (!world.impacts.lost.has(data.recorded.id)) recorded = data.recorded
      openGround = undefined
      return
    }
    if (typeof data !== 'number' && 'walk' in data) {
      const { walk, from, to } = data
      const lesson = 'lessonStart' in to
      if (!lesson) latestWalk = walk
      const route = lesson ? wizardLessonRoute(world, recorded, from, to.lessonStart)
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
    if (typeof data !== 'number' && 'probe' in data) {
      openGround ??= openCountryGround(world, recorded)
      const { probe, point: { x, y }, radius } = data
      self.postMessage({ probe, open: openGround(x, y, radius) })
      return
    }
    const id = typeof data === 'number' ? data : data.id
    const site = sites.get(id)
    if (!site) throw new RangeError('Settlement outside the generated world.')
    if (typeof data !== 'number' && 'rate' in data) {
      self.postMessage({ id, difficulty: districtDifficulty(world, site, recorded) })
      return
    }
    if (typeof data !== 'number') {
      self.postMessage({ approach: data.approach, ground: approachGround(world, site, data.arena, recorded) })
      return
    }
    self.postMessage({ id, level: worldDistrict(world, site, true, recorded), revision: scars.length })
  }
}
