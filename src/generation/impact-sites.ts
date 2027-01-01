import { citySections, sectionGeometry } from '../city-wall.ts'
import { fortGeometry, worldPoint, type Wall } from '../fort.ts'
import { keepGate } from '../simulation/enclosures.ts'
import { siteFootprint, siteSpec, type Level, type Point } from '../world.ts'
import { hitBy, intersectsDisk, intersectsPolygon, touches, type Scar, type SurveyedScar } from './scars.ts'
import { settlementRoutes } from './settlement-plan.ts'
import { builtSite, districtBounds } from './settlement-size.ts'
import type { GeneratedWorld } from './world-network.ts'
import { cliffRidge, ridgeHit } from './world-scenery.ts'
import { settlementLayout, type RecordedDistrict } from './world-settlements.ts'

export function hitsSettlement(scar: Scar, origin: Point, level: Level): boolean {
  const { buildings, towers, fort, cityWall } = level
  for (let i = 0; i < buildings.length + towers.length; i++) {
    const site = buildings[i] ?? towers[i - buildings.length]
    const { radius } = siteFootprint(site, siteSpec(level, i))
    if (intersectsDisk(scar, origin.x + site.x, origin.y + site.y, radius)) return true
  }
  function hitsWall(wall: Wall, geometry: ReturnType<typeof fortGeometry>) {
    const center = { x: origin.x + wall.x, y: origin.y + wall.y }
    const dx = (wall.vertical ? geometry.thickness : geometry.span) / 2
    const dy = (wall.vertical ? geometry.span : geometry.thickness) / 2
    const corner = (x: number, y: number) => worldPoint(center, center.x + x, center.y + y, geometry)
    return intersectsPolygon(scar, [corner(-dx, -dy), corner(dx, -dy), corner(dx, dy), corner(-dx, dy)])
  }
  if (fort) {
    const geometry = fortGeometry(fort)
    if (fort.walls.some(wall => hitsWall(wall, geometry)) || hitsWall(keepGate(level), geometry)) return true
  }
  return !!cityWall && citySections(cityWall).some(wall => hitsWall(wall, sectionGeometry(wall)))
}

export function surveyImpacts(world: GeneratedWorld, recorded: RecordedDistrict | undefined, impacts: readonly Scar[]): SurveyedScar[] {
  const strikes = impacts.map(impact => ({ ...impact, destroyed: new Array<number>() }))
  for (const site of world.sites) {
    if (world.impacts.lost.has(site.id)) continue
    const { x, y } = site
    let level: Level | undefined = recorded?.id === site.id ? recorded : undefined
    const { width, height } = level ?? districtBounds(site)
    const first = strikes.find(scar => {
      if (!touches(scar, x - width / 2, y - height / 2, x + width / 2, y + height / 2)) return false
      // The unbuilt opening clearing has no structures to test.
      if (!site.id && !site.town && !level?.buildings.length && !level?.towers.length) return hitBy(scar, x, y)
      // A Metropolis can have hundreds of lots. Its street survey already
      // fixes the keep and each wall section, so direct hits need no lots.
      if (!level && site.kind === 'Metropolis') {
        const { keep, cityWall } = settlementRoutes(world, builtSite(site))
        const covered = (p: Point) => hitBy(scar, x + p.x, y + p.y)
        if (covered(keep) || cityWall && citySections(cityWall).some(covered)) return true
      }
      level ??= settlementLayout(world, site, recorded)
      if (level.cityWall?.cliff) {
        const ridge = cliffRidge(world.ridges, site)
        if (ridge && ridgeHit(ridge, scar)) return true
      }
      return hitsSettlement(scar, site, level)
    })
    first?.destroyed.push(site.id)
  }
  return strikes
}
