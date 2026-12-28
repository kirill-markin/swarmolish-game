import { bombard } from '../content/bombard.ts'
import { outposts, siteTactics, supportRange } from '../content/buildings.ts'
import type { GuardSnapshot, Level, Point, Site, SiteEffect } from '../world.ts'
import type { createGrid } from './grid.ts'
import { supportingTower } from './support.ts'

export function createSiteTactics(level: Level, sites: readonly Site[], hp: readonly number[]) {
  const effects = new Map<number, SiteEffect>()
  const wards = new Map<number, number>()
  const chargedBy = level.guards.map(() => -1)
  const firstTower = level.buildings.length
  for (const [site, building] of level.buildings.entries()) {
    if (building.kind !== 'abbey') continue
    let guard = -1, nearest = supportRange ** 2
    for (const [i, home] of level.guards.entries()) {
      if (home.reserveFor !== undefined || wards.has(i)) continue
      const distance = (home.x - building.x) ** 2 + (home.y - building.y) ** 2
      if (distance > nearest) continue
      guard = i
      nearest = distance
    }
    if (guard < 0) continue
    wards.set(guard, site)
    effects.set(site, { kind: 'ward', site, guard, until: Infinity })
  }
  const slowed = new Set<number>()

  function gust(site: number, tick: number): boolean {
    if (level.race !== 'humans' || level.towers[site - firstTower]?.kind !== 'mill') return false
    if (!effects.has(site)) effects.set(site, { kind: 'gust', site, until: tick + siteTactics.gustTicks })
    return active(site, tick)
  }

  function damaged(site: number, tick: number, x: number, y: number, source: Point | undefined): void {
    if (effects.has(site)) return
    if (level.buildings[site]?.kind === 'manor' && sites[site].garrison) {
      effects.set(site, { kind: 'volley', site, until: tick + siteTactics.volleyTicks })
    } else if (level.race === 'demons' && level.towers[site - firstTower]?.kind === 'mill') {
      const mill = sites[site]
      const dx = (source?.x ?? x) - mill.x, dy = (source?.y ?? y) - mill.y
      const distance = Math.hypot(dx, dy)
      const { radius } = outposts.mill
      const point = distance ? { x: mill.x + dx * radius / distance, y: mill.y + dy * radius / distance }
        : { x: mill.x + radius, y: mill.y }
      effects.set(site, { kind: 'cinders', site, point, until: tick + siteTactics.cinderTicks })
    }
  }

  function active(site: number, tick: number): boolean {
    return !!hp[site] && (effects.get(site)?.until ?? 0) > tick
  }

  function reprisal(site: number, tick: number): boolean {
    const effect = effects.get(site)
    return effect?.kind === 'volley' && effect.until === tick
  }

  function ward(guard: number): boolean {
    const site = wards.get(guard)
    if (site === undefined || !hp[site]) return false
    wards.delete(guard)
    effects.delete(site)
    return true
  }

  function charge(guard: number, point: Point, tick: number): void {
    if (recoveringFaster(guard, point, tick)) return
    const tower = supportingTower(level, hp, 'arsenal', point, i => !effects.has(firstTower + i))
    if (tower < 0) return
    const site = firstTower + tower
    chargedBy[guard] = site
    effects.set(site, { kind: 'charge', site, guard, until: tick + siteTactics.chargeTicks })
  }

  function recoveringFaster(guard: number, point: Point, tick: number): boolean {
    const site = chargedBy[guard]
    return active(site, tick) && (sites[site].x - point.x) ** 2 + (sites[site].y - point.y) ** 2 <= supportRange ** 2
  }

  function cinders(tick: number, units: Float32Array, grid: ReturnType<typeof createGrid>): ReadonlySet<number> {
    slowed.clear()
    for (const effect of effects.values()) {
      if (effect.kind !== 'cinders' || !active(effect.site, tick)) continue
      const { x, y } = effect.point
      for (const i of grid.within(units, x, y, bombard.blastRadius)) slowed.add(i)
    }
    return slowed
  }

  function cinderTicks(tick: number, x: number, y: number): number {
    let remaining = 0
    for (const effect of effects.values()) {
      if (effect.kind === 'cinders' && hp[effect.site] && effect.until - tick > remaining
        && (effect.point.x - x) ** 2 + (effect.point.y - y) ** 2 <= bombard.blastRadius ** 2) {
        remaining = effect.until - tick
      }
    }
    return remaining
  }

  function snapshot(tick: number, guards: readonly GuardSnapshot[]): SiteEffect[] {
    const visible: SiteEffect[] = []
    for (const effect of effects.values()) {
      if (!hp[effect.site]) continue
      if (effect.kind === 'charge' && (chargedBy[effect.guard] !== effect.site
        || !guards[effect.guard].hp || !recoveringFaster(effect.guard, guards[effect.guard], tick))) {
        visible.push({ kind: 'spentCharge', site: effect.site, until: effect.until })
      } else if (active(effect.site, tick)) visible.push(effect)
    }
    return visible
  }

  return { gust, damaged, reprisal, ward, charge, recoveringFaster, cinders, cinderTicks, snapshot }
}
