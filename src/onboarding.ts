import type { Point } from './world.ts'
import type { CampaignProgress } from './campaign-codec.ts'
import { openingMilestones } from './progression.ts'

export const lessons = ['draw', 'erase', 'capture', 'zoom', 'pan', 'upgrade', 'switch'] as const
export type Lesson = typeof lessons[number]
export type Onboardings = Readonly<Record<Lesson, boolean>>

export function restoreOnboardings(progress: CampaignProgress): Onboardings {
  return {
    erase: true,
    capture: !progress.owned.length,
    zoom: true,
    pan: true,
    upgrade: progress.openingMilestone === openingMilestones.factionChoice,
    switch: true,
    ...progress.onboardings,
    draw: !progress.lineDrawn,
  }
}

export function saveOnboardings({ draw, ...onboardings }: Onboardings) {
  return { lineDrawn: !draw, onboardings }
}

export function onboardingControls(pending: Onboardings, captures: number, points: number, eraserReady: boolean) {
  const attack = !captures || !pending.upgrade || !points
  if (attack && !pending.draw && pending.erase && eraserReady) {
    return { step: 'erase' as const, zoom: false, pan: false, upgrade: false, switch: false, attack: true }
  }
  // A replayed capture needs troops. Finish the purchase first if attacks are locked.
  const step = lessons.find(key => key !== 'erase' && pending[key] && (key !== 'capture' || attack))
  const available = (key: Lesson) => !pending[key] || step === key
  // Replaying capture in an existing kingdom requires travelling to a new settlement.
  const travelling = step === 'capture' && captures > 0
  return {
    step,
    zoom: travelling || available('zoom'),
    pan: travelling || available('pan'),
    upgrade: available('upgrade'),
    switch: available('switch'),
    attack,
  }
}

export function lessonPhase(elapsed: number) {
  if (elapsed < 150) return 'complete'
  if (elapsed < 730) return 'fold'
  if (elapsed < 1030) return 'reveal'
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
