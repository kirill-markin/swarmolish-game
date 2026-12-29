import type { CampaignProgress } from './campaign-codec.ts'
import { openingMilestones } from './progression.ts'

export const lessons = ['draw', 'capture', 'zoom', 'pan', 'upgrade', 'switch'] as const
export type Lesson = typeof lessons[number]
export type Onboardings = Readonly<Record<Lesson, boolean>>

export function restoreOnboardings(progress: CampaignProgress): Onboardings {
  return {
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

export function onboardingControls(pending: Onboardings, captures: number, points: number) {
  // A replayed capture needs troops. Finish the purchase first if spawning is locked.
  const spawn = !captures || !pending.upgrade || !points
  const step = lessons.find(key => pending[key] && (key !== 'capture' || spawn))
  const available = (key: Lesson) => !pending[key] || step === key
  // Replaying capture in an existing kingdom requires travelling to a new settlement.
  const travelling = step === 'capture' && captures > 0
  return {
    step,
    zoom: travelling || available('zoom'),
    pan: travelling || available('pan'),
    upgrade: available('upgrade'),
    switch: available('switch'),
    spawn,
  }
}
