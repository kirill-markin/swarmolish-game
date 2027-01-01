import type { Soundscape } from './generation/soundscape.ts'
import type { Camera } from './audio.ts'
import type { GameSnapshot, Point } from './world.ts'
import { projection, stride } from './world-core.ts'

export type SoundScene = Soundscape & { battle: number, overview: boolean, distance: number, horde: number }

export function soundView({ site, view, width }: Camera) {
  const x = site.x + view.w / 2 - view.cx
  const y = site.y + (view.h / 2 - view.cy) / projection
  const distance = Math.min(1, Math.max(0, Math.log2(2 * view.w / width) / 3.15))
  return { x, y, width: view.w, height: view.h / projection, distance }
}

// Sample the packed run phases without tracking individual soldiers.
export function activity(frame: GameSnapshot, origin: Point, view: ReturnType<typeof soundView>, footsteps: boolean) {
  const { data, count } = frame
  const step = Math.max(1, Math.ceil(count / 24))
  let moving = 0, fighting = 0
  for (let i = 0; i < data.length; i += step * stride) {
    if (Math.abs(origin.x + data[i] - view.x) > view.width * .55 ||
      Math.abs(origin.y + data[i + 1] - view.y) > view.height * .55) continue
    if (data[i + 4] >= 0) fighting += step
    else if (footsteps && data[i + 3] >= 0) moving += step
  }
  return { moving, fighting }
}
