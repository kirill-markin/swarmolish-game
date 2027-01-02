import { track } from './analytics.ts'
import type { CampaignProgress } from './campaign-codec.ts'
import type { Location } from './generation/campaign-base.ts'
import { defenseTier } from './generation/settlement-size.ts'
import { woodenBuildings } from './generation/settlement-material.ts'
import type { Counts } from './kingdom-stats.ts'
import { nextChapter, optionalCompleted } from './locale/en/journal.ts'
import type { Rewards } from './progression.ts'
import { destructionGoal, killGoal } from './quest-ids.ts'
import { campaignQuests, type TrackedQuest } from './quests.ts'
import { canDestroyStone } from './stone-counters.ts'

type Combat = NonNullable<CampaignProgress['questCounts']>

function combatCounts(previous: Combat, changes: Counts): Combat {
  let [killed, destroyed] = previous
  if (killed === killGoal && destroyed === destructionGoal) return previous
  for (const [name, value] of changes) {
    if (name.startsWith('killed:')) killed = Math.min(killGoal, killed + value)
    if (name.startsWith('destroyed:')) destroyed = Math.min(destructionGoal, destroyed + value)
  }
  return killed === previous[0] && destroyed === previous[1] ? previous : [killed, destroyed]
}

type Effects = {
  award: (points: number) => number
  notice: (message: string) => void
  announceFinal: () => void
  show: (id: TrackedQuest) => void
}

export function createQuestLog(progress: CampaignProgress, totals: () => Counts, sites: () => readonly Location[],
  owned: ReadonlyMap<number, Location>, effects: Effects) {
  let counts = progress.questCounts ?? combatCounts([0, 0], totals())
  let canBreakStone = canDestroyStone(progress.rewards)
  const evaluate = () => campaignQuests(sites(), owned, ...counts,
    site => canBreakStone || woodenBuildings(site.kind, defenseTier(site), progress.layout, progress.mode))
  let quests = evaluate()
  // Campaigns saved before chapters have no quest counters or optional rewards.
  if (!progress.questCounts) {
    const earned = quests.filter(q => q.optional && q.status === 'completed')
    if (earned.length) effects.award(earned.length)
  }

  function open(id: TrackedQuest) {
    return quests.find(q => q.id === id && q.status === 'open')?.id
  }

  function updateTargets(rewards: Rewards) {
    const next = canDestroyStone(rewards)
    if (next === canBreakStone) return false
    canBreakStone = next
    quests = evaluate()
    return true
  }

  function refresh(tracked: TrackedQuest) {
    const previous = quests
    quests = evaluate()
    const completed = quests.filter(q => q.status === 'completed' &&
      !previous.some(old => old.id === q.id && old.status === 'completed'))
    for (const quest of completed) {
      const points = Number(quest.optional)
      const balance = effects.award(points)
      track('quest_completed', { quest: quest.id, points, balance })
    }
    const rewards = completed.filter(q => q.optional)
    if (rewards.length) {
      effects.notice(optionalCompleted(rewards.map(q => q.title)))
    }
    const next = quests.find(q => !q.optional && q.status === 'open' && !previous.some(old => old.id === q.id))
    if (next) {
      if (next.id === 'domination') effects.announceFinal()
      else effects.notice(nextChapter(next.chapter, next.chapterTitle))
    }
    if (tracked || next) effects.show(open(tracked) ?? next?.id)
  }

  function combat(changes: Counts, tracked: TrackedQuest) {
    const before = counts
    counts = combatCounts(before, changes)
    if (before === counts) return
    // A hit changes the displayed count but only crossing a goal can complete a quest.
    if (before[0] < killGoal && counts[0] === killGoal || before[1] < destructionGoal && counts[1] === destructionGoal) {
      refresh(tracked)
      return
    }
    if (tracked === 'enemies' || tracked === 'buildings') effects.show(tracked)
  }

  return {
    get counts() { return counts },
    open, refresh, combat, updateTargets,
    list: () => quests.map(q => q.id === 'enemies' ? { ...q, progress: counts[0] }
      : q.id === 'buildings' ? { ...q, progress: counts[1] } : q),
  }
}
