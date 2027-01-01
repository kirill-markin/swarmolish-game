import type { Race } from '../src/content/races.ts'
import type { Prop } from '../src/generation/neighborhood.ts'
import type { streetProps } from '../src/rendering/prop-layout.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { projection } from '../src/world-core.ts'

// The source measurements are in logical pixels, before snapping to the close grid.
type Surface = (x: number, y: number) => number
const aligned = () => 0

function faces(corner: number, left: number, right: number, drop: number): Surface {
  return x => drop + Math.abs(x - corner) * ((x < corner ? left : right) - projection)
}

// Map the front and back edges of a horizontal rim to their ellipse. Above and below
// the rim, carry the edge displacement along the upright column.
function drum(center: number, rim: number, radius: number, depth: number): Surface {
  return (x, y) => {
    const arc = Math.sqrt(Math.max(0, radius ** 2 - (x - center) ** 2))
    const offset = Math.max(-arc, Math.min(arc, (y - rim) / projection))
    return offset * (projection - depth / radius)
  }
}

// Carry a measured slope along an upright until another surface takes over.
// Blending inside the support keeps it vertical without shifting the feet.
function transition(upper: Surface, lower: Surface, top: number, bottom: number): Surface {
  return (x, y) => {
    const t = Math.max(0, Math.min(1, (y - top) / (bottom - top)))
    return (1 - t) * upper(x, y) + t * lower(x, y)
  }
}

function rail(center: number, rise: number): Surface {
  return x => (center - x) * (projection - rise)
}

function cart(left: number, right: number, corner: number): Surface {
  const box = faces(corner, left, right, 1)
  // Follow the lower contour of the cart bed. The wheel is a vertical disc.
  return (x, y) => {
    const d = y - 25 + Math.abs(x - corner) * projection
    return box(x, y) * Math.max(0, Math.min(1, 1 - d / 3))
  }
}

// The sign blades point in opposite directions and meet only at the post.
function sign(seam: number): Surface {
  const upper = rail(14.5, .16)
  const blades = (x: number, y: number) => {
    const lower = (x - 14.5) * (projection - .08)
    if (x < 14.5) return y > seam + lower ? lower : upper(x, y)
    return Math.max(upper(x, y), Math.min(y - seam, lower))
  }
  return transition(aligned, transition(blades, aligned, 24, 27), 7, 10)
}

// Follow the gable seam between the eave and ridge. The sloping roof itself
// stays pitched, while both horizontal edges follow their ground axes.
function wellRoof(x: number, y: number) {
  const dx = x - 15
  const t = Math.max(0, Math.min(1, (19.75 - dx * projection - y) / 10.5))
  return 1 + (projection - .19) * dx - (2 * projection - .19 - .29) * Math.max(0, dx + 3.75 * t)
}

const barrel = drum(12.5, 15.5, 4.5, 1.65), keg = drum(20.5, 20.75, 4, 1.45)
const surfaces: Record<Race, Record<typeof streetProps[number], Surface>> = {
  humans: {
    lamp: transition(aligned, faces(16.5, .38, .43, .5), 19, 23),
    sign: sign(17.875),
    well: transition(wellRoof, drum(16, 26, 7.5, 2.45), 19, 23),
    stall: transition(rail(17, .33), transition(faces(18, .4, .36, 1), aligned, 27, 30), 18, 21),
    fence: rail(16, .465),
    cart: cart(.36, .41, 15.75),
    yard: transition((x, y) => x < 17 ? barrel(x, y) : keg(x, y), aligned, 23, 26),
  },
  demons: {
    lamp: transition(drum(16, 8.5, 4, 1.1), aligned, 13, 16),
    sign: sign(18.875),
    well: transition(rail(16.5, .15), drum(16, 24.5, 8, 2.3), 17, 20),
    stall: transition(rail(17, .31), transition(faces(17, .4, .37, 1), aligned, 28, 31), 19, 22),
    fence: rail(16, .46),
    cart: cart(.4, .37, 15.25),
    yard: transition(drum(15, 20.5, 7.5, 2.35), aligned, 26, 29),
  },
}

export function projectProp(tile: OffscreenCanvas, race: Race, kind: Prop['kind']): OffscreenCanvas {
  // Courtyard sources are already aligned to the ground grid.
  if (kind === 'crate' || kind === 'bench' || kind === 'planter') return tile
  const shift = surfaces[race][kind]
  const { width, height } = tile
  const { ctx, canvas } = pixels(width, height)
  const source = new Uint32Array(tile.getContext('2d')!.getImageData(0, 0, width, height).data.buffer)
  const frame = ctx.createImageData(width, height)
  const target = new Uint32Array(frame.data.buffer)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const row = y - Math.round(closeScale * shift((x + .5) / closeScale, (y + .5) / closeScale))
      if (row >= 0 && row < height) target[y * width + x] = source[row * width + x]
    }
  }
  if (target.subarray(0, width).some(Boolean) || target.subarray(-width).some(Boolean)) {
    throw new RangeError(`Clipped ${race} ${kind} after projection`)
  }
  ctx.putImageData(frame, 0, 0)
  return canvas
}
