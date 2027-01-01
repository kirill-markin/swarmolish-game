import type { CampaignProgress } from './campaign-codec.ts'
import type { Location } from './generation/campaign-base.ts'
import * as text from './locale/en/journal.ts'
import { captureVillage } from './locale/en/map-lessons.ts'
import { westernVillageId } from './onboarding.ts'

export type TrackedQuest = CampaignProgress['trackedQuest']
export type Quest = Readonly<{
  id: NonNullable<TrackedQuest>
  title: string
  description: string
  status: 'open' | 'completed'
  target: Pick<Location, 'id' | 'kind' | 'race'>
  instructions: readonly string[]
  subtasks: readonly { label: string, completed: boolean, optional?: boolean }[]
}>

export function campaignQuests(villageOwned: boolean): readonly Quest[] {
  return [{
    id: 'village',
    title: captureVillage,
    description: text.villageRoute,
    status: villageOwned ? 'completed' : 'open',
    target: { id: westernVillageId, kind: 'Village', race: 'humans' },
    instructions: [text.buildings, text.guards],
    subtasks: [],
  }]
}

export function subtaskLabel(task: Quest['subtasks'][number]) {
  return task.optional ? text.optional(task.label) : task.label
}
