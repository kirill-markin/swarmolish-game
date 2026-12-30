import type { SiteRecipe } from '../src/content/building-art.ts'
import type { MaterialRecipe } from '../src/content/materials.ts'
import type { Race } from '../src/content/races.ts'
import type { Prop } from '../src/generation/neighborhood.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { sailTiles } from '../src/rendering/sheet.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { projection } from '../src/world-core.ts'

type Kind = 'keep' | SiteRecipe | Prop['kind']
type Surface = (x: number, y: number) => number

// Measurements of the original drawings in logical atlas pixels, shared by the three materials.
// The two rises are positive magnitudes per pixel across each face. Drop registers the drawing
// to its ground point or attachment. Use aligned for originals drawn directly on the world grid.
const aligned = () => 0

function faces(corner: number, left: number, right: number, drop: number): Surface {
  return x => drop + Math.abs(x - corner) * ((x < corner ? left : right) - projection)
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
const aviaryTower = gable(80, .15, .49, 4, 82, 65, 60)

const surfaces: Record<Race, Record<Kind, Surface>> = {
  humans: {
    keep: faces(75, .48, .62, -2),
    hut: faces(77, .5, .57, 0),
    manor: gable(89, .23, .56, 4, 82, 109, 50),
    abbey: gable(76, .33, .54, 2, 94, 54, 59),
    house: gable(71, .41, .55, 0, 106, 53, 82),
    mill: (x, y) => millRoof(x, y + hubOffset) - hubOffset,
    watchtower: drum(72, 59, 24, 10),
    barracks: gable(66, .41, .42, 3, 106, 43, 76),
    hospital: gable(78, .41, .53, 2, 101, 51, 70),
    workshop: gable(66, .27, .49, 3, 101, 50, 79),
    arsenal: faces(81, .24, .67, 4),
    stables: gable(86, .39, .48, 4, 99, 104, 72),
    aviary: faces(63, .42, .49, 1),
    menagerie: gable(78, .24, .55, 5, 98, 50, 67),
    bombard: drum(75, 79, 27, 16),
    market: faces(36, .39, .53, 1),
    inn: gable(40, .34, .44, 2, 39, 51, 25),
    bakery: gable(36, .3, .52, 2, 48, 21, 30),
    granary: gable(45, .35, .49, 3, 50, 53, 30),
    smithy: gable(45, .33, .59, 3, 51, 26, 30),
    chapel: gable(38, .31, .49, 2, 51, 25, 30),
    cottage: drum(36, 44, 21, 8),
    lodge: gable(39, .16, .45, 3, 53, 27, 26),
    lamp: aligned, sign: aligned, well: aligned, stall: faces(19, .40, .42, 1),
    fence: aligned, cart: faces(16, .51, .6, 0), yard: aligned,
  },
  demons: {
    keep: faces(85, .47, .48, 1),
    hut: gable(75, .32, .58, 2, 99, 36, 82),
    manor: gable(60, .41, .46, 2, 89, 42, 64),
    abbey: gable(72, .36, .44, 2, 96, 52, 61),
    house: gable(74, .54, .53, -1, 105, 54, 85),
    mill: drum(77, 70, 30, 18),
    watchtower: drum(70, 56, 22, 9),
    barracks: faces(85, .4, .45, 2),
    hospital: drum(72, 95, 34, 16),
    workshop: gable(72, .32, .45, 3, 101, 57, 80),
    arsenal: faces(76, .36, .45, 3),
    stables: gable(91, .31, .51, 5, 102, 106, 84),
    aviary: (x, y) => aviaryTower(Math.max(46, Math.min(95, x)), y),
    menagerie: gable(85, .25, .42, 5, 96, 57, 68),
    bombard: drum(75, 82, 28, 16),
    market: faces(43, .37, .49, 2),
    inn: gable(39, .26, .47, 2, 47, 23, 23),
    bakery: gable(41, .42, .58, 1, 50, 25, 25),
    granary: gable(42, .3, .47, 3, 50, 30, 23),
    smithy: gable(47, .26, .45, 3, 50, 22, 32),
    chapel: drum(36, 51, 25, 10),
    cottage: drum(36, 44, 21, 8),
    lodge: gable(40, .15, .55, 3, 51, 25, 24),
    lamp: aligned, sign: aligned, well: drum(14, 25, 8, 3), stall: faces(19, .36, .55, 1),
    fence: faces(0, .5, .57, -1), cart: faces(16, .53, .62, -.5), yard: aligned,
  },
}

// Armored variants have their own corner posts and wider eaves.
const armored: Record<Race, Record<'arsenal' | 'menagerie', Surface>> = {
  humans: { arsenal: faces(81, .28, .69, 3), menagerie: gable(78, .34, .64, 3, 98, 50, 67) },
  demons: { arsenal: faces(76, .45, .51, 2), menagerie: gable(85, .32, .48, 4, 96, 57, 68) },
}

export function projectArchitecture(tile: OffscreenCanvas, race: Race, kind: Kind, material: MaterialRecipe | undefined): OffscreenCanvas {
  const special = material === 'stone' && (kind === 'arsenal' || kind === 'menagerie')
  const shift = special ? armored[race][kind] : surfaces[race][kind]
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
