import type { Race } from './content/races.ts'
import { trees } from './upgrade-trees/index.ts'
import {
  plans, prepareArmy, rewardKey, type ArmyPlan, type Reward, type OpeningMilestone, type Rewards, type TreeNode,
} from './progression.ts'

// Build the same directed graph for buying that the player sees on the map.
function campaignPlan(race: Race): ArmyPlan {
  const { sites } = trees[race]
  type Node = { reward: Reward, children: Node[] }
  const nodes = new Map<string, Node>()
  for (const { id, reward, from } of sites) {
    const node: Node = { reward, children: [] }
    for (const parent of from) {
      const previous = nodes.get(parent)
      if (!previous) throw new RangeError('Missing earlier upgrade ' + parent)
      previous.children.push(node)
    }
    nodes.set(id, node)
  }
  return { race, catalog: plans[race].catalog, root: nodes.get(sites[0].id)! }
}

export const campaignPlans = Object.fromEntries(
  Object.keys(trees).map(race => [race, campaignPlan(race as Race)]),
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

export function routes(root: TreeNode) {
  const nodes = new Map<string, { node: TreeNode, parents: TreeNode[] }>()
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
  visit(root)
  return [...nodes.values()]
}
