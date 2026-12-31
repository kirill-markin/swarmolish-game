import { pulse } from '../src/rendering/abilities.ts'
import { groundOffset, magicCells } from '../src/rendering/magic-tiles.ts'
import { projection } from '../src/world-core.ts'

type Kind = typeof magicCells[number]
type Row = (x: number, y: number) => number

export const cell = 256

// Source landmarks are measured on the painted rim, excluding flames, rocks and sparks.
// Fit the two halves separately around the ground contact. Carry the space above
// and below the rim with it so the airborne portion keeps its own proportions.
function ring(width: number, back: number, center: number, front: number, offset: number): Row {
  const anchor = (.5 + offset) * cell
  const depth = width * projection / 2
  const top = anchor - depth, bottom = anchor + depth
  return (_, y) => {
    if (y < top) return back + (y - top) * Math.max(1, back / top)
    if (y > bottom) return front + (y - bottom) * Math.max(1, (cell - front) / (cell - bottom))
    const rise = y < anchor ? center - back : front - center
    return center + (y - anchor) * rise / depth
  }
}

// Shift whole columns so the crosses and wisps stay upright along the diagonal.
function diagonal(slope: number, center: number): Row {
  const shift = Math.sign(slope) * projection - slope
  return (x, y) => center + y - .65 * cell - (x - cell / 2) * shift
}

const corrections: Partial<Record<Kind, Row>> = {
  fireball: ring(220, 173, 199, 224, groundOffset),
  healing: ring(228, 153, 185, 218, groundOffset),
  arrowStorm: ring(216, 159, 191, 220, groundOffset),
  protectiveDome: ring(228, 143, 174, 204, groundOffset),
  portal: ring(223, 162, 195, 234, groundOffset),
  resurrection: ring(188, 162, 192, 226, groundOffset),
  timeStop: ring(208, 141, 182, 226, groundOffset),
  presence: ring(230, 89, 135, 182, 0),
  sacredGround: diagonal(-.205, 157),
  pillar: ring(210, 170, 205, 243, groundOffset),
  quake: ring(216, 126, 153, 182, .07),
  fireTrail: diagonal(.271, 172),
  harvest: ring(214, 194, 216, 236, groundOffset),
  phoenix: ring(206, 184, 209, 235, groundOffset),
  soulHarvest: ring(140, 212, 225, 242, .31),
  bloodSacrifice: ring(120, 226, 235, 246, .33),
  lava: ring(206, 120, 150, 195, .10),
  fall: ring(200, 190, 215, 237, groundOffset),
  wideBrush: ring(210, 185, 214, 242, pulse.feet / pulse.size - .5),
}

export function projectMagic(data: Buffer, width: number) {
  const source = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4)
  const target = source.slice()
  magicCells.forEach((kind, i) => {
    const row = corrections[kind]
    if (!row) return
    const origin = i * cell % width + Math.floor(i * cell / width) * cell * width
    for (let y = 0; y < cell; y++) {
      // Continue the projected arrow shafts in a straight line above the back rim.
      const drift = kind === 'arrowStorm' ? Math.round(.38 * Math.max(0, 128 - y)) : 0
      for (let x = 0; x < cell; x++) {
        const v = Math.floor(row(x + .5, y + .5))
        const pixel = v < 0 || v >= cell || x + drift >= cell ? 0 : source[origin + v * width + x + drift]
        if ((x === 0 || x === cell - 1 || y === 0 || y === cell - 1) && pixel >>> 24) {
          throw new RangeError('Clipped projected effect ' + kind)
        }
        target[origin + y * width + x] = pixel
      }
    }
  })
  return Buffer.from(target.buffer)
}
