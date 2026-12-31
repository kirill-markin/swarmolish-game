import type { Race } from './content/races.ts'
import { armyRaces, armySlot, unitCatalogs } from './content/units.ts'
import { branches, campaignReward, trees } from './upgrade-trees/index.ts'
import {
  armyFor, openingMilestones, plans, rewardKey, type Reward, type OpeningMilestone, type Rewards, type Roster, type TreeNode,
} from './progression.ts'

type Node = Readonly<{ reward: Reward, cost: number, children: Node[] }>
type PurchasePlan = typeof plans[Race] & { roots: readonly Node[] }

function campaignPlan(race: Race): PurchasePlan {
  const roots: Node[] = []
  for (const sector of branches(race)) {
    const nodes = new Map<string, Node>()
    for (const { id, reward, from, cost } of trees[sector].sites) {
      const node: Node = { reward: campaignReward(race, sector, reward), cost, children: [] }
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
) as Record<Race, PurchasePlan>

function openingRecruited(plan: PurchasePlan, roster: Roster): boolean {
  return (['frontline', 'ranged'] as const).every(role => armyRaces[plan.race].some(race => {
    const catalog = race === plan.race ? plan.catalog : unitCatalogs[race]
    return roster.includes(armySlot(plan.race, race, catalog.opening[role]))
  }))
}

function purchases(plan: PurchasePlan, rewards: Rewards) {
  const owned = new Set(rewards.map(rewardKey))
  return owned.add(rewardKey({ kind: 'unit', troop: plan.catalog.opening.starter }))
}

export function upgradeTrees(plan: PurchasePlan, rewards: Rewards, points: number) {
  const owned = purchases(plan, rewards)
  function visit({ reward, cost, children }: Node, unlocked: boolean): TreeNode {
    const learned = owned.has(rewardKey(reward))
    return {
      reward, cost, rank: Number(learned),
      available: points >= cost && unlocked && !learned,
      children: children.map(child => visit(child, learned)),
    }
  }
  return plan.roots.map(root => visit(root, true))
}

export function prepareUpgrades(
  plan: PurchasePlan, rewards: Rewards, points: number, choices: readonly Reward[], milestone?: OpeningMilestone,
) {
  const owned = purchases(plan, rewards)
  const available = new Map<string, Node>()
  function visit(node: Node, unlocked: boolean) {
    const key = rewardKey(node.reward)
    const learned = owned.has(key)
    if (unlocked && !learned) available.set(key, node)
    for (const child of node.children) visit(child, learned)
  }
  for (const root of plan.roots) visit(root, true)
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
  const trees = upgradeTrees(plan, draft, remaining)
  const openingMilestone = milestone === openingMilestones.expeditionAvailable || openingRecruited(plan, armyFor(plan, draft).roster)
    ? openingMilestones.expeditionAvailable
    : draft.length || milestone === openingMilestones.factionLocked
      ? openingMilestones.factionLocked : openingMilestones.factionChoice
  return { draft, selected, remaining, trees, openingMilestone, complete: available.size === 0 }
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
