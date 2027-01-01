export const journalTabs = ['quests', 'upgrades', 'kingdom', 'bestiary'] as const
export type JournalTab = typeof journalTabs[number]
