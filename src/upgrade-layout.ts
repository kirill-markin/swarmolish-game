import { sectorNames } from './locale/en/upgrades.ts'
import { raceName } from './locale/en/content.ts'
import { isLegendary } from './content/spells.ts'
import { isKingdomMagic, rewardKey, type Passive } from './progression.ts'
import { campaignReward, trees, type Sector } from './upgrade-trees/index.ts'
import type { Point } from './upgrade-trees/definition.ts'
import { clusters, type Placement } from './upgrade-coordinates.ts'

export type Marker = { key: string, at: Point, radius: number, ultimate: boolean }
export type Edge = { from: string, to: string, via: Point[] }
export const sectors = [
  ['destruction', sectorNames.destruction], ['support', sectorNames.support], ['humans', raceName('humans')],
  ['technocrats', sectorNames.technocrats], ['insects', sectorNames.insects], ['kingdom', sectorNames.kingdom],
  ['undead', sectorNames.undead], ['magic', sectorNames.magic],
  ['demons', raceName('demons')],
] as const
export const sectorAngle = 360 / sectors.length
export const sectorBearing = (index: number) => (index - .5) * sectorAngle - 90
const scale = 3
export const wheelRadius = scale * 900
export const width = 2 * scale * 1100
export const height = width
const center: Point = [width / 2, height / 2]
const project = (x: number, y: number): Point => [center[0] + x * scale, center[1] + y * scale]

function polar(degrees: number, radius: number): Point {
  const angle = degrees * Math.PI / 180
  return project(Math.cos(angle) * radius, Math.sin(angle) * radius)
}

export const sectorLabel = (index: number) => polar(sectorBearing(index), 969)
export const wizardSkills = [
  { key: 'eraser', at: polar(64, 135), radius: 14 * scale },
  { key: 'recallAll', at: polar(116, 135), radius: 14 * scale },
] as const

const passives: Record<Passive, Point> = {
  wideBrush: polar(-97, 147), wideBrushII: polar(-97, 205), wideBrushIII: polar(-97, 263),
  magicalPresence: polar(-45, 147), magicalPresenceII: polar(-45, 205),
  vitality: polar(0, 147), regeneration: polar(45, 147), sappers: polar(79, 147), magicReserve: polar(101, 147),
  soulHarvest: polar(135, 147), bloodSacrifice: polar(180, 147), spellEcho: polar(225, 147), phoenix: polar(-79, 147),
}

// The hand-placed recruit and spell clusters span 45° each, measured from the top of the wheel.
function clusterPoint(x: number, y: number) {
  const angle = Math.atan2(x, -y) * sectorAngle / 45
  const radius = Math.hypot(x, y)
  return project(Math.sin(angle) * radius, -Math.cos(angle) * radius)
}

function corners([x, y]: Point, [u, v]: Point, bend: Placement[2]): Point[] {
  if (!bend) return []
  if (typeof bend !== 'number') return [clusterPoint(bend[0], bend[1]), clusterPoint(bend[2], bend[3])]
  const normal = bend * scale / Math.hypot(x - u, y - v)
  return [[(x + u) / 2 + (y - v) * normal, (y + v) / 2 + (u - x) * normal]]
}

export function upgradeMap(sector: Sector) {
  const wizard: Marker = { key: 'player', at: center, radius: 89 * scale, ultimate: false }
  const nodes: Marker[] = [wizard]
  const edges: Edge[] = []
  const { sites } = trees[sector]
  type Site = typeof sites[number]
  const anchors = new Map<string, Marker>()
  const steps = new Map<string, Site[]>()
  for (const site of sites) {
    if (site.reward.kind !== 'training') continue
    const parent = site.from[0]
    const children = steps.get(parent) ?? []
    children.push(site)
    steps.set(parent, children)
  }

  function place(site: Site, parent: Marker, at: Point, radius: number, bend?: Placement[2]) {
    const key = rewardKey(campaignReward(sector, site.reward))
    const marker = { key, at, radius: radius * scale, ultimate: radius === 34 }
    edges.push({ from: parent.key, to: key, via: corners(parent.at, at, bend) })
    nodes.push(marker)
    return marker
  }

  for (const site of sites) {
    const { id, reward, from } = site
    if (reward.kind === 'training') continue
    const parent = from.length ? anchors.get(from[0])! : wizard
    if (reward.kind === 'ability' && !isKingdomMagic(reward.id)) {
      anchors.set(id, place(site, parent, passives[reward.id], 16))
      continue
    }
    const [[x, y, bend], ...spurs] = clusters[sector][id]
    const ultimate = reward.kind === 'spell' ? isLegendary(reward.id) : id === 'legendary'
    const at = sector === 'kingdom' ? project(x, y) : clusterPoint(x, y)
    const anchor = place(site, parent, at, ultimate ? 34 : 23, bend)
    anchors.set(id, anchor)
    // Fit each independent chain into a spur of the same length, longest first.
    const chains = (steps.get(id) ?? []).map(first => {
      const chain = [first]
      while (steps.has(chain.at(-1)!.id)) chain.push(steps.get(chain.at(-1)!.id)![0])
      return chain
    }).sort((a, b) => b.length - a.length)
    if (chains.length !== spurs.length || chains.some((chain, i) => chain.length !== spurs[i].length)) {
      throw new RangeError(`Training paths do not fit the upgrade layout for ${sector}.${id}`)
    }
    chains.forEach((chain, i) => {
      let previous = anchor
      chain.forEach((step, j) => {
        const [u, v, curve] = spurs[i][j]
        previous = place(step, previous, clusterPoint(u, v), chain.length === 1 ? 10 : 7, curve)
      })
    })
  }
  return { width, height, nodes, edges }
}
