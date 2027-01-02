import { identity, type Location } from './generation/campaign-base.ts'
import * as journal from './locale/en/journal.ts'
import * as text from './locale/en/quests.ts'
import { westernVillageId } from './onboarding.ts'
import { chapterIds, destructionGoal, killGoal, type QuestId } from './quest-ids.ts'

export const futureDefenseQuests = [
  { id: 'holdTheLine', goal: 1, title: text.holdTheLine, description: text.repelInvasion },
  { id: 'guardian', goal: 10, title: text.guardian, description: text.defendSettlements },
  { id: 'unbreakable', goal: 50, title: text.unbreakable, description: text.surviveAttacks },
  { id: 'revenge', goal: 1, title: text.revenge, description: text.recaptureSettlement },
] as const

export type TrackedQuest = QuestId | undefined
export type Quest = Readonly<{
  id: QuestId
  chapter: number
  chapterTitle: string
  title: string
  description: string
  optional: boolean
  progress: number
  goal: number
  status: 'open' | 'completed'
  target?: Pick<Location, 'id' | 'kind' | 'race'>
  instructions: readonly string[]
  subtasks: readonly { label: string, completed: boolean, optional?: boolean }[]
}>

// Fit 1 + r + … + r⁹ to the number of settlements beyond the clearing.
function conquestGoals(total: number) {
  let low = 1, high = total ** (1 / (chapterIds.length - 1))
  for (let i = 0; i < 32; i++) {
    const ratio = (low + high) / 2
    let sum = 0
    for (let j = 0; j < chapterIds.length; j++) sum = sum * ratio + 1
    if (sum > total) high = ratio
    else low = ratio
  }
  let sum = 0
  return chapterIds.map(() => {
    sum = sum * low + 1
    return Math.min(total, Math.round(sum))
  })
}

function nearest(a: Location | undefined, b: Location | undefined) {
  if (!a || !b) return a ?? b
  return a.x * a.x + a.y * a.y <= b.x * b.x + b.y * b.y ? a : b
}

type Group = { count: number, total: number, next?: Location }
type Suggestion = (site: Location) => boolean

function tally(sites: readonly Location[], owned: ReadonlyMap<number, Location>, canSuggest: Suggestion) {
  const group = (): Group => ({ count: 0, total: 0 })
  const all = group(), castles = group(), forts = group(), cities = group(), citadels = group(), metropolises = group()
  const humans = group(), demons = group()
  const byKind: Partial<Record<Location['kind'], Group>> = {
    Castle: castles, Stronghold: forts, City: cities, Citadel: citadels, Metropolis: metropolises,
  }
  const farmId = identity(-3, 0)
  let farm: Location | undefined, metropolis: Location | undefined, clearing: Location | undefined
  function count(group: Group, captured: boolean, candidate: Location | undefined) {
    group.total++
    if (captured) group.count++
    else if (candidate) group.next = nearest(group.next, candidate)
  }
  for (const site of sites) {
    const captured = owned.has(site.id)
    const candidate = !captured && canSuggest(site) ? site : undefined
    if (site.id === 0) {
      clearing = candidate
      continue
    }
    if (site.id === farmId) farm = candidate
    if (site.kind === 'Metropolis') metropolis = nearest(metropolis, site)
    count(all, captured, candidate)
    count(site.race === 'humans' ? humans : demons, captured, candidate)
    const type = byKind[site.kind]
    if (type) count(type, captured, candidate)
  }
  return { all, castles, forts, cities, citadels, metropolises, humans, demons, farm, metropolis, clearing }
}

type Objective = Pick<Quest, 'id' | 'progress' | 'goal' | 'target'> & Partial<Pick<Quest, 'instructions' | 'subtasks'>>

function quest(chapter: number, objective: Objective): Quest {
  const main = chapterIds[chapter - 1]
  const { id, goal } = objective
  const progress = Math.min(objective.progress, goal)
  const description = text.descriptions[id](goal, goal - progress)
  return {
    instructions: [], subtasks: [], ...objective, chapter, chapterTitle: text.chapters[main],
    title: text.titles[id], description: id === main ? description : text.withReward(description),
    target: progress === goal ? undefined : objective.target,
    progress, optional: id !== main, status: progress === goal ? 'completed' : 'open',
  }
}

export function campaignQuests(sites: readonly Location[], owned: ReadonlyMap<number, Location>,
  killed: number, destroyed: number, canSuggest: Suggestion): readonly Quest[] {
  const village = quest(1, {
    id: 'village', goal: 1, progress: Number(owned.has(westernVillageId)),
    target: { id: westernVillageId, kind: 'Village', race: 'humans' },
    instructions: [journal.buildings, journal.guards],
  })
  const result = [village]
  if (!sites.length || village.status === 'open') return result

  const { all, castles, forts, cities, citadels, metropolises, humans, demons, farm, metropolis, clearing } = tally(sites, owned, canSuggest)
  const goals = conquestGoals(all.total)
  for (let index = 1; index < chapterIds.length; index++) {
    const id = chapterIds[index]
    const main = quest(index + 1, id === 'domination'
      ? { id, goal: sites.length, progress: owned.size, target: clearing ?? all.next }
      : { id, goal: goals[index], progress: all.count, target: id === 'clearing' && farm ? farm : all.next })
    result.push(main)
    function add(objective: Objective) {
      if (objective.goal > 0) result.push(quest(index + 1, objective))
    }
    switch (id) {
      case 'siege':
        if (castles.total) add({ id: 'castle', goal: 1, progress: castles.count, target: castles.next })
        break
      case 'destruction':
        add({ id: 'buildings', goal: destructionGoal, progress: destroyed })
        break
      case 'kingdom':
        if (cities.total) add({ id: 'city', goal: 1, progress: cities.count, target: cities.next })
        break
      case 'bastions': {
        if (citadels.total) add({ id: 'citadel', goal: 1, progress: citadels.count, target: citadels.next })
        if (!humans.total || !demons.total) break
        const humanGoal = Math.min(10, humans.total), demonGoal = Math.min(10, demons.total)
        const human = Math.min(humanGoal, humans.count), demon = Math.min(demonGoal, demons.count)
        add({ id: 'factions', goal: humanGoal + demonGoal, progress: human + demon,
          target: nearest(human < humanGoal ? humans.next : undefined, demon < demonGoal ? demons.next : undefined),
          subtasks: [
            { label: text.humans(human, humanGoal), completed: human === humanGoal },
            { label: text.demons(demon, demonGoal), completed: demon === demonGoal },
          ] })
        break
      }
      case 'giants':
        add({ id: 'enemies', goal: killGoal, progress: killed })
        if (metropolis) add({ id: 'metropolis', goal: 1, progress: Number(owned.has(metropolis.id)),
          target: canSuggest(metropolis) ? metropolis : undefined })
        break
      case 'empires':
        add({ id: 'citadels', goal: Math.ceil(citadels.total / 2), progress: citadels.count, target: citadels.next })
        add({ id: 'metropolises', goal: Math.ceil(metropolises.total / 2), progress: metropolises.count, target: metropolises.next })
        add({ id: 'strongholds', goal: Math.min(25, castles.total + forts.total), progress: castles.count + forts.count,
          target: nearest(castles.next, forts.next) })
        break
    }
    if (main.status === 'open') break
  }
  return result
}

export function subtaskLabel(task: Quest['subtasks'][number]) {
  return task.optional ? journal.optional(task.label) : task.label
}
