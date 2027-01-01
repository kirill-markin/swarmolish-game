import { materialBurn } from '../content/matchups.ts'
import type { Point, Site, SiteEffect } from '../world.ts'
import type { BattleInput } from './battle-input.ts'
import type { Magic } from './spell-effects.ts'

export type TowerMagic = () => Pick<Magic, 'frozen' | 'intercept'> | undefined

type Fire = { source: Point, next: number, until: number, damage: number, interval: number }

type Consequences = {
  damage: (target: number, amount: number, source: Point, kind: 'fire' | 'blast') => void
  crush: (point: Point, radius: number, damage: number) => void
  scorch: (point: Point, radius: number) => void
}

const lavaTicks = 90
const cellSize = 96
const cell = (x: number) => Math.floor(x / cellSize)
const key = (x: number, y: number) => y * 65536 + x

export function createSiteTactics(level: BattleInput, sites: readonly Site[], hp: readonly number[]) {
  const effects: SiteEffect[] = []
  const fires = new Map<number, Fire>()
  const sparks = new Map<number, number>()
  const kindled = new Set<number>()
  const cells = new Map<number, number[]>()
  let reach = 0

  // Quiet settlements need no spatial index for fire and blast propagation.
  function indexSites() {
    for (const [i, site] of sites.entries()) {
      reach = Math.max(reach, level.sites[i].radius)
      const id = key(cell(site.x), cell(site.y))
      const row = cells.get(id)
      if (row) row.push(i)
      else cells.set(id, [i])
    }
  }

  function neighbors(source: number, radius: number, visit: (target: number) => void) {
    if (!cells.size) indexSites()
    const { x, y } = sites[source]
    const search = radius + reach
    for (let cy = cell(y - search); cy <= cell(y + search); cy++) {
      for (let cx = cell(x - search); cx <= cell(x + search); cx++) {
        const bucket = cells.get(key(cx, cy))
        if (!bucket) continue
        for (const target of bucket) {
          if (target === source || !hp[target]) continue
          const to = sites[target]
          if ((to.x - x) ** 2 + (to.y - y) ** 2 <= (radius + level.sites[target].radius) ** 2) visit(target)
        }
      }
    }
  }

  function burning(tick: number) {
    const remaining = Array<number>(sites.length).fill(0)
    for (const [site, fire] of fires) remaining[site] = fire.until - tick
    return remaining
  }

  function ignite(site: number, tick: number, x: number, y: number) {
    if (!hp[site]) return
    const burn = materialBurn(level.sites[site].material)
    if (!burn) return
    const until = tick + burn.duration
    const current = fires.get(site)
    if (current) {
      current.until = until
      return
    }
    const { damage, interval } = burn
    fires.set(site, { source: { x, y }, next: tick + interval, until, damage, interval })
    // Each roof propagates once per fire, even when two burning neighbors feed each other.
    if (kindled.has(site)) return
    kindled.add(site)
    sparks.set(site, tick + 12)
  }

  function destroy(site: number, tick: number, sourceX: number, sourceY: number) {
    fires.delete(site)
    const { tactic, radius } = level.sites[site]
    const { x, y } = sites[site]
    if (tactic === 'explosive') {
      effects.push({ site, kind: 'explosion', point: { x, y }, until: tick + 12, radius: 78 })
    } else if (tactic === 'beam' || tactic === 'magma' || tactic === 'collapse') {
      const angle = Math.atan2(sourceY - y, sourceX - x)
      const point = { x: x + Math.cos(angle) * (radius + 12), y: y + Math.sin(angle) * (radius + 12) }
      effects.push({ site, kind: 'fall', point, until: tick + 27, radius: 32 })
    }
  }

  function beam(site: number, tick: number, point: Point, intensity: number) {
    effects.push({ site, kind: 'beam', point, until: tick + 5, radius: intensity })
  }

  function lava(site: number, tick: number, point: Point, radius: number) {
    effects.push({ site, kind: 'lava', point, until: tick + lavaTicks, radius })
  }

  function advance(tick: number, actions: Consequences) {
    if (!fires.size && !sparks.size && !effects.length) return
    for (const [site, fire] of fires) {
      if (tick === fire.next) {
        fire.next += fire.interval
        actions.damage(site, fire.damage, fire.source, 'fire')
      }
      if (tick >= fire.until) fires.delete(site)
    }
    for (const [site, at] of sparks) {
      if (tick < at) break
      sparks.delete(site)
      const { x, y } = sites[site]
      neighbors(site, level.sites[site].radius + 25, target => {
        if (!kindled.has(target)) ignite(target, tick, x, y)
      })
    }
    if (!sparks.size && kindled.size) kindled.clear()
    // New explosions started by these hits must wait for their own warning.
    for (let i = effects.length - 1; i >= 0; i--) {
      const { site, kind, point, until, radius } = effects[i]
      if (tick < until) {
        if (kind === 'lava' && until - tick < lavaTicks && (until - tick) % 10 === 0) actions.scorch(point, radius)
        continue
      }
      effects.splice(i, 1)
      if (kind === 'explosion') {
        neighbors(site, radius, target => {
          actions.damage(target, level.sites[target].tactic === 'explosive' ? hp[target] : 900, point, 'blast')
          ignite(target, tick, point.x, point.y)
        })
        actions.crush(point, radius, 150)
      } else if (kind === 'fall') actions.crush(point, radius, 240)
    }
  }

  function save() {
    return { fires: structuredClone(fires), effects: effects.slice(), sparks: [...sparks], kindled: [...kindled] }
  }

  function restore(saved: ReturnType<typeof save>) {
    for (const [site, fire] of saved.fires) fires.set(site, { ...fire })
    for (const effect of saved.effects) effects.push(effect)
    for (const [site, at] of saved.sparks) sparks.set(site, at)
    for (const site of saved.kindled) kindled.add(site)
  }

  return { ignite, burning, destroy, beam, lava, advance, snapshot: () => effects.slice(), save, restore }
}
