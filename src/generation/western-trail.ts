import { levelRoll } from './level-recipe.ts'

// The first half is also available before the world planner starts.
export function westernTrail(seed: number) {
  const roll = levelRoll(seed, 1)
  const bend = 45 + roll(15), ripple = 10 + roll(13)
  const steps = 64
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const sway = bend * Math.sin(5 * Math.PI * t) + ripple * Math.sin(9 * Math.PI * t)
    return { x: i ? -1152 * t : 0, y: Math.floor(48 * t + sway + .5) }
  })
}
