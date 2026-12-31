import { bombard } from '../content/bombard.ts'
import { siteTactics } from '../content/battle-rules.ts'
import { supportRange } from '../content/building-definitions.ts'
import type { BattleInput } from './battle-input.ts'
import type { GuardSnapshot, Point, Site, SiteEffect } from '../world.ts'
import type { createGrid } from './grid.ts'
import { inSupportRange } from './support-rules.ts'

export function createSiteTactics(level: BattleInput, sites: readonly Site[], hp: readonly number[]) {
  const effects = new Map<number, SiteEffect>()
  const wards = new Map<number, number>()
  const chargedBy = level.guards.map(() => -1)
  const firstTower = level.buildings.length
  for (const [site, building] of sites.entries()) {
    if (!hp[site] || level.sites[site].tactic !== 'ward') continue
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
    if (level.sites[site]?.tactic !== 'gust') return false
    if (!effects.has(site)) effects.set(site, { kind: 'gust', site, until: tick + siteTactics.gustTicks })
    return active(site, tick)
  }

  function damaged(site: number, tick: number, x: number, y: number, source: Point | undefined): void {
    if (effects.has(site)) return
    if (level.sites[site].tactic === 'volley' && level.sites[site].garrison) {
      effects.set(site, { kind: 'volley', site, until: tick + siteTactics.volleyTicks })
    } else if (level.sites[site].tactic === 'cinders') {
      const mill = sites[site]
      const dx = (source?.x ?? x) - mill.x, dy = (source?.y ?? y) - mill.y
      const distance = Math.hypot(dx, dy)
      const { radius } = level.sites[site]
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
    if (site === undefined) return false
    wards.delete(guard)
    effects.delete(site)
    return !!hp[site]
  }

  function fallen(guard: number): void {
    chargedBy[guard] = -1
  }

  function charge(guard: number, point: Point, tick: number): void {
    if (recoveryBonus(guard, point, tick)) return
    const tower = level.towers.findIndex((tower, i) => {
      const site = firstTower + i
      const support = level.towerRules[i].support
      return level.sites[site].tactic === 'charge' && hp[site] && !effects.has(site)
        && support?.kind === 'recovery' && inSupportRange(tower, point, support.range)
    })
    if (tower < 0) return
    const site = firstTower + tower
    chargedBy[guard] = site
    effects.set(site, { kind: 'charge', site, guard, until: tick + siteTactics.chargeTicks })
  }

  function recoveryBonus(guard: number, point: Point, tick: number): number {
    const site = chargedBy[guard]
    const support = level.towerRules[site - firstTower]?.support
    return support?.kind === 'recovery' && active(site, tick) && inSupportRange(sites[site], point, support.range) ? support.ticks : 0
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
        || !guards[effect.guard].hp || !recoveryBonus(effect.guard, guards[effect.guard], tick))) {
        visible.push({ kind: 'spentCharge', site: effect.site, until: effect.until })
      } else if (active(effect.site, tick)) visible.push(effect)
    }
    return visible
  }

  function save() {
    return { effects: [...effects.values()], chargedBy: Int32Array.from(chargedBy) }
  }

  function restore(saved: ReturnType<typeof save>) {
    if (saved.chargedBy.length !== chargedBy.length) throw new RangeError('Saved guard tactics do not match this settlement.')
    effects.clear()
    wards.clear()
    for (const effect of saved.effects) {
      effects.set(effect.site, effect)
      if (effect.kind === 'ward') wards.set(effect.guard, effect.site)
    }
    for (const [i, site] of saved.chargedBy.entries()) chargedBy[i] = site
  }

  return { gust, damaged, reprisal, ward, fallen, charge, recoveryBonus, cinders, cinderTicks, snapshot, save, restore }
}
