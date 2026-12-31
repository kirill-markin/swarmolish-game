import type { Race } from './content/races.ts'
import { unitFor } from './content/units.ts'
import { abilityLabels, spells, upgrades } from './progression-labels.ts'
import { rewardKey, type Reward } from './progression.ts'
import { campaignReward, trees, type Sector } from './upgrade-trees/index.ts'
import type { Point } from './upgrade-trees/definition.ts'
import { mastery, skillPerks, spellPerks, unitPerks, type Perk } from './upgrade-previews.ts'

export type Marker = {
  key: string
  at: Point
  radius: number
  label?: string
  ultimate?: boolean
  preview?: { kind: 'minor' | 'spell', icon: Perk[0], effect: string }
}

function offset([x, y]: Point, degrees: number, distance: number): Point {
  const angle = degrees * Math.PI / 180
  return [Math.round(x + distance * Math.cos(angle)), Math.round(y + distance * Math.sin(angle))]
}

function contents(race: Race, reward: Reward): [string, readonly Perk[]] {
  switch (reward.kind) {
    case 'unit': return [unitFor(race, reward.troop).name, unitPerks(race, reward.troop)]
    case 'spell': return [spells[reward.id].name, spellPerks(reward.id, 'Extend duration by 1s')]
    case 'training': return [upgrades[reward.id].name, skillPerks[reward.id]]
    case 'ability': return [abilityLabels[reward.id].name, skillPerks[reward.id]]
  }
}

// Clockwise from twelve o'clock. Empty slots reserve a full faction's share of the wheel.
export const sectors = ['army', 'humans', null, null, 'demons'] as const
export const sectorAngle = 360 / sectors.length
export const wheelRadius = 2320
export const width = 2 * (wheelRadius + 64)
export const height = width
const center: Point = [width / 2, height / 2]
export const wizardSkills = [
  { key: 'eraser', at: offset(center, 108, 404), radius: 68 },
  { key: 'recallAll', at: offset(center, 72, 404), radius: 68 },
] as const

export function upgradeMap(primary: Race, sector: Sector) {
  const { sites, previews } = trees[sector]
  const nodes: Marker[] = [{ key: 'player', at: [0, 0], radius: 328 }]
  const edges: { from: string, to: string }[] = []
  const keys = new Map(sites.map(site => [site.id, rewardKey(campaignReward(primary, sector, site.reward))]))
  function perk(parent: Marker, angle: number, distance: number, [icon, effect]: Perk) {
    const key = 'perk-' + nodes.length
    const node = { key, at: offset(parent.at, angle, distance), radius: 21, label: parent.label,
      preview: { kind: 'minor', icon, effect: effect + '.' } } as const
    nodes.push(node)
    edges.push({ from: parent.key, to: key })
    return node
  }
  for (const { id, at, reward, from, angles, mastery: forks } of sites) {
    const [label, bonuses] = contents(sector === 'army' ? primary : sector, reward)
    const radius = reward.kind === 'unit' ? 100 : reward.kind === 'spell' ? 68 : 35
    const spacing = reward.kind === 'unit' ? 136 : reward.kind === 'spell' ? 116 : 72
    const key = keys.get(id)!
    const node = { key, at, label, radius, ultimate: !!forks }
    nodes.push(node)
    if (!from.length) edges.push({ from: 'player', to: key })
    for (const parent of from) edges.push({ from: keys.get(parent)!, to: key })
    bonuses.forEach((bonus, i) => perk(node, angles[i], spacing, bonus))
    forks?.forEach((angle, i) => {
      const [start, left, right] = mastery[i]
      const fork = perk(node, angle, spacing, start)
      perk(fork, angle - 48, 72, left)
      perk(fork, angle + 48, 72, right)
    })
  }
  for (const { at, angles, name, icon, effect, from } of previews) {
    const node: Marker = { key: name, at, radius: 68, label: name, preview: { kind: 'spell', icon, effect } }
    nodes.push(node)
    for (const parent of from) edges.push({ from: keys.get(parent)!, to: name })
    spellPerks(icon, '+20% impact radius').forEach((bonus, i) => perk(node, angles[i], 116, bonus))
  }
  const angle = sectors.indexOf(sector) * sectorAngle * Math.PI / 180
  const sin = Math.sin(angle), cos = Math.cos(angle)
  const projected = nodes.map(node => {
    const [x, y] = node.at
    const distance = node.key === 'player' ? 0 : x + 210
    const lateral = sector === 'demons' ? -y : y
    const at: Point = [width / 2 + distance * sin + lateral * cos, height / 2 - distance * cos + lateral * sin]
    return { ...node, at }
  })
  return { width, height, nodes: projected, edges }
}
