import type { PlayerColor } from '../content/player-color.ts'
import type { Kingdom, Location } from '../generation/campaign.ts'
import { roadSurface, type Road } from '../generation/roads.ts'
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

export function routes(world: Kingdom, sites: Location[], roads: Road[], owned: ReadonlyMap<number, Location>, targets: Set<number>, color: PlayerColor) {
  let territory = '', open = '', taken = '', bridges = ''
  const perimeter: string[][] = []
  for (const site of sites) {
    if (!owned.has(site.id)) continue
    const edges = territoryEdges(world, site).map(({ from, to, neighbor }) => {
      const shared = owned.has(neighbor.id)
      const edge = (shared ? [from, to] : boundary(world, from, to)).map(point => plot(project(point)))
      if (!shared) perimeter.push(edge)
      return edge
    })
    territory += 'M' + edges.flatMap(edge => edge.slice(0, -1)).join('L') + 'Z'
  }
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
  const border = perimeterPath(perimeter)
  return `<path fill="${color}" fill-opacity=".12" d="${territory}"/>
    <path stroke="#342333" stroke-opacity=".65" stroke-width="1.5" d="${border}"/>
    <g class="kingdom-dashes">
      <path stroke="#342333" d="${border}"/>
      <path stroke="${color}" d="${border}"/>
    </g>
    <path stroke="#816244" stroke-width="2.7" d="${open}${taken}"/>
    <path stroke="#ffe081" stroke-width="1.75" d="${open}"/>
    <path stroke="#fff9cd" stroke-width="1.2" stroke-dasharray="2 6" d="${open}"/>
    <path stroke="${color}" stroke-opacity=".62" stroke-width="1.55" d="${taken}"/>${bridges}`
}
