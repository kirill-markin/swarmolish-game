import type { Kingdom, Location } from '../generation/campaign.ts'
import { roadSurface, shore } from '../generation/roads.ts'
import { boundary, boundaryCorner } from './atlas-borders.ts'
import { bridge, plot, project } from './atlas-bridges.ts'

export { marker } from './atlas-settlements.ts'

export function routes(world: Kingdom, sites: Location[], owned: ReadonlyMap<number, Location>, targets: Set<number>) {
  let territory = '', border = '', offshore = '', open = '', taken = '', bridges = ''
  for (const site of sites) {
    const { x, y, id } = site
    if (owned.has(id)) {
      const neighbors = world.neighbors(site)
      const corners = neighbors.map((a, i) => {
        const b = neighbors[(i + 1) % 6]
        return boundaryCorner(world, { x: (x + a.x + b.x) / 3, y: (y + a.y + b.y) / 3 })
      })
      const edges = neighbors.map((neighbor, i) => {
        const from = corners[(i + 5) % 6], to = corners[i]
        if (owned.has(neighbor.id)) return [from, to]
        const edge = boundary(world, from, to)
        for (let j = 1; j < edge.length; j++) {
          const a = edge[j - 1], b = edge[j]
          const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2
          const segment = 'M' + plot(project(a)) + 'L' + plot(project(b))
          if (world.height(midX, midY) < shore - .06 || world.river(midX, midY) > 3) offshore += segment
          else border += segment
        }
        return edge
      })
      territory += 'M' + edges.flatMap(edge => edge.slice(0, -1)).map(p => plot(project(p))).join('L') + 'Z'
    }
    for (const road of world.roads(site)) {
      if (id !== road.a.id) continue
      const other = road.b.id
      const { ground, bridges: spans } = roadSurface(road, world.river)
      const captured = owned.has(id) && owned.has(other)
      const reachable = (owned.has(id) && targets.has(other)) || (owned.has(other) && targets.has(id))
      if (captured || reachable) {
        const path = ground.map(segment => 'M' + segment.map(p => plot(project(p))).join('L')).join('')
        if (captured) taken += path
        else open += path
      }
      for (const span of spans) bridges += bridge(span, captured ? '#83ffe0' : reachable ? '#ffeb97' : '')
    }
  }
  return `<path fill="#45d9b8" fill-opacity=".12" d="${territory}"/>
    <path stroke="#173d39" stroke-opacity=".46" stroke-width="2.3" d="${border}"/>
    <path stroke="#8eeace" stroke-opacity=".85" stroke-width=".92" d="${border}"/>
    <path stroke="#8eeace" stroke-opacity=".46" stroke-width=".8" d="${offshore}"/>
    <path stroke="#816244" stroke-width="2.7" d="${open}${taken}"/>
    <path stroke="#ffe081" stroke-width="1.75" d="${open}"/>
    <path stroke="#fff9cd" stroke-width="1.2" stroke-dasharray="2 6" d="${open}"/>
    <path stroke="#83e9cc" stroke-width="1.55" d="${taken}"/>${bridges}`
}
