import type { Race } from '../src/content/races.ts'
import type { MaterialRecipe } from '../src/content/materials.ts'
import { bottomRows, contactInk, contactStrip } from '../src/rendering/contact.ts'
import { pixels } from '../src/rendering/pixels.ts'

// Top edges of the foreground stakes and masonry on the projected 4× sheet.
// Only the part crossing the guard needs a mask. The opposite slope mirrors it.
type Edge = readonly (readonly [number, number])[]
const diagonal = {
  humans: {
    wood: [[104, 132], [115, 118], [126, 132], [133, 126], [144, 140], [150, 135], [161, 148], [168, 143], [176, 154]],
    brick: [[104, 132], [117, 119], [137, 128], [137, 146], [145, 150], [157, 136], [176, 145]],
    stone: [[104, 132], [117, 119], [138, 128], [138, 145], [145, 149], [157, 136], [176, 145]],
  },
  demons: {
    wood: [[100, 126], [110, 118], [120, 134], [127, 128], [137, 142], [143, 136], [153, 151], [160, 144], [170, 155]],
    brick: [[104, 130], [117, 119], [136, 128], [136, 145], [142, 148], [154, 138], [175, 147]],
    stone: [[104, 130], [117, 119], [136, 128], [136, 144], [143, 147], [155, 138], [175, 147]],
  },
} as const

// Plain and staffed faces share a background. Isolate the four poses before
// correcting the wall slope so the same upright figure fits every material.
export function wallGuards(walls: CanvasImageSource, cell: number) {
  return Array.from({ length: 4 }, (_, face) => {
    const width = 64, height = 72
    const { ctx, canvas } = pixels(width, height + 6)
    const rear = face >= 2
    const left = face * cell + (cell - width) / 2, top = rear ? 68 : 52
    function crop(x: number) {
      ctx.clearRect(0, 0, width, height)
      ctx.drawImage(walls, x, top, width, height, 0, 0, width, height)
      return ctx.getImageData(0, 0, width, height)
    }
    const plain = new Uint32Array(crop(left).data.buffer)
    const guard = crop(left + 4 * cell)
    const pixels32 = new Uint32Array(guard.data.buffer)
    for (let i = 0; i < pixels32.length; i++) if (pixels32[i] === plain[i]) pixels32[i] = 0
    ctx.putImageData(guard, 0, 0)
    if (rear) contactStrip(ctx, bottomRows(canvas), 0, 0, { thickness: 5, ink: contactInk }, (_, y) => y >= height - 4)
    return canvas
  })
}

export function placeGuard(ctx: OffscreenCanvasRenderingContext2D, race: Race, material: MaterialRecipe,
  face: number, guard: OffscreenCanvas) {
  const sign = face % 2 ? -1 : 1
  const rear = face >= 2
  const size = ctx.canvas.width
  ctx.globalCompositeOperation = 'source-over'
  if (!rear) {
    ctx.beginPath()
    ctx.moveTo(sign > 0 ? size : 0, 0)
    ctx.lineTo(sign > 0 ? 0 : size, 0)
    const edge: Edge = diagonal[race][material]
    for (const [x, y] of edge) ctx.lineTo(sign > 0 ? x : size - x, y)
    ctx.clip()
  }
  const x = (size - guard.width) / 2 + sign * (rear ? -8 : 24)
  const y = rear ? (race === 'humans' ? 102 : 97) : 75
  ctx.drawImage(guard, x, y)
}

// A straight sentry turns and fires at runtime. Expose the boards between the
// three blocks, keeping the solid front of a timber palisade intact.
export function parapet(source: OffscreenCanvas, race: Race, material: MaterialRecipe) {
  const { ctx, canvas } = pixels(source.width, source.height)
  ctx.drawImage(source, 0, 0)
  if (material !== 'wood') {
    const gap = race === 'humans' ? 17 : 19
    const end = material === 'brick' ? 110 : 108
    ctx.clearRect(113 - gap, 0, gap, end)
    ctx.clearRect(143, 0, gap, end)
  }
  return canvas
}
