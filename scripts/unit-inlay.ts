import type { Race } from '../src/content/races.ts'
import type { UnitArt } from '../src/content/units.ts'

// Local pixel motifs. Rows of a gambeson, staggered scales, fur locks, beaten metal,
// straw plaits, the edge of a claw. Leave the contour and small highlights alone.
function accent(r: number, g: number, b: number, demon: boolean, art: UnitArt, x: number, y: number) {
  if (r + g + b < 195) return 0
  if (demon && r > g * 1.65 && r > b * 1.45) {
    const v = y % 13, u = Math.abs((x + 9 * Math.floor(y / 13)) % 18 - 9)
    const edge = v + Math.floor(u * .57)
    if (edge === 11 && u <= 6) return -23
    if (edge === 10 && u <= 4) return 13
    if (v === 4 && u < 3) return 24
    return 0
  }
  if (demon && r > 165 && g > b * 1.23 && b > 85) {
    const v = (y + Math.floor(x / 4)) % 15
    const u = x % 19
    return v === 4 && u < 10 ? -27 : v === 5 && u < 7 ? 19 : u === 4 && v < 3 ? 17 : 0
  }
  if (!demon && art === 'worker' && r > 175 && g > b * 1.75) {
    const v = y % 7, u = (x + (Math.floor(y / 7) % 2 ? v : 7 - v)) % 11
    return v === 6 ? -15 : u === 0 ? -32 : u === 2 ? 23 : 0
  }
  if (!demon && r > 165 && r > g * 1.16 && b < g * .8 && g > 105) {
    const u = x % 24, v = y % 19
    return u === 4 && v === 8 || u === 7 && v === 10 || u === 8 && v === 6 ? -26 : 0
  }
  if (r > 200 && g > 110 && b < 70 || Math.max(r,g,b) - Math.min(r,g,b) < 52) {
    const d = (x + Math.floor(y * .61)) % 42
    if (d === 7 || d === 9) return 23
    if (d === 12) return -17
    if (d < 7) return 9
    return 0
  }
  if (demon && b > g * 1.3 && r > g * 1.42) {
    const u = x % 22, v = (y + Math.floor(u * .6)) % 24
    return u < 12 && v === 5 ? -17 : u < 9 && v === 6 ? 15 : u > 11 && v === 14 ? 12 : 0
  }
  if (r > b * 1.45 && g < 123) {
    const u = (x + Math.floor(y / 4)) % 20, v = y % 8
    return v === 1 && u < 13 ? -17 : v === 2 && u < 10 ? 13 : 0
  }
  const u = (x + Math.floor(y / 8) * 4) % 8, v = y % 8
  if (u + v === 6 && v > 1 && v < 6) return 14
  if (u + v === 7 && v > 1 && v < 6) return -17
  return 0
}

export function inlay(race: Race, art: UnitArt, source: Uint32Array, stride: number, side: number, scale: number) {
  const size = side * scale
  const pixels = new Uint32Array(size * size)
  const demon = race === 'demons'
  let left = side, top = side, right = 0, bottom = 0
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const index = j * stride + i
    const center = source[index]
    if (!(center >>> 24)) continue
    left = Math.min(left, i)
    right = Math.max(right, i + 1)
    top = Math.min(top, j)
    bottom = Math.max(bottom, j + 1)
    const l = source[index-1], r = source[index+1], t = source[index-stride], b = source[index+stride]
    for (let v = 0; v < scale; v++) for (let u = 0; u < scale; u++) {
      const x = i * scale + u, y = j * scale + v
      const horizontal = u < scale / 2 ? l : r, vertical = v < scale / 2 ? t : b
      const corner = (v === 0 || v === scale - 1) && (u === 0 || u === scale - 1)
      const pixel = corner && horizontal === vertical && horizontal >>> 24 && l !== r && t !== b ? horizontal : center
      const red = pixel & 255, green = pixel >>> 8 & 255, blue = pixel >>> 16 & 255
      const d = accent(red, green, blue, demon, art, x, y)
      // A broken bevel at the top and left of lit planes, ink under overhangs.
      const light = red + green + blue
      const edge = u === 0 && l !== center ? l : v === 0 && t !== center ? t : 0
      const delta = light - ((edge & 255) + (edge >>> 8 & 255) + (edge >>> 16 & 255))
      const shade = edge && delta > 90 && light > 305 ? 22 : edge && delta < -110 && light > 190 ? -16 : d
      pixels[y * size + x] = shade === 0 ? pixel :
        0xff000000 | Math.max(0, Math.min(255, red + shade)) |
        Math.max(0, Math.min(255, green + shade)) << 8 | Math.max(0, Math.min(255, blue + shade)) << 16
    }
  }
  if (left >= right || top >= bottom) throw new RangeError(`Empty ${race} ${art} study`)
  return { pixels, left: left * scale, top: top * scale, width: (right-left) * scale, height: (bottom-top) * scale }
}
