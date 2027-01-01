import { belt, core, districtAt, north, sideStart, south, wardCount, type CitySection } from '../city-wall.ts'
import type { OutpostSpec } from '../content/buildings.ts'
import type { CityWall } from '../fort.ts'
import { distanceToSegmentSquared, type Street } from '../terrain.ts'
import type { Point } from '../world.ts'
import type { SettlementLot } from './settlement-lots.ts'
import { squareKind, squarePoint } from './settlement-squares.ts'
import type { WorldSite } from './world-network.ts'

type Available = (p: Point, radius: number, frontage: Point) => boolean
const squared = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
const directions = Array.from({ length: 16 }, (_, i) => ({ x: Math.cos(i * Math.PI / 8), y: Math.sin(i * Math.PI / 8) }))

// Try the inside of each corner first. Short bevels can share a single tower.
export function cornerTowers(city: CityWall, sections: CitySection[], streets: Street[], lots: SettlementLot[], available: Available) {
  const outer = sideStart(city, 4)
  const middle = outer + wardCount(city.growthSide)
  const faces = streets.map((s, street) => ({ ...s, street, dx: s.b.x - s.a.x, dy: s.b.y - s.a.y }))
  function reserve(turn: Point, zone: number) {
    if (lots.some(lot => lot.battery && !lot.suburb && squared(lot, turn) < 106 ** 2)) return
    const roads = faces.filter(s => distanceToSegmentSquared(turn, s.a, s.b) <= 236 ** 2)
    if (!roads.length) return
    for (const distance of [54, 68, 84, 106, 132]) {
      for (const dir of directions) {
        const p = { x: turn.x + dir.x * distance, y: turn.y + dir.y * distance }
        if (!(districtAt(city, p.x, p.y) & zone)) continue
        let nearest = 103 ** 2, frontage: Point | undefined, street = -1
        for (const { a, dx, dy, street: index } of roads) {
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)))
          const x = a.x + dx * t, y = a.y + dy * t
          const d = (p.x - x) ** 2 + (p.y - y) ** 2
          if (d >= nearest) continue
          nearest = d
          frontage = { x, y }
          street = index
        }
        if (!frontage || !available(p, 22, frontage)) continue
        lots.push({ ...p, street, frontage, radius: 22, suburb: false, battery: lots.length % 2 ? 'bombard' : 'watchtower' })
        return
      }
    }
  }
  function ring(start: number, end: number, zone: number) {
    for (let i = start; i < end; i++) {
      const a = sections[i === start ? end - 1 : i - 1], b = sections[i]
      if (a.side !== b.side || a.straight !== b.straight) reserve({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, zone)
    }
  }
  ring(0, outer, north | south | core)
  if (city.bastion) {
    ring(outer, middle, core)
    ring(middle, middle + sideStart(belt(city), 4), south)
  }
}

// Producers face south. Give them a row beside the drill yard with their exits on the paving.
export function barracksRow(streets: Street[], lots: SettlementLot[], available: Available) {
  for (const [street, s] of streets.entries()) {
    if (squareKind(s) !== 'parade') continue
    const length = Math.sqrt(squared(s.a, s.b))
    const row: SettlementLot[] = []
    for (let d = 0; d <= length; d += 78) {
      const frontage = squarePoint(s, d / length, 0)
      const p = squarePoint(s, d / length, -s.radius - 36)
      if (available(p, 30, frontage)) row.push({ ...p, street, frontage, radius: 30, suburb: false, battery: 'barracks' })
      if (row.length === 4) break
    }
    if (row.length < 2) continue
    lots.push(...row)
    return
  }
}

// Sample beyond the dry settlement clearing, including the coast and the foot of a ridge.
export function noteShorelines(lots: SettlementLot[], edge: number, dry: (p: Point, margin: number) => boolean) {
  const reach = edge + 220
  const shores = directions.filter(d => !dry({ x: reach * d.x, y: reach * d.y }, 20))
  for (const p of lots) {
    if (shores.some(d => p.x * d.x + p.y * d.y >= edge * .46)) p.shoreline = true
  }
}

// Reuse the existing town garrison. Only larger cities can buy extra batteries for remote streets.
export function defendSuburbs(site: WorldSite, occupied: SettlementLot[], choices: OutpostSpec[]) {
  const batteries = occupied.filter(lot => lot.battery && lot.battery !== 'barracks')
  const { bank, landmark } = site
  const town = site.footprint.scale === 'town'
  const allowance = town ? choices.flatMap(({ art }) => art === 'watchtower' || art === 'bombard' ? [art] : []) : []
  const shore = (p: Point) => bank && Math.abs(p.x * bank.normal.x + p.y * bank.normal.y - bank.offset) < 220
    || landmark && (site.x + p.x - landmark.x) ** 2 + (site.y + p.y - landmark.y) ** 2 < (landmark.radius + 320) ** 2
  for (const [i, lot] of occupied.entries()) {
    // Keep the few large town lots available for producers.
    if (lot.trade || lot.battery || lot.drill || town && lot.radius > 25) continue
    if ((town || !lot.suburb) && !lot.shoreline && !shore(lot)) continue
    if (batteries.some(tower => squared(tower, lot) < 315 ** 2)) continue
    const battery = town ? allowance.pop() : batteries.length % 3 ? 'watchtower' : 'bombard'
    if (!battery) break
    occupied[i] = { ...lot, battery }
    batteries.push(occupied[i])
  }
}
