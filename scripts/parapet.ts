import type { Race } from '../src/content/races.ts'
import type { MaterialRecipe } from '../src/content/materials.ts'
import { pixels } from '../src/rendering/pixels.ts'

export function placeGuard(ctx: OffscreenCanvasRenderingContext2D, face: number,
  { canvas: guard, feet }: { canvas: OffscreenCanvas, feet: number }) {
  const sign = face % 2 ? -1 : 1
  const rear = face >= 2
  // The entire near wall is in front of the guard, including the outline of each stake.
  ctx.globalCompositeOperation = rear ? 'source-over' : 'destination-over'
  const x = (ctx.canvas.width - guard.width) / 2 + sign * (rear ? -8 : 16)
  const y = (rear ? 166 : 144) - feet
  ctx.drawImage(guard, x, y)
}

// A straight sentry turns and fires at runtime. Expose the boards between the
// three blocks, keeping the solid front of a timber palisade intact.
export function parapet(source: OffscreenCanvas, race: Race, material: MaterialRecipe) {
  const { ctx, canvas } = pixels(source.width, source.height)
  ctx.drawImage(source, 0, 0)
  if (material !== 'wood') {
    const gap = race === 'humans' ? 17 : 19
    ctx.clearRect(113 - gap, 0, gap, 110)
    ctx.clearRect(143, 0, gap, 110)
  }
  return canvas
}
