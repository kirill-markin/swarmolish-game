import type { Point } from './world.ts'
import type { CampaignProgress } from './campaign-codec.ts'
import { gameModes } from './game-mode.ts'
import { identity } from './generation/campaign-base.ts'
import { openingMilestones, type Rewards } from './progression.ts'

export const westernVillageId = identity(-1, 0)
export const lessons = [
  'draw', 'erase', 'capture', 'upgrade', 'closeUpgrades', 'selectFireball', 'castFireball',
  'pan', 'zoom', 'home', 'wizard', 'openJournal', 'starQuest', 'closeJournal',
] as const
export type Lesson = typeof lessons[number]
export type Onboardings = Readonly<Record<Lesson, boolean>>
export const skippedOnboardings: Onboardings = {
  draw: false, erase: false, capture: false, upgrade: false, closeUpgrades: false, selectFireball: false, castFireball: false,
  pan: false, zoom: false, home: false, wizard: false, openJournal: false, starQuest: false, closeJournal: false,
}

function ownsFireball(rewards: Rewards) {
  return rewards.some(reward => reward.kind === 'spell' && reward.id === 'fireball')
}

export function restoreOnboardings(progress: CampaignProgress): Onboardings {
  if (!gameModes[progress.mode].onboarding) return skippedOnboardings
  const home = progress.onboardings?.home ?? progress.onboardings?.zoom ?? true
  const wizard = progress.onboardings?.wizard ?? home
  const purchase = progress.onboardings?.upgrade ?? progress.openingMilestone === openingMilestones.factionChoice
  const fireball = ownsFireball(progress.rewards)
  const journal = progress.onboardings?.openJournal ?? wizard
  const completed = progress.owned.some(({ col, row }) => identity(col, row) === westernVillageId)
  const starQuest = (progress.onboardings?.starQuest ?? journal) && !completed && !progress.trackedQuest
  return {
    erase: true,
    capture: !progress.owned.length,
    zoom: true,
    home,
    wizard,
    pan: true,
    selectFireball: purchase,
    castFireball: purchase,
    ...progress.onboardings,
    upgrade: purchase && !fireball,
    // Reloading also closes both dialogs.
    closeUpgrades: (progress.onboardings?.closeUpgrades ?? purchase) && !fireball,
    openJournal: journal,
    starQuest,
    closeJournal: (progress.onboardings?.closeJournal ?? journal) && (journal || starQuest),
    draw: !progress.lineDrawn,
  }
}

export function saveOnboardings({ draw, ...onboardings }: Onboardings) {
  return { lineDrawn: !draw, onboardings }
}

export function onboardingControls(pending: Onboardings, captures: number, points: number, rewards: Rewards, eraserReady: boolean) {
  const fireball = ownsFireball(rewards)
  // A replay after spending the last point must still let the wizard reach another settlement.
  const teachPurchase = pending.upgrade && !fireball && (!captures || points > 0)
  const attack = !captures || !teachPurchase
  const opening = !captures && pending.capture
  if (attack && !pending.draw && pending.erase && eraserReady) {
    return { step: 'erase' as const, moveWizard: !pending.wizard, confined: opening, zoomLimited: opening, zoom: opening, pan: opening, upgrade: false, attack: true }
  }
  const step = lessons.find(key => {
    if (!pending[key] || key === 'erase') return false
    if (key === 'capture') return attack
    if (key === 'upgrade') return teachPurchase
    if (key === 'closeUpgrades' || key === 'selectFireball' || key === 'castFireball') return fireball
    return true
  })
  const available = (key: Lesson) => !pending[key] || step === key
  const learningSpell = step === 'upgrade' && points > 0 || step === 'closeUpgrades' || step === 'selectFireball' || step === 'castFireball'
  const confined = opening || captures === 1 && learningSpell && (pending.pan || pending.zoom)
  const camera = confined || step !== 'draw'
  return {
    step, confined, moveWizard: available('wizard'),
    zoomLimited: confined || step === 'pan' && pending.zoom,
    zoom: camera || available('zoom'),
    pan: camera || available('pan'),
    upgrade: !teachPurchase || step === 'upgrade',
    attack,
  }
}

export function lessonPhase(elapsed: number) {
  if (elapsed < 520) return 'complete'
  if (elapsed < 1100) return 'exit'
  if (elapsed < 1400) return 'reveal'
  return 'active'
}

export function nearEnemy(point: Point, sites: readonly (Point & { id: number })[], owned: ReadonlyMap<number, Point>): boolean {
  let nearest = 560 ** 2
  let enemy = false
  for (const site of sites) {
    const distance = (point.x - site.x) ** 2 + (point.y - site.y) ** 2
    if (distance >= nearest) continue
    nearest = distance
    enemy = !owned.has(site.id)
  }
  return enemy
}
