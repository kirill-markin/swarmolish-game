import { upgradeCost, upgradeTree, type ArmyPlan, type Reward, type Rewards, type TreeNode } from './progression.ts'

export function rewardKey(reward: Reward): string {
  return reward.kind === 'unit' ? `unit-${reward.troop}` : reward.id
}

function canSelect(node: TreeNode, key: string): boolean {
  return (node.available && rewardKey(node.reward) === key) || node.children.some(child => canSelect(child, key))
}

function mastered(node: TreeNode): boolean {
  return node.rank === node.limit && node.children.every(mastered)
}

export function prepareArmy(plan: ArmyPlan, rewards: Rewards, points: number, choices: readonly Reward[]) {
  const draft = [...rewards]
  const selected: Reward[] = []
  let remaining = points
  let tree = upgradeTree(plan, draft, remaining)
  for (const reward of choices) {
    // Removing a prerequisite also removes pending upgrades that relied on it.
    const key = rewardKey(reward)
    if (selected.some(choice => rewardKey(choice) === key) || !canSelect(tree, key)) continue
    draft.push(reward)
    selected.push(reward)
    remaining -= upgradeCost
    tree = upgradeTree(plan, draft, remaining)
  }
  return { draft, selected, remaining, tree, complete: mastered(tree) }
}
