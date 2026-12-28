import type { PlayerColor } from '../content/player-color.ts'
import type { Kingdom, Location } from '../generation/campaign.ts'
import { roadSurface, type Road } from '../generation/roads.ts'
import type { AtlasBounds } from '../input/atlas.ts'
import type { Point } from '../world.ts'
import { boundary, territoryEdges } from './atlas-borders.ts'
import { bridge, plot, project } from './atlas-bridges.ts'

export { marker } from './atlas-settlements.ts'

function perimeterPath(edges: string[][]) {
  const outgoing = new Map(edges.map(edge => [edge[0], edge]))
  const ends = new Set(edges.map(edge => edge.at(-1)!))
  const starts = [...outgoing.keys()].filter(start => !ends.has(start))
  let path = ''
  for (const start of [...starts, ...outgoing.keys()]) {
    if (!outgoing.has(start)) continue
    path += 'M' + start
    let end = start
    for (let edge = outgoing.get(end); edge; edge = outgoing.get(end)) {
      outgoing.delete(end)
      path += 'L' + edge.slice(1).join('L')
      end = edge.at(-1)!
    }
    if (end === start) path += 'Z'
  }
  return path
}

function extent(points: Point[]): AtlasBounds {
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const { x, y } of points) {
    bounds.left = Math.min(bounds.left, x)
    bounds.top = Math.min(bounds.top, y)
    bounds.right = Math.max(bounds.right, x)
    bounds.bottom = Math.max(bounds.bottom, y)
  }
  return bounds
}

export function kingdomOutline(world: Kingdom, owned: ReadonlyMap<number, Location>, color: PlayerColor) {
  let territory = '', regional = ''
  const perimeter: string[][] = []
  const regionalPerimeter: string[][] = []
  const patches = []
  for (const site of owned.values()) {
    const edges = territoryEdges(world, site)
    const polygon: Point[] = []
    for (const { from, to, neighbor } of edges) {
      const shared = owned.has(neighbor.id)
      const edge = (shared ? [from, to] : boundary(world, from, to)).map(project)
      polygon.push(...edge.slice(0, -1))
      if (!shared) {
        perimeter.push(edge.map(plot))
        regionalPerimeter.push([plot(project(from)), plot(project(to))])
      }
    }
    patches.push(extent(polygon))
    territory += 'M' + polygon.map(plot).join('L') + 'Z'
    regional += 'M' + edges.map(({ from }) => plot(project(from))).join('L') + 'Z'
  }
  const capital = project(world.capital)
  const bounds = patches.length ? extent(patches.flatMap(({ left, top, right, bottom }) =>
    [{ x: left, y: top }, { x: right, y: bottom }])) : {
    left: capital.x - 56, top: capital.y - 48, right: capital.x + 56, bottom: capital.y + 48,
  }
  const border = perimeterPath(perimeter)
  const coarse = perimeterPath(regionalPerimeter)
  return {
    bounds,
    patches,
    markup: `<g class="kingdom-detail">
      <path fill="${color}" fill-opacity=".12" d="${territory}"/>
      <path stroke="#342333" stroke-opacity=".65" stroke-width="1.5" d="${border}"/>
      <g class="kingdom-dashes">
        <path stroke="#342333" d="${border}"/>
        <path stroke="${color}" d="${border}"/>
      </g></g><g class="kingdom-regional">
      <path fill="${color}" fill-opacity=".26" d="${regional}"/>
      <path stroke="#342333" stroke-width="4" d="${coarse}"/>
      <path stroke="${color}" stroke-width="2" d="${coarse}"/>
    </g><circle class="kingdom-beacon" cx="${capital.x}" cy="${capital.y}" fill="${color}" stroke="#342333"/>`,
  }
}

export function expeditionRoutes(world: Kingdom, owned: ReadonlyMap<number, Location>, targets: ReadonlyMap<number, Location>) {
  let path = ''
  for (const site of owned.values()) {
    for (const { a, b, via } of world.roads(site)) {
      if (targets.has(a.id) || targets.has(b.id)) path += 'M' + plot(project(a)) + 'Q' + plot(project(via)) + ' ' + plot(project(b))
    }
  }
  return `<path stroke="#58402f" stroke-width="4" d="${path}"/>
    <path stroke="#ffda76" stroke-width="2" d="${path}"/>`
}

export function routes(world: Kingdom, roads: readonly Road[], owned: ReadonlyMap<number, Location>,
  targets: ReadonlyMap<number, Location>, color: PlayerColor) {
  let open = '', taken = '', bridges = ''
  for (const road of roads) {
    const { a, b } = road
    const { ground, bridges: spans } = roadSurface(road, world.river)
    const captured = owned.has(a.id) && owned.has(b.id)
    const reachable = (owned.has(a.id) && targets.has(b.id)) || (owned.has(b.id) && targets.has(a.id))
    if (captured || reachable) {
      const path = ground.map(segment => 'M' + segment.map(p => plot(project(p))).join('L')).join('')
      if (captured) taken += path
      else open += path
    }
    for (const span of spans) bridges += bridge(span, captured ? color : reachable ? '#ffeb97' : '')
  }
  return `<path stroke="#816244" stroke-width="2.7" d="${open}${taken}"/>
    <path stroke="#ffe081" stroke-width="1.75" d="${open}"/>
    <path stroke="#fff9cd" stroke-width="1.2" stroke-dasharray="2 6" d="${open}"/>
    <path stroke="${color}" stroke-opacity=".62" stroke-width="1.55" d="${taken}"/>${bridges}`
}
