import type { GameSnapshot, Point } from './world.ts'
import type { battleSnapshots } from './battle-snapshots.ts'
import { drawGoal, eraseGoal } from './lesson.ts'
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

type LessonHandlers = {
  controls: () => ReturnType<typeof onboardingControls> | undefined
  strays: () => readonly { id: number, erased?: number }[] | undefined
  nearby: (frame: GameSnapshot) => boolean
  owned: (frame: GameSnapshot) => boolean
  onEraseGoal: () => void
  showObjectives: () => void
  showCompletion: (key: Lesson) => void
  updateOnboarding: () => void
  save: () => void
}

export function battleLessons(progress: CampaignProgress, snapshots: ReturnType<typeof battleSnapshots>, handlers: LessonHandlers) {
  // Transfers can reach the worker before the frozen open-country pose is removed.
  let inspectionStrays: Set<number> | undefined
  const lesson = {
    pending: restoreOnboardings(progress), lineDrawn: false, drawn: 0, erased: 0, eraserReady: false,
    finishStep, completeActive, countErased, check, freeze,
    receive(frame: GameSnapshot, erased: number) {
      countErased(erased)
      if (lesson.pending.draw) check(frame)
    },
  }

  function freeze(current: GameSnapshot | undefined) {
    const troops = lesson.pending.draw && handlers.strays()
    inspectionStrays = troops ? new Set(troops.filter(t => t.erased === undefined).map(t => t.id)) : undefined
    const resume = snapshots.freeze()
    if (inspectionStrays) {
      snapshots.afterInspection(() => { inspectionStrays = undefined })
      if (current) check(current)
    }
    return resume
  }

  function finishStep(key: Lesson) {
    lesson.pending = { ...lesson.pending, [key]: false }
    snapshots.afterInspection(() => handlers.showCompletion(key))
  }

  function completeActive(key: Lesson) {
    if (handlers.controls()?.step !== key) return
    finishStep(key)
    handlers.save()
  }

  function countErased(count: number) {
    if (!lesson.pending.erase || handlers.controls()?.step !== 'erase' || !lesson.eraserReady || !count) return
    lesson.erased = Math.min(eraseGoal, lesson.erased + count)
    snapshots.afterInspection(handlers.showObjectives)
    if (lesson.erased < eraseGoal) return
    handlers.onEraseGoal()
    completeActive('erase')
  }

  function check(frame: GameSnapshot) {
    const controls = handlers.controls()
    if (!controls) return
    let count = frame.count
    if (inspectionStrays) {
      for (const joined of frame.joined ?? []) inspectionStrays.delete(joined)
      count += inspectionStrays.size
    } else {
      const troops = handlers.strays()
      if (!troops) return
      for (const troop of troops) if (troop.erased === undefined) count++
    }
    if (!handlers.nearby(frame)) return
    const canErase = lesson.pending.erase && controls.attack && !handlers.owned(frame)
    if (lesson.pending.draw) {
      if (count !== lesson.drawn) {
        lesson.drawn = count
        snapshots.afterInspection(handlers.showObjectives)
      }
      if (lesson.lineDrawn && count >= drawGoal) {
        lesson.eraserReady = canErase
        return completeActive('draw')
      }
    }
    if (snapshots.frozen) return
    const ready = !lesson.pending.draw && canErase && count > 0
    if (ready !== lesson.eraserReady) {
      lesson.eraserReady = ready
      handlers.updateOnboarding()
    }
  }

  return lesson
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
