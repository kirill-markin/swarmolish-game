import type { SiteRecipe } from '../src/content/building-art.ts'
import type { Race } from '../src/content/races.ts'
import type { Prop } from '../src/generation/neighborhood.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { sailTiles } from '../src/rendering/sheet.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { projection } from '../src/world-core.ts'

type Kind = 'keep' | SiteRecipe | Prop['kind']
type Surface = (x: number, y: number) => number

// Measurements of the original drawings in logical atlas pixels, shared by both materials.
// The two rises are positive magnitudes per pixel across each face. Drop registers the drawing
// to its ground point or attachment. Use aligned for originals drawn directly on the world grid.
const aligned = () => 0

function faces(corner: number, left: number, right: number, drop: number): Surface {
  return x => drop + Math.abs(x - corner) * ((x < corner ? left : right) - projection)
}

// Keep the portal ring, eye, horns and nest upright above their sloping masonry.
function foundation(corner: number, left: number, right: number, drop: number, base: number): Surface {
  const shift = faces(corner, left, right, drop)
  return (x, y) => shift(x, y) * Math.max(0, Math.min(1, (y - base + 40) / 40))
}

// A gable's apex and the corner directly below its eaves bound the sloping roof plane.
// Move the seam along that plane so the ridge stays parallel to its own eave.
function gable(corner: number, left: number, right: number, drop: number,
  eave: number, apex: number, peak: number): Surface {
  const side = Math.sign(corner - apex), half = Math.abs(corner - apex)
  const front = projection - (side > 0 ? left : right)
  const back = projection - (side > 0 ? right : left)
  const height = eave - peak + half * (projection + front)
  return (x, y) => {
    const dx = (x - corner) * side
    const t = Math.max(0, Math.min(1, (eave + drop - projection * dx - y) / height))
    return drop + front * dx - (front + back) * Math.max(0, dx + half * t)
  }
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

const millRoof = drum(72, 53, 30, 17)
const hubOffset = millRoof(72 + sailTiles.dx, 115 + sailTiles.dy)

const surfaces: Record<Race, Record<Kind, Surface | null>> = {
  humans: {
    keep: aligned,
    hut: faces(77, .5, .57, 0),
    manor: aligned,
    abbey: aligned,
    house: gable(71, .41, .55, 0, 106, 53, 82),
    mill: (x, y) => millRoof(x, y + hubOffset) - hubOffset,
    watchtower: drum(72, 59, 24, 10),
    barracks: gable(66, .41, .42, 3, 106, 43, 76),
    hospital: gable(78, .41, .53, 2, 101, 51, 70),
    workshop: aligned,
    stables: aligned,
    aviary: null,
    menagerie: null,
    bombard: drum(71, 76, 24, 10),
    market: aligned,
    inn: aligned,
    bakery: aligned,
    granary: aligned,
    smithy: aligned,
    chapel: aligned,
    cottage: aligned,
    lodge: aligned,
    lamp: aligned, sign: aligned, well: aligned, stall: faces(19, .40, .42, 1),
    fence: aligned, cart: faces(16, .51, .6, 0), yard: aligned,
  },
  demons: {
    keep: foundation(82, .33, .42, 3, 104),
    hut: aligned,
    manor: gable(60, .41, .46, 2, 89, 42, 64),
    abbey: aligned,
    house: gable(74, .54, .53, -1, 105, 54, 85),
    mill: drum(77, 70, 30, 18),
    watchtower: foundation(77, .31, .46, 1, 84),
    barracks: faces(85, .4, .45, 2),
    hospital: null,
    workshop: foundation(82, .23, .42, 2, 98),
    stables: foundation(91, .25, .48, 3, 101),
    aviary: foundation(74, .28, .4, 2, 95),
    menagerie: foundation(96, .24, .45, 4, 94),
    bombard: drum(75, 82, 28, 16),
    market: faces(43, .37, .49, 2),
    inn: aligned,
    bakery: gable(41, .42, .58, 1, 50, 25, 25),
    granary: aligned,
    smithy: aligned,
    chapel: drum(36, 51, 25, 10),
    cottage: drum(36, 44, 21, 8),
    lodge: aligned,
    lamp: aligned, sign: aligned, well: drum(14, 25, 8, 3), stall: faces(19, .36, .55, 1),
    fence: faces(0, .5, .57, -1), cart: faces(16, .53, .62, -.5), yard: aligned,
  },
}

export function projectArchitecture(tile: OffscreenCanvas, race: Race, kind: Kind): OffscreenCanvas {
  const shift = surfaces[race][kind]
  if (!shift) throw new RangeError(`Unknown ${race} building art: ${kind}`)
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
