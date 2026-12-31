import type { Race } from '../src/content/races.ts'
import type { Prop } from '../src/generation/neighborhood.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { projection } from '../src/world-core.ts'

type Kind = Prop['kind']
type Surface = (x: number, y: number) => number

// Measurements of the original drawings in logical atlas pixels, shared by both materials.
// The two rises are positive magnitudes per pixel across each face. Drop registers the drawing
// to its ground point or attachment. Use aligned for originals drawn directly on the world grid.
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

const surfaces: Record<Race, Record<Kind, Surface>> = {
  humans: {
    lamp: aligned, sign: aligned, well: aligned, stall: faces(19, .40, .42, 1),
    fence: aligned, cart: faces(16, .51, .6, 0), yard: aligned,
  },
  demons: {
    lamp: aligned, sign: aligned, well: drum(14, 25, 8, 3), stall: faces(19, .36, .55, 1),
    fence: faces(0, .5, .57, -1), cart: faces(16, .53, .62, -.5), yard: aligned,
  },
}

export function projectProp(tile: OffscreenCanvas, race: Race, kind: Kind): OffscreenCanvas {
  const shift = surfaces[race][kind]
  if (shift === aligned) return tile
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
