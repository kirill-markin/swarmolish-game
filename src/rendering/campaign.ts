import type { Kingdom, Location } from '../generation/campaign.ts'
import { bridgeSpans } from '../generation/roads.ts'
import { projection, type Point } from '../world.ts'
import { pixels } from './pixels.ts'

function plot({ x, y }: Point) {
  return Math.round(x * 10) / 10 + ',' + Math.round(y * projection * 10) / 10
}

export function routes(world: Kingdom, sites: Location[], owned: ReadonlyMap<number, Location>, targets: Set<number>) {
  let territory = '', border = '', roads = '', open = '', taken = '', bridges = '', goldBridges = '', ownedBridges = ''
  for (const site of sites) {
    const { x, y, id } = site
    if (owned.has(id)) {
      const neighbors = world.neighbors(site)
      const corners = neighbors.map((a, i) => {
        const b = neighbors[(i + 1) % 6]
        return plot({ x: (x + a.x + b.x) / 3, y: (y + a.y + b.y) / 3 })
      })
      territory += 'M' + corners.join('L') + 'Z'
      neighbors.forEach((neighbor, i) => {
        if (!owned.has(neighbor.id)) border += 'M' + corners[(i + 5) % 6] + 'L' + corners[i]
      })
    }
    for (const road of world.roads(site)) {
      const { a, b: other, via } = road
      if (id !== a.id) continue
      const path = `M${plot(a)}Q${plot(via)} ${plot(other)}`
      const crossing = bridgeSpans(road, world.river).map(span => 'M' + span.map(plot).join('L')).join('')
      bridges += crossing
      if (owned.has(id) && owned.has(other.id)) {
        taken += path
        ownedBridges += crossing
      } else if ((owned.has(id) && targets.has(other.id)) || (owned.has(other.id) && targets.has(id))) {
        open += path
        goldBridges += crossing
      } else roads += path
    }
  }
  return `<path fill="#24dab855" d="${territory}"/>
    <path stroke="#105958" stroke-width="3" d="${border}"/>
    <path stroke="#7fffea" stroke-width="1.5" d="${border}"/>
    <path stroke="#562c2d99" stroke-width="4" d="${roads}"/>
    <path stroke="#dbaf74" stroke-width="2" d="${roads}"/>
    <path stroke="#62373a" stroke-width="6" d="${open}${taken}"/>
    <path stroke="#ffda71" stroke-width="4" d="${open}"/>
    <path stroke="#fff9cd" stroke-width="2" stroke-dasharray="3 6" d="${open}"/>
    <path stroke="#73ffe1" stroke-width="3" d="${taken}"/>
    <path stroke="#442b31" stroke-width="10" stroke-linecap="butt" d="${bridges}"/>
    <path stroke="#c38650" stroke-width="7" stroke-linecap="butt" d="${bridges}"/>
    <path stroke="#734432" stroke-width="7" stroke-linecap="butt" stroke-dasharray="1 2.5" d="${bridges}"/>
    <path stroke="#fff195" stroke-width="2" stroke-dasharray="3 4" d="${goldBridges}"/>
    <path stroke="#73ffe1" stroke-width="2" d="${ownedBridges}"/>`
}

function sprite({ race, kind }: Location, cleared: boolean) {
  const { box, oval, canvas } = pixels(40, 36)
  const demon = race === 'demons'
  const roof = cleared ? '#20b69d' : demon ? '#e9512d' : kind === 'Farmstead' ? '#dc9133' : kind === 'Town' ? '#4572ab' : '#cc3f38'
  const light = cleared ? '#87ffe4' : demon ? '#ffa82d' : kind === 'Town' ? '#89d7fc' : '#ffba63'
  const wall = demon ? '#a16b74' : '#ffe3a2'
  const shade = demon ? '#733854' : '#b5805b'
  const edge = '#312239'
  oval(20, 31, 19, 4, '#36243470')
  box(19, 1, 2, 16, edge)
  box(20, 1, 13, 8, edge)
  box(20, 2, 12, 6, roof)
  box(20, 2, 12, 1, '#fff6ad')
  box(22, 4, 3, 2, '#fff6ad')
  function house(x: number, y: number, w: number) {
    box(x - w, y, 2 * w + 1, 32 - y, edge)
    box(x - w + 2, y, 2 * w - 3, 30 - y, wall)
    box(x + 1, y, w - 2, 30 - y, shade)
    for (let i = 0; i <= w + 1; i++) {
      box(x - i, y + i - w, 2 * i + 1, 2, edge)
      if (i > 1) {
        box(x - i + 2, y + i - w, 2 * i - 3, 1, roof)
        box(x - i + 2, y + i - w, 2, 1, light)
      }
    }
    box(x - 1, y + 3, 3, 29 - y, edge)
    box(x + 2, y + 3, 1, 2, '#fff0a5')
    if (demon) for (const side of [-1, 1]) {
      box(x + w * side - 1, y - 4, 2, 6, edge)
      box(x + w * side - 1, y - 4, 1, 3, '#ffa631')
    }
  }
  if (kind === 'Farmstead') {
    for (let i = 0; i < 4; i++) {
      box(2, 24 + i * 2, 28, 2, '#824337')
      box(3, 24 + i * 2, 26, 1, '#ffce67')
    }
    box(27, 16, 5, 9, edge)
    house(24, 23, 9)
    box(2, 29, 13, 2, edge)
    for (const x of [2, 8, 14]) box(x, 27, 2, 6, '#fff1aa')
  } else if (kind === 'Village') {
    house(19, 17, 7)
    house(10, 24, 7)
    house(28, 25, 6)
  } else if (kind === 'Town') {
    house(11, 18, 6)
    house(28, 19, 6)
    house(20, 14, 5)
    box(19, 17, 3, 3, '#ffcf52')
    for (const x of [7, 19, 31]) house(x, 25, 5)
  } else {
    house(20, 16, 7)
    box(5, 22, 30, 11, edge)
    box(6, 24, 28, 7, shade)
    for (const x of [7, 33]) {
      box(x - 5, 14, 11, 18, edge)
      box(x - 3, 16, 7, 14, wall)
      box(x + 1, 16, 3, 14, shade)
      box(x - 1, 19, 2, 5, edge)
      for (const dx of [-5, -1, 3]) {
        box(x + dx, 11, 3, 5, edge)
        box(x + dx + 1, 12, 1, 4, roof)
      }
      if (demon) box(x - 1, 7, 2, 7, '#ff982b')
    }
    box(15, 23, 10, 9, wall)
    box(17, 25, 6, 7, edge)
    box(18, 27, 4, 5, roof)
  }
  return canvas
}

const icons = new Map<string, HTMLCanvasElement>()
export function marker(site: Location, cleared: boolean) {
  const key = site.kind + site.race + cleared
  if (!icons.has(key)) icons.set(key, sprite(site, cleared))
  const { canvas, ctx } = pixels(40, 36)
  ctx.drawImage(icons.get(key)!, 0, 0)
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}
