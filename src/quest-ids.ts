export const questIds = [
  'village', 'clearing', 'threat', 'siege', 'castle', 'destruction', 'buildings', 'kingdom', 'city',
  'bastions', 'citadel', 'factions', 'giants', 'enemies', 'metropolis', 'empires', 'citadels',
  'metropolises', 'strongholds', 'domination',
] as const

export type QuestId = typeof questIds[number]

export function isQuestId(value: unknown): value is QuestId {
  return questIds.some(id => id === value)
}

export const chapterIds = [
  'village', 'clearing', 'threat', 'siege', 'destruction', 'kingdom', 'bastions', 'giants', 'empires', 'domination',
] as const satisfies readonly QuestId[]

export const killGoal = 500
export const destructionGoal = 300
