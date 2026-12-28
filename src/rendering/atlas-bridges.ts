import { projection, type Point } from '../world.ts'

export function project({ x, y }: Point): Point {
  return { x, y: y * projection }
}

export function plot({ x, y }: Point) {
  return Math.round(x * 10) / 10 + ',' + Math.round(y * 10) / 10
}

const linePath = (points: Point[]) => 'M' + points.map(plot).join('L')
const polygon = (points: Point[], color: string) => `<path fill="${color}" d="${linePath(points)}Z"/>`
const stroke = (path: string, color: string, width: number) => `<path stroke="${color}" stroke-width="${width}" d="${path}"/>`
const shift = ({ x, y }: Point, dx: number, dy: number) => ({ x: x + dx, y: y + dy })

export function bridge(span: Point[], route: string) {
  const points = span.map(project)
  const sections = points.map((point, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const width = 4.7 - .8 * Number(i === 0 || i === points.length - 1)
    const dx = (a.y - b.y) * width / length, dy = (b.x - a.x) * width / length
    const lift = Math.min(4, Math.hypot(point.x - points[0].x, point.y - points[0].y) * .48,
      Math.hypot(point.x - points.at(-1)!.x, point.y - points.at(-1)!.y) * .48)
    return { point, dx, dy, lift }
  })
  const a = sections.map(({ point, dx, dy, lift }) => shift(point, dx, dy - lift))
  const b = sections.map(({ point, dx, dy, lift }) => shift(point, -dx, -dy - lift))
  const ring = [...a, ...b.toReversed()]
  let piers = '', planks = '', grain = '', posts = '', tops = ''
  for (let i = 1; i < sections.length - 1; i++) {
    const { lift } = sections[i]
    planks += linePath([a[i], b[i]])
    grain += linePath([shift(a[i], .6, .6), shift(b[i], .6, .6)])
    if (i % 3 !== 1 || lift < 1.5) continue
    for (const point of [a[i], b[i]]) {
      const foot = shift(point, .6, lift + 3.4)
      piers += polygon([shift(point, -1.7, 0), shift(point, 1.6, 0), shift(foot, 1.6, 0), shift(foot, -1.7, 0)], '#5c4b50')
      piers += stroke(linePath([shift(point, -.9, 0), shift(foot, -.9, 0)]), '#9f8b71', 1)
      posts += linePath([shift(point, 0, .8), shift(point, 0, -2.7)])
      tops += linePath([shift(point, -.5, -2.8), shift(point, .5, -2.8)])
    }
  }
  const rails = linePath(a.map(p => shift(p, 0, -2.1))) + linePath(b.map(p => shift(p, 0, -2.1)))
  const center = sections.map(({ point, lift }) => shift(point, 0, -lift))
  return polygon(ring.map(p => shift(p, 2.8, 6)), '#29202c55') + piers
    + polygon(ring.map(p => shift(p, 0, 1.8)), '#563743')
    + polygon([...a, ...a.toReversed().map(p => shift(p, 0, 2.2))], '#704434')
    + polygon([...b, ...b.toReversed().map(p => shift(p, 0, 2.2))], '#704434')
    + polygon(ring, '#c18b56')
    + stroke(grain, '#e3b478', .65) + stroke(planks, '#80513b', .72)
    + (route ? stroke(linePath(center), route, 1.4) : '')
    + stroke(rails, '#57383b', 1.65) + stroke(rails, '#e4af72', .75)
    + stroke(posts, '#6d493e', 1.6) + stroke(tops, '#ffe1a0', .8)
}
