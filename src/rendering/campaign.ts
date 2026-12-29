import { regionalLines } from '../generation/settlement-roads.ts'
import type { Kingdom, Location } from '../generation/campaign.ts'
import { projection, type Point } from '../world.ts'

export function campaignRoutes(layer: Element, plan: Kingdom['plan'], owned: ReadonlyMap<number, Location>, color: string) {
  layer.replaceChildren()
  function path(from: Location, to: Location, points: readonly Point[], crossing: boolean) {
    const a = owned.has(from.id), b = owned.has(to.id)
    if (!a && !b) return
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    line.setAttribute('d', 'M' + points.map(p => p.x + ',' + p.y * projection).join('L'))
    line.setAttribute('stroke', a && b ? color : '#ffe478')
    if (crossing) line.classList.add('crossing')
    layer.append(line)
  }
  for (const { a, b, points } of plan.roads) {
    if (!owned.has(a.id) && !owned.has(b.id)) continue
    for (const line of regionalLines(points, plan.cuts)) path(a, b, line, false)
  }
  for (const { a, b } of plan.crossings) path(a, b, [a, b], true)
}
