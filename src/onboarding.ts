import type { Point } from './world.ts'
import type { CampaignProgress } from './campaign-codec.ts'
import { gameModes } from './game-mode.ts'
import { identity } from './generation/campaign-base.ts'
import { openingMilestones, type Rewards } from './progression.ts'

export const westernVillageId = identity(-1, 0)
export const lessons = ['draw', 'erase', 'capture', 'upgrade', 'switch', 'pan', 'zoom', 'home', 'wizard', 'village'] as const
export type Lesson = typeof lessons[number]
export type Onboardings = Readonly<Record<Lesson, boolean>>
export const skippedOnboardings: Onboardings = {
  draw: false, erase: false, capture: false, upgrade: false, switch: false, pan: false, zoom: false, home: false, wizard: false, village: false,
}

export function restoreOnboardings(progress: CampaignProgress): Onboardings {
  if (!gameModes[progress.mode].onboarding) return skippedOnboardings
  const home = progress.onboardings?.home ?? progress.onboardings?.zoom ?? true
  const wizard = progress.onboardings?.wizard ?? home
  return {
    erase: true,
    capture: !progress.owned.length,
    zoom: true,
    home,
    wizard,
    pan: true,
    upgrade: progress.openingMilestone === openingMilestones.factionChoice,
    switch: true,
    ...progress.onboardings,
    village: (progress.onboardings?.village ?? wizard) && !progress.owned.some(({ col, row }) => identity(col, row) === westernVillageId),
    draw: !progress.lineDrawn,
  }
}

export function saveOnboardings({ draw, ...onboardings }: Onboardings) {
  return { lineDrawn: !draw, onboardings }
}

export function onboardingControls(pending: Onboardings, captures: number, points: number, rewards: Rewards, eraserReady: boolean) {
  const attack = !captures || !pending.upgrade || !points
  const opening = !captures && pending.capture
  if (attack && !pending.draw && pending.erase && eraserReady) {
    return { step: 'erase' as const, moveWizard: !pending.wizard, confined: opening, zoomLimited: opening, zoom: opening, pan: opening, upgrade: false, switch: false, attack: true }
  }
  // A replayed capture needs troops. Finish the purchase first if attacks are locked.
  const canSwitch = points > 0 || rewards.some(reward => reward.kind === 'unit')
  const step = lessons.find(key => key !== 'erase' && pending[key] && (key !== 'capture' || attack)
    && (key !== 'switch' || canSwitch))
  const available = (key: Lesson) => !pending[key] || step === key
  const preparingArmy = step === 'upgrade' && points > 0 || step === 'switch'
  const confined = opening || captures === 1 && preparingArmy && (pending.pan || pending.zoom)
  const camera = confined || step !== 'draw'
  return {
    step, confined, moveWizard: available('wizard'),
    zoomLimited: confined || step === 'pan' && pending.zoom,
    zoom: camera || available('zoom'),
    pan: camera || available('pan'),
    upgrade: available('upgrade'),
    switch: available('switch'),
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
