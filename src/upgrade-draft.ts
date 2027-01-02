import { armyRaces, armySlot, unitCatalogs } from './content/units.ts'
import { branches, campaignReward, trees } from './upgrade-trees/index.ts'
import {
  openingMilestones, rewardKey, type Reward, type OpeningMilestone, type Rewards, type TreeNode,
} from './progression.ts'

type Node = Readonly<{ reward: Reward, cost: number, children: Node[], parent?: Node }>

function campaignTree() {
  const roots: Node[] = []
  const byKey = new Map<string, Node>()
  for (const sector of branches()) {
    const nodes = new Map<string, Node>()
    for (const { id, reward, from, cost } of trees[sector].sites) {
      const node: Node = { reward: campaignReward(sector, reward), cost, children: [], parent: nodes.get(from[0]) }
      byKey.set(rewardKey(node.reward), node)
      if (!from.length) roots.push(node)
      for (const parent of from) {
        const previous = nodes.get(parent)
        if (!previous) throw new RangeError('Missing earlier upgrade ' + parent)
        previous.children.push(node)
      }
      nodes.set(id, node)
    }
  }
  return { roots, byKey }
}

const { roots, byKey } = campaignTree()

export function upgradePath(key: string, owned: ReadonlySet<string>): { reward: Reward, cost: number } | undefined {
  const node = byKey.get(key)
  if (!node || owned.has(key)) return
  let cost = node.cost
  for (let parent = node.parent; parent && !owned.has(rewardKey(parent.reward)); parent = parent.parent) {
    cost += parent.cost
  }
  return { reward: node.reward, cost }
}

function openingRecruited(owned: ReadonlySet<string>): boolean {
  return (['frontline', 'ranged'] as const).every(role => armyRaces.some(race => {
    const troop = armySlot(race, unitCatalogs[race].opening[role])
    return owned.has(rewardKey({ kind: 'unit', troop }))
  }))
}

export function upgradeTrees(rewards: Rewards, points: number) {
  const owned = new Set(rewards.map(rewardKey))
  function visit({ reward, cost, children }: Node, unlocked: boolean): TreeNode {
    const learned = owned.has(rewardKey(reward))
    return {
      reward, cost, rank: Number(learned),
      available: points >= cost && unlocked && !learned,
      children: children.map(child => visit(child, learned)),
    }
  }
  return roots.map(root => visit(root, true))
}

export function prepareUpgrades(
  rewards: Rewards, points: number, choices: readonly Reward[], milestone?: OpeningMilestone,
) {
  const owned = new Set(rewards.map(rewardKey))
  const available = new Map<string, Node>()
  function visit(node: Node, unlocked: boolean) {
    const key = rewardKey(node.reward)
    const learned = owned.has(key)
    if (unlocked && !learned) available.set(key, node)
    for (const child of node.children) visit(child, learned)
  }
  for (const root of roots) visit(root, true)
  const selected: Reward[] = []
  let remaining = points
  for (const choice of choices) {
    const key = rewardKey(choice)
    const node = available.get(key)
    if (!node || remaining < node.cost) continue
    available.delete(key)
    owned.add(key)
    remaining -= node.cost
    selected.push(node.reward)
    for (const child of node.children) {
      const id = rewardKey(child.reward)
      if (!owned.has(id)) available.set(id, child)
    }
  }
  const draft = [...rewards, ...selected]
  const trees = upgradeTrees(draft, remaining)
  const openingMilestone = milestone === openingMilestones.expeditionAvailable || openingRecruited(owned)
    ? openingMilestones.expeditionAvailable
    : draft.length > 1 || milestone === openingMilestones.started
      ? openingMilestones.started : openingMilestones.unspent
  return { draft, selected, remaining, trees, owned, openingMilestone, complete: available.size === 0 }
}

export type Route = { node: TreeNode, parents: TreeNode[] }

export function routes(roots: readonly TreeNode[]) {
  const nodes = new Map<string, Route>()
  function visit(node: TreeNode, parent?: TreeNode) {
    const key = rewardKey(node.reward)
    const existing = nodes.get(key)
    if (existing) {
      if (parent) existing.parents.push(parent)
      if (node.available) existing.node = node
      return
    }
    nodes.set(key, { node, parents: parent ? [parent] : [] })
    for (const child of node.children) visit(child, node)
  }
  for (const root of roots) visit(root)
  return nodes
}
