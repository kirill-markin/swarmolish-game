import { sectorNames, type futureSkills } from './locale/en/upgrades.ts'
import { raceName } from './locale/en/content.ts'
import { isLegendary } from './content/spells.ts'
import { isKingdomMagic, rewardKey, type Ability, type Passive } from './progression.ts'
import { campaignReward, trees, type Sector } from './upgrade-trees/index.ts'
import type { Point } from './upgrade-trees/definition.ts'
import { clusters, type Placement } from './upgrade-coordinates.ts'

type Preview = keyof typeof futureSkills
const futureKingdom = {
  armyPortal: 'returnHome', townPortal: 'armyPortal', astralProjection: 'townPortal',
  outpost: 'metropolis', magicWalls: 'outpost', autoRepair: 'magicWalls',
  garrisons: 'metropolis', relief: 'garrisons', cityDome: 'relief',
} as const satisfies Record<Preview, Exclude<Ability, Passive> | Preview>
export type Marker = { key: string, at: Point, radius: number, ultimate: boolean, preview?: { id: Preview, parent: string } }
export type Edge = { from: string, to: string, via: Point[] }
export const sectors = [
  ['destruction', sectorNames.destruction], ['support', sectorNames.support], ['kingdom', sectorNames.kingdom],
  ['humans', raceName('humans')], ['technocrats', sectorNames.technocrats], ['insects', sectorNames.insects],
  ['undead', sectorNames.undead], ['magic', sectorNames.magic],
  ['demons', raceName('demons')],
] as const
export const sectorAngle = 360 / sectors.length
export const sectorBearing = (index: number) => (index - 1) * sectorAngle - 90
const scale = 3
export const wheelRadius = scale * 900
export const width = 2 * scale * 1100
export const height = width
export const center: Point = [width / 2, height / 2]
const project = (x: number, y: number): Point => [center[0] + x * scale, center[1] + y * scale]

function polar(degrees: number, radius: number): Point {
  const angle = degrees * Math.PI / 180
  return project(Math.cos(angle) * radius, Math.sin(angle) * radius)
}

export const sectorLabel = (index: number) => polar(sectorBearing(index), 969)

const innerRing = (degrees: number) => polar(degrees, 147)
export const wizardSkills = [
  { key: 'eraser', at: innerRing(-30), radius: 14 * scale },
  { key: 'moveWizard', at: innerRing(90), radius: 14 * scale },
  { key: 'recallAll', at: innerRing(-150), radius: 14 * scale },
] as const

const passives: Record<Passive, Point> = {
  wideBrush: innerRing(-117), wideBrushII: polar(-117, 205), wideBrushIII: polar(-117, 263),
  magicalPresence: innerRing(-63), magicalPresenceII: polar(-72, 294),
  vitality: innerRing(10), regeneration: innerRing(42), sappers: innerRing(58), magicReserve: innerRing(122),
  soulHarvest: innerRing(138), bloodSacrifice: innerRing(170), spellEcho: innerRing(-102), phoenix: innerRing(-78),
}

// The hand-placed recruit and spell clusters span 45° each, measured from the top of the wheel.
function clusterPoint(sector: Sector, x: number, y: number) {
  if (sector === 'kingdom') return crownPoint(x, y)
  const shift = (sector === 'humans' ? 1 : -1) * sectorAngle / 2
  const angle = Math.atan2(x, -y) * sectorAngle / 45 + shift * Math.PI / 180
  const radius = Math.hypot(x, y)
  return project(Math.sin(angle) * radius, -Math.cos(angle) * radius)
}

function crownPoint(x: number, y: number): Point {
  const angle = sectorBearing(sectors.findIndex(([id]) => id === 'kingdom')) * Math.PI / 180
  return project(y * Math.cos(angle) - x * Math.sin(angle), y * Math.sin(angle) + x * Math.cos(angle))
}

function corners(sector: Sector, [x, y]: Point, [u, v]: Point, bend: Placement[2]): Point[] {
  if (!bend) return []
  if (typeof bend !== 'number') return [clusterPoint(sector, bend[0], bend[1]), clusterPoint(sector, bend[2], bend[3])]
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

  function place(site: Site | Preview, parent: Marker, at: Point, radius: number, bend?: Placement[2]) {
    const key = typeof site === 'string' ? site : rewardKey(campaignReward(sector, site.reward))
    const preview = typeof site === 'string' ? { id: site, parent: parent.key } : undefined
    const marker = { key, at, radius: radius * scale, ultimate: radius === 34, preview }
    edges.push({ from: parent.key, to: key, via: corners(sector, parent.at, at, bend) })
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
    const ultimate = reward.kind === 'spell' ? isLegendary(reward.id)
      : ['legendary', 'secondLife', 'divineConquest', 'empireOfMagic'].includes(id)
    const at = clusterPoint(sector, x, y)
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
        previous = place(step, previous, clusterPoint(sector, u, v), chain.length === 1 ? 10 : 7, curve)
      })
    })
  }
  if (sector === 'kingdom') {
    for (const key of Object.keys(futureKingdom) as Preview[]) {
      const [[x, y, bend]] = clusters.kingdom[key]
      const parent = anchors.get(futureKingdom[key])!
      anchors.set(key, place(key, parent, clusterPoint(sector, x, y), 19, bend))
    }
  }
  return { width, height, nodes, edges }
}
