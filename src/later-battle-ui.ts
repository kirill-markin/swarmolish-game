import { settlementMoat } from './city-moat.ts'
import type { DefensePreview } from './input/brush.ts'
import { biomeFor } from './content/biomes.ts'
import { unitFor } from './content/units.ts'
import { buildingName, unitName } from './locale/en/content.ts'
import { groundHint, iceWall } from './locale/en/game.ts'
import { drawBy, drawOutside, reserveStatus } from './locale/en/defenses.ts'
import { protectedBrush } from './simulation/enclosures.ts'
import { distanceToSegmentSquared } from './terrain.ts'
import { overlapsWater } from './fort.ts'
import { deployed } from './battle-counts.ts'
import { siteFootprint, siteSpec, stepMs, type GameSnapshot, type Level, type Point } from './world.ts'

export { settlementMoat }
export { readiness, statusLabel, showStatus } from './input/hotbar-status.ts'
export { spellDetails, spellStatus, kingdomStatus, isLegendary, overviewSpell } from './input/spells.ts'
export { aimKingdom } from './input/kingdom-aim.ts'
export { aimSpell } from './input/spell-aim.ts'
export { uploadFoundations, propProfile, basaltProfile, sailProfile } from './rendering/foundations.ts'
export { createDefenses } from './rendering/defenses.ts'
export { drawLabels } from './rendering/combat-labels.ts'
export { projectSites, standingFrame, collapseFrame, drawSiteEffects } from './rendering/site-art.ts'
export { drawProjectiles, drawPulses } from './rendering/projectiles.ts'
export { drawMagic } from './rendering/magic.ts'
export { drawColossusAura } from './rendering/colossus-aura.ts'
export { drawHealth, drawSupport } from './rendering/support.ts'

function trainingBucket(frame: GameSnapshot | undefined, reserve: number): number | undefined {
  const ticks = frame?.training[reserve]
  if (!ticks) return
  return ticks > 0 ? Math.ceil(ticks * (stepMs / 1000)) : ticks
}

export function hoverChanged(current: GameSnapshot, previous: GameSnapshot | undefined, { district, reserve }: DefensePreview) {
  if (district !== undefined) {
    const next = current.neighbors?.find(d => d.id === district)?.frame
    const prior = previous?.neighbors?.find(d => d.id === district)?.frame
    if (!next || !prior) return next !== prior || current.district === district
    if (next.guards.length !== prior.guards.length || next.hp.some((life, i) => !life && prior.hp[i]) || next.guards.some((g, i) => {
      const before = prior.guards[i]
      return Boolean(g.hp) !== Boolean(before?.hp) || (g.hp && (g.x !== before?.x || g.y !== before?.y || !!g.airborne !== !!before?.airborne))
    })) return true
    current = next
    previous = prior
  }
  return current.wallRevision !== previous?.wallRevision || current.magic?.length !== previous?.magic?.length
    || (reserve !== undefined && (trainingBucket(current, reserve) !== trainingBucket(previous, reserve)
      || deployed(current, reserve) !== deployed(previous, reserve)))
}

export function previewDefenses(level: Level, current: GameSnapshot | undefined, x: number, y: number, size: number) {
  function guardName(index: number) {
    const { race, id } = level.guards[index].creature
    return unitName(unitFor(race, id))
  }
  const touches = (point: Point, targetRadius: number) => (point.x - x) ** 2 + (point.y - y) ** 2 < (targetRadius + size) ** 2
  if (current?.magic?.some(zone => zone.kind === 'iceWall' && zone.end &&
    distanceToSegmentSquared({ x, y }, zone, zone.end) < (zone.radius + size) ** 2)) return { action: iceWall }
  const portal = current?.magic?.some(zone => zone.kind === 'portal' && (zone.x - x) ** 2 + (zone.y - y) ** 2 <= zone.radius ** 2)
  const siteIndex = [...level.buildings, ...level.towers].findIndex((p, i) => current?.hp[i] !== 0 && touches(p, siteFootprint(p, siteSpec(level, i)).radius))
  if (siteIndex >= 0) {
    const building = buildingName(siteSpec(level, siteIndex))
    const protectedSite = !portal && protectedBrush(level, current, x, y, size)
    const post = siteIndex < level.buildings.length ? level.towers.length + siteIndex : siteIndex - level.buildings.length
    const reserve = level.guards.findIndex(home => home.reserveFor === post)
    if (reserve < 0) {
      const action = drawBy(building, protectedSite)
      return { action, site: siteIndex }
    }
    const name = guardName(reserve)
    const bucket = trainingBucket(current, reserve)
    const count = deployed(current, reserve)
    return { action: reserveStatus(building, name, bucket, count), reserve, site: siteIndex }
  }
  if (current) {
    const index = current.guards.findIndex((guard, i) => guard.hp && !guard.airborne && touches(guard, level.guards[guard.template ?? i].creature.body.radius))
    if (index >= 0) return drawBy(guardName(current.guards[index].template ?? index))
  }
  const { fort } = level
  if (fort) {
    const moat = settlementMoat(fort, level.buildings[fort.keep], level.cityWall)
    if (moat && overlapsWater(moat, x, y, size)) {
      return groundHint(biomeFor(level.biome).landscape.liquid)
    }
  }
  if (fort || level.cityWall) {
    return { action: !portal && protectedBrush(level, current, x, y, size) ? drawOutside : '' }
  }
  return ''
}
