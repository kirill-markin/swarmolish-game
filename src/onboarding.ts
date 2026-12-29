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
  const confined = !captures && pending.capture
  const attack = !captures || !pending.upgrade || !points
  if (attack && !pending.draw && pending.erase && eraserReady) {
    return { step: 'erase' as const, confined, zoom: confined, pan: confined, upgrade: false, switch: false, attack: true }
  }
  // A replayed capture needs troops. Finish the purchase first if attacks are locked.
  const step = lessons.find(key => key !== 'erase' && pending[key] && (key !== 'capture' || attack))
  const available = (key: Lesson) => !pending[key] || step === key
  const camera = confined || step === 'capture' || step === 'zoom'
  return {
    step, confined,
    zoom: camera || available('zoom'),
    pan: camera || available('pan'),
    upgrade: available('upgrade'),
    switch: available('switch'),
    attack,
  }
}

export function lessonPhase(elapsed: number) {
  if (elapsed < 520) return 'complete'
  if (elapsed < 1100) return 'fold'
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
