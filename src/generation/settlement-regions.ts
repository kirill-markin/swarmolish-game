import { random } from '../random.ts'
import type { Point } from '../world.ts'
import type { Location } from './campaign.ts'
import { ridge, shore } from './roads.ts'

export const regionSize = 640
const half = regionSize / 2
const slots = 16
const cacheLimit = 64
const inset = 41
type Field = (x: number, y: number) => number
type Profile = 'market' | 'pass' | 'farms'
type MakeSite = (col: number, row: number, point: Point, kind: Location['kind']) => Location

export const regionAt = (coordinate: number) => Math.floor((coordinate + half) / regionSize)
export const siteRegion = (site: Location) => ({ x: Math.floor(site.col / slots), y: site.row })

function place(points: readonly Point[], occupied: readonly Location[], height: Field, river: Field,
  spacing: number, score: (point: Point, z: number, bank: number) => number) {
  let best: Point | undefined
  let bestScore = -Infinity
  for (const point of points) {
    const bank = river(point.x, point.y)
    if (bank > -12 || occupied.some(site => Math.hypot(site.x - point.x, site.y - point.y) < spacing)) continue
    const z = height(point.x, point.y)
    const land = Math.max(0, shore + .075 - z) * 8 + Math.max(0, z - ridge) * 7
    const value = score(point, z, bank) - land
    if (value > bestScore) {
      best = point
      bestScore = value
    }
  }
  return best
}

function passScore({ x, y }: Point, height: Field) {
  const high = (dx: number, dy: number) => Math.max(0, height(x + dx, y + dy) - .27)
  const north = high(0, -72), south = high(0, 72)
  const west = high(-72, 0), east = high(72, 0)
  return Math.max(Math.min(north, south) - (west + east) * .2,
    Math.min(west, east) - (north + south) * .2) * 6 + Math.max(north, south, west, east) * 1.4
}

export function settlementRegions(seed: number, height: Field, river: Field, trail: Location[], makeSite: MakeSite) {
  const cache = new Map<string, Location[]>()

  function generate(cx: number, cy: number) {
    const roll = random(seed ^ Math.imul(cx, 0x7feb352d) ^ Math.imul(cy, 0x846ca68b) ^ 0x59217a)
    const home = cx === 0 && cy === 0
    const occupied = home ? [...trail] : []
    const profileRoll = roll(11)
    const profile: Profile = home || profileRoll < 5 ? 'market' : profileRoll < 8 ? 'pass' : 'farms'
    const left = cx * regionSize - half + inset, top = cy * regionSize - half + inset
    const side = regionSize - 2 * inset
    const center = { x: left + 140 + roll(side - 280), y: top + 110 + roll(side - 220) }
    const points = Array.from({ length: 10 * 10 }, (_, i) => ({
      x: left + Math.floor(((i % 10) + roll(100) / 100) * side / 10),
      y: top + Math.floor((Math.floor(i / 10) + roll(100) / 100) * side / 10),
    }))
    function add(point: Point, kind: Location['kind']) {
      occupied.push(makeSite(cx * slots + occupied.length, cy, point, kind))
    }
    const isPass = profile === 'pass'
    const hub = place(points, occupied, height, river, home ? 116 : 0, (point, z, bank) => {
      const distance = Math.hypot(point.x - center.x, point.y - center.y) / 215
      if (isPass) return passScore(point, height) + Math.max(0, 1 - Math.abs(bank + 20) / 45) - distance
      const floodplain = 2.4 * Math.max(0, 1 - Math.abs(bank + 25) / 92) - Math.abs(z - .08) * 2.2
      return (profile === 'market' ? floodplain : -Math.abs(z - .09) * 2.9) - distance
    })
    if (!hub) throw new Error(`No settlement ground in map region ${cx},${cy}`)
    const rank = roll(6)
    add(hub, profile === 'market' ? (rank < 4 ? 'City' : 'Town')
      : isPass ? (rank < 2 ? 'Fortress' : rank < 4 ? 'Stronghold' : 'Castle') : 'Village')

    const count = profile === 'market' ? 5 + roll(4) : isPass ? 2 + roll(4) : 3 + roll(4)
    const north = roll(2) ? -1 : 1
    const reach = isPass ? 300 : profile === 'market' ? 146 : 206
    for (let i = 0; i < count; i++) {
      const distant = i >= count - (home ? 1 : 2)
      const r = distant ? 190 + roll(140) : 36 + roll(reach)
      const angle = roll(360) * Math.PI / 180
      const x = hub.x + Math.cos(angle) * r * (profile === 'market' && !distant ? .65 : 1)
      const y = hub.y + Math.sin(angle) * r + (distant ? 0 : north * 45)
      const point = place(points, occupied, height, river, isPass ? 124 : distant ? 97 : 64, (p, z, bank) =>
        -Math.hypot(p.x - x, p.y - y) / 80 - Math.abs(z - .08)
        + (profile === 'market' && !distant ? .65 * Math.max(0, 1 - Math.abs(bank + 27) / 72) : 0))
      if (point) add(point, profile === 'market' && i === 0 ? 'Town' : roll(4) === 0 ? 'Farmstead' : 'Village')
    }
    return occupied
  }

  function region(cx: number, cy: number) {
    const key = cx + ',' + cy
    let sites = cache.get(key)
    if (!sites) {
      sites = generate(cx, cy)
      if (cache.size >= cacheLimit) cache.delete(cache.keys().next().value!)
      cache.set(key, sites)
    }
    return sites
  }

  function at(col: number, row: number) {
    const cx = Math.floor(col / slots), slot = col - cx * slots
    const opening = !cx && !row ? trail[slot] : undefined
    return opening ?? region(cx, row)[slot]
  }

  function sitesIn(west: number, north: number, east: number, south: number) {
    const sites: Location[] = []
    for (let y = regionAt(north); y <= regionAt(south); y++) {
      for (let x = regionAt(west); x <= regionAt(east); x++) {
        for (const site of region(x, y)) {
          if (site.x >= west && site.x <= east && site.y >= north && site.y <= south) sites.push(site)
        }
      }
    }
    return sites
  }

  return { region, at, sitesIn }
}
