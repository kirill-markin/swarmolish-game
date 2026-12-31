import type { Race } from './content/races.ts'
import { branches, campaignReward, trees } from './upgrade-trees/index.ts'
import {
  plans, prepareArmy, rewardKey, type ArmyPlan, type Reward, type OpeningMilestone, type Rewards, type TreeNode,
} from './progression.ts'

// Build the same directed graph for buying that the player sees on the map.
function campaignPlan(race: Race): ArmyPlan {
  type Node = { reward: Reward, children: Node[] }
  const roots: Node[] = []
  for (const sector of branches(race)) {
    const nodes = new Map<string, Node>()
    for (const { id, reward, from } of trees[sector].sites) {
      const node: Node = { reward: campaignReward(race, sector, reward), children: [] }
      if (!from.length) roots.push(node)
      for (const parent of from) {
        const previous = nodes.get(parent)
        if (!previous) throw new RangeError('Missing earlier upgrade ' + parent)
        previous.children.push(node)
      }
      nodes.set(id, node)
    }
  }
  return { race, catalog: plans[race].catalog, roots }
}

export const campaignPlans = Object.fromEntries(
  Object.keys(plans).map(race => [race, campaignPlan(race as Race)]),
) as Record<Race, ArmyPlan>

export function prepareUpgrades(plan: ArmyPlan, rewards: Rewards, points: number, choices: Rewards, milestone: OpeningMilestone) {
  let draft = prepareArmy(plan, rewards, points, choices, milestone)
  // A later choice may still support an earlier one after its original path is removed.
  while (draft.selected.length < choices.length) {
    const next = prepareArmy(plan, rewards, points, [...draft.selected, ...choices], milestone)
    if (next.selected.length === draft.selected.length) break
    draft = next
  }
  return draft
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
