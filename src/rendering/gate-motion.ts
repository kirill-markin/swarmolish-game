import { materialRecipes, type MaterialRecipe } from '../content/materials.ts'
import type { Shadow } from './shadows.ts'

// Right of the town animations. The three wooden shutters share their art
// across materials. The two diagonal bastion shutters use the actual rampart.
export const gateSize = 40
export const gateTop = 28
export const openGate = 5
const steps = openGate - 1
const left = 3280, top = 1520

export function slidingPanel(slope: number, material: MaterialRecipe | undefined, stage: number, frame: number) {
  const kind = material ? 3 + materialRecipes.indexOf(material) * 2 + Number(slope < 0) : slope + 1
  const i = (kind * 3 + stage) * steps + frame - 1
  return { u: left + i % 14 * gateSize, v: top + Math.floor(i / 14) * gateSize }
}

// Shadows include both posts so sliding leaves never cast twice on the ground.
export function slidingShadow(slope: number, material: MaterialRecipe, bastion: boolean, frame: number): Shadow {
  const kind = bastion ? 3 + Number(slope < 0) : slope + 1
  const i = materialRecipes.indexOf(material) * 5 * steps + kind * steps + frame - 1
  return { u: left + i % 7 * 78, v: top + 6 * gateSize + Math.floor(i / 7) * 44, width: 78, height: 44, left: 32, top: 18 }
}

// Track motion only in a live renderer. A preview, a fresh session or a
// repaired gate starts at the authoritative endpoint. Reverse in place on alarm.
export function gateMotion() {
  let end = 0, target = 0, last = -Infinity
  return (open: boolean, time: number, snap: boolean) => {
    const next = open ? openGate : 0
    const step = 60
    if (snap || last === -Infinity || time < last) end = time
    else if (target !== next) end = time + openGate * step - Math.max(0, end - time)
    last = time
    target = next
    const remaining = Math.max(0, (end - time) / step)
    return Math.round(open ? openGate - remaining : remaining)
  }
}
