import { citySections } from './city-wall.ts'
import { fortSpec, projection, siteSpec, type BuildingCondition, type GameSnapshot, type Level, type Point } from './world.ts'

const svg = 'http://www.w3.org/2000/svg'
type District = { site: Point, level: Level }

function districtRanges(origin: Point, level: Level) {
  const group = document.createElementNS(svg, 'g')
  group.setAttribute('transform', `translate(${origin.x} ${Math.round(origin.y * projection)})`)
  const rings: { shape: SVGEllipseElement, active: (frame: BuildingCondition) => boolean }[] = []
  function ring(point: Point, radius: number, color: string, active: (frame: BuildingCondition) => boolean) {
    const shape = document.createElementNS(svg, 'ellipse')
    shape.setAttribute('cx', String(point.x))
    shape.setAttribute('cy', String(point.y * projection))
    shape.setAttribute('rx', String(radius))
    shape.setAttribute('ry', String(radius * projection))
    shape.setAttribute('stroke', color)
    group.append(shape)
    rings.push({ shape, active })
  }
  for (const [i, site] of [...level.buildings, ...level.towers].entries()) {
    const spec = siteSpec(level, i)
    const garrison = site.buildingId !== undefined && !('garrison' in site) ? spec.garrison : site.garrison
    const alive = (frame: BuildingCondition) => frame.hp[i] > 0
    if (garrison) ring(site, garrison.range, '#ffeb38', alive)
    if ('bombard' in spec && spec.bombard) ring(site, spec.bombard.range, '#ff426e', alive)
    if ('support' in spec && spec.support) ring(site, spec.support.range, spec.support.kind === 'heal' ? '#51ff74' : '#35eaff', alive)
  }
  const { fort, cityWall } = level
  if (fort) {
    const garrison = fort.buildingIds && !('garrison' in fort) ? fortSpec(level.race, fort, 'rampart').garrison : fort.garrison
    if (garrison) fort.walls.forEach((wall, i) => ring(wall, garrison.range, '#ff9e38', frame => frame.wallHp[i] > 0))
  }
  if (cityWall?.garrison) {
    for (const wall of citySections(cityWall)) {
      if (wall.post) ring(wall, cityWall.garrison.range, '#ff9e38', ({ cityWall }) =>
        !!cityWall?.hp[wall.index] && !cityWall.open[wall.index])
    }
  }
  function update(frame: BuildingCondition) {
    for (const { shape, active } of rings) {
      const display = active(frame) ? '' : 'none'
      if (shape.style.display !== display) shape.style.display = display
    }
  }
  return { group, update }
}

export function createDebugRanges(plane: HTMLElement) {
  const overlay = document.createElementNS(svg, 'svg')
  overlay.id = 'debug-rings'
  overlay.setAttribute('aria-hidden', 'true')
  plane.append(overlay)
  const layers = new Map<Level, ReturnType<typeof districtRanges>>()
  function show(site: Point, level: Level, frame: GameSnapshot) {
    let layer = layers.get(level)
    if (!layer) {
      layer = districtRanges(site, level)
      layers.set(level, layer)
      overlay.append(layer.group)
    }
    layer.update(frame)
  }
  function draw(site: Point, level: Level, frame: GameSnapshot, districts?: ReadonlyMap<number, District>) {
    for (const [key, layer] of layers) {
      if (key === level || frame.neighbors?.some(({ id }) => districts?.get(id)?.level === key)) continue
      layer.group.remove()
      layers.delete(key)
    }
    show(site, level, frame)
    for (const neighbor of frame.neighbors ?? []) {
      const district = districts?.get(neighbor.id)
      if (district) show(district.site, district.level, neighbor.frame)
    }
  }
  return { draw, remove: () => overlay.remove() }
}
