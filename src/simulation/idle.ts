import { mix } from '../generation/campaign-base.ts'
import type { Point } from '../world.ts'

export const idleRadius = 15
export const crowdGap = 6
const idlePace = .85
export const rest = { stand: 0, sit: 1, lie: 2 } as const
export type Rest = typeof rest[keyof typeof rest]
export type Walk = Point & { until: number, pace: number }
export type Activity = { choice: number, start: number, until: number, sitFrom: number, sitUntil: number, pose: Rest, walk?: Walk }

// Let the brush reach adjacent positions and stagger the first choices across ticks.
export function firstIdleTick(id: number, tick: number): number {
  return tick + 4 + mix(id) % 9
}

// Opposite neighbors cancel in a separation vector, but leave two wide gaps in a line.
function opening(angles: number[], seed: number): number | undefined {
  if (angles.length < 2) return
  angles.sort((a, b) => a - b)
  let best = 0
  let direction: number | undefined
  let previous = angles[angles.length - 1] - 2 * Math.PI
  for (const angle of angles) {
    const gap = angle - previous
    seed = mix(seed)
    const score = gap + (seed % 100) / 200
    if (gap > .8 * Math.PI && score > best) {
      best = score
      direction = previous + gap / 2 + ((seed >>> 16) % 25 - 12) / 100
    }
    previous = angle
  }
  return direction
}

// Two independent draws favor the middle of the range. All times are 30 Hz ticks.
function duration(seed: number, min: number, max: number): number {
  return min + Math.round((max - min) * ((seed >>> 16) + (seed & 65535)) / 131070)
}

export function nextActivity(home: Point, position: Point, id: number, tick: number, last: Activity | undefined,
  role: 'troop' | 'guard' | 'survivor', angles?: number[]): Activity {
  const seed = mix(Math.imul(id, 379) + tick)
  const timing = mix(seed)
  const energy = mix(id) % 13 - 6
  const guard = role === 'guard'
  // Move around the 100 weighted slots to avoid back-to-back naps.
  const choice = last ? (last.choice + 25 + seed % 51) % 100 : role === 'survivor' ? 0 : seed % 100
  const from = last?.pose ?? rest.stand
  const dx = position.x - home.x, dy = position.y - home.y
  const room = idleRadius - Math.hypot(dx, dy)
  const heading = angles && room >= idleRadius / 2 ? opening(angles, seed) : undefined
  const walk = choice < (guard ? 30 : 25) + energy || (heading !== undefined && timing % 3 !== 0)
  const pose = walk || choice < (guard ? 70 : 60) + energy ? rest.stand : choice < (guard ? 92 : 85) + energy ? rest.sit : rest.lie
  const rise = from === rest.lie && pose === rest.stand ? duration(mix(timing), 45, 75) : 0
  const settle = pose === rest.lie && from === rest.stand ? duration(mix(timing), 60, 90) : 0
  const upright = walk ? from !== rest.stand : pose !== rest.stand && (!last || last.walk)
  const pause = upright ? duration(mix(seed ^ 317), 30, last ? 60 : 120) : 0
  const sitFrom = tick + (settle ? pause : 0)
  const sitUntil = sitFrom + rise + settle
  const start = tick + rise + settle + pause
  const transition = { choice, start, sitFrom, sitUntil, pose }
  if (!walk) {
    const length = pose === rest.lie ? duration(timing, 210, 360)
      : pose === rest.sit ? duration(timing, 120, 240) : duration(timing, 60, 150)
    return { ...transition, until: start + length }
  }

  const angle = heading ?? (dx || dy ? Math.atan2(dy, dx) + 1.8 + (seed % 270) / 100 : (seed % 360) * Math.PI / 180)
  const origin = heading === undefined ? home : position
  const distance = heading === undefined ? idleRadius - seed % 5 : Math.min(room, idleRadius - seed % 10)
  const x = origin.x + Math.cos(angle) * distance, y = origin.y + Math.sin(angle) * distance
  const length = duration(timing, 15, 45)
  const until = start + length
  const pace = Math.min(idlePace, Math.hypot(x - position.x, y - position.y) / length)
  return { ...transition, until, walk: { x, y, pace, until } }
}

export function restPose(activity: Activity, tick: number): Rest {
  if (tick >= activity.start) return activity.pose
  return tick >= activity.sitFrom && tick < activity.sitUntil ? rest.sit : rest.stand
}

// Keep the siege approach and return to post independent of peaceful rest choices.
export function postWalk(home: Point, id: number, tick: number): Walk {
  const phase = tick + id * 37
  const angle = id * 2.4 + Math.floor(phase / 83) * 2.1
  const distance = idleRadius - id % 7
  return { x: home.x + Math.cos(angle) * distance, y: home.y + Math.sin(angle) * distance,
    until: tick + 83 - phase % 83, pace: idlePace }
}

export function idleStep(x: number, y: number, goal: Walk): (Point & { length: number }) | undefined {
  const dx = goal.x - x, dy = goal.y - y
  const distance = Math.hypot(dx, dy)
  if (distance < .001) return
  if (distance <= goal.pace) return { x: goal.x, y: goal.y, length: distance }
  const pace = goal.pace / distance
  return { x: x + dx * pace, y: y + dy * pace, length: goal.pace }
}
