import { formatNumber } from './format.ts'

export const quests = 'Quests'
export const bestiary = 'Bestiary'
export const chapter = (number: number, title: string) => `Chapter ${formatNumber(number)} · ${title}`
export const mainQuest = 'Main quest'
export const optionalQuest = 'Optional'
export const progress = (current: number, goal: number) => `${formatNumber(current)} / ${formatNumber(goal)}`
export const trackedProgress = (title: string, current: number, goal: number) => `${title} · ${progress(current, goal)}`
export const finalProgress = (left: number) => left === 1 ? 'One enemy settlement left' : `${formatNumber(left)} enemy settlements left`
export const finalQuest = 'Final quest unlocked! Conquer every remaining settlement.'
export const questDetails = 'View quest in Journal'
export const completed = 'Completed'
export const noQuests = 'Free Play has no quests.'
export const viewQuests = 'Return to Quests to star your quest'
export const focusTarget = 'Center on quest target'
export const trackQuest = (name: string) => `Track ${name}`
export const untrackQuest = (name: string) => `Stop tracking ${name}`
export const optional = (task: string) => `${task} (optional)`
export const villageRoute = 'Follow the trail west from the clearing.'
export const buildings = 'Destroy the hut and windmill.'
export const guards = 'Defeat every guard.'
export const loadingUpgrades = 'Opening Upgrades…'
export const loadingSettlements = 'Opening settlements…'
export const viewUpgrades = 'Open Upgrades to buy Fireball'
export const goalReady = (name: string) => `You can now afford ${name}!`
export const viewGoal = (name: string, missing: number) => missing
  ? `View ${name} · ${formatNumber(missing)} more ${missing === 1 ? 'point' : 'points'} needed`
  : `View ${name} · Ready to buy`
export const nextChapter = (number: number, title: string) => `${chapter(number, title)} unlocked`
export const optionalCompleted = (titles: readonly string[]) => titles.length === 1
  ? `${titles[0]} · +1 upgrade point`
  : `${formatNumber(titles.length)} optional quests complete · +${formatNumber(titles.length)} upgrade points`
export const upgradeLabel = (points: number) => `Upgrades · ${points} upgrade ${points === 1 ? 'point' : 'points'}`
