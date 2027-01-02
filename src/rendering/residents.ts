import { residentDye } from './home-colors.ts'
import type { Race } from '../content/races.ts'
import type { StagingView } from './frame.ts'
import { direction } from '../facing.ts'
import { repairInterval } from '../simulation/support-rules.ts'
import { deathTicks, projection, type CivilianSnapshot, type GameSnapshot } from '../world.ts'
import { deathFrames } from './effects.ts'
import { deathTransform } from './unit-effects.ts'
import { fallenFrame, unitFrame } from './unit-sheet.ts'

export const residentPose = {
  walk: 0, step: 1, opposite: 2, run: 3, sprint: 4, bound: 5,
  tap: 6, rebound: 7, carry: 8, sort: 9, raise: 10, gather: 11, fall: fallenFrame, kneel: 13,
} as const
const pose = residentPose
const walk = [pose.walk, pose.step, pose.walk, pose.opposite]
const run = [pose.run, pose.sprint, pose.run, pose.bound]

function activityFrame({ activity, runPhase }: CivilianSnapshot, tick: number, slot: number, reduced: boolean) {
  switch (activity) {
    case 'walk':
    case 'flee':
      return runPhase < 0 ? pose.carry : (activity === 'walk' ? walk : run)[Math.floor(runPhase / 3)]
    case 'repair': {
      const beat = tick % (repairInterval / 4)
      return reduced || beat < 3 ? pose.tap : beat < 8 ? pose.rebound : pose.raise
    }
    case 'idle': {
      const age = (tick + slot * 31) % 90
      return reduced || age < 45 ? pose.carry : age < 60 ? pose.gather : pose.sort
    }
    case 'dead': return pose.kneel
  }
}

export type DrawResident = (d: number, frame: number, x: number, feet: number, transform: number, dye: number) => void

export function drawResidents(view: StagingView, old: GameSnapshot, now: GameSnapshot, alpha: number, reduced: boolean, draw: DrawResident, race: Race) {
  if (!now.civilians) return
  const previous = old.sessionId === now.sessionId && old.district === now.district ? old.civilians : undefined
  const tile = unitFrame('civilian', 0, 0)
  for (const [slot, person] of now.civilians.entries()) {
    const { facing, activity, diedAt } = person
    const age = diedAt === undefined ? 0 : now.tick - diedAt
    if (activity === 'dead' && (diedAt === undefined || age >= deathTicks)) continue
    // Peace can repopulate a dead slot on a different street.
    const last = previous?.[slot]
    const from = last && last.activity !== 'dead' ? last : person
    const x = view.cx + from.x + (person.x - from.x) * alpha
    const feet = view.cy + (from.y + (person.y - from.y) * alpha) * projection
    if (!view.uncropped && (x + tile.left < 0 || x - tile.left >= view.w || feet + tile.height - tile.feet < 0 || feet - tile.feet >= view.h)) continue
    const dye = residentDye(race, slot)
    const fall = Math.floor(age * deathFrames / deathTicks)
    if (activity === 'dead' && (reduced || fall >= 2)) {
      draw(direction(facing), fallenFrame, x, feet, deathTransform(fall), dye)
    } else {
      draw(direction(facing), activityFrame(person, now.tick, slot, reduced), x, feet, 0, dye)
    }
  }
}
