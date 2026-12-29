import { mix } from '../generation/campaign-base.ts'
import { worldTileApron } from './atlas-tiles.ts'
import { pixels } from './pixels.ts'
import { flake, fracture, leaf, ripple, stone, tuft } from './micro-marks.ts'

export type NativePatch = ReturnType<typeof nativePatch>

const grass = 1, water = 2, rock = 3, earth = 4, fire = 5, canopy = 6

// Shadows change the visible color, but only the solid deck changes the surface.
// Mountains and crowns sit above both passes and own their final pixels.
export function nativePatch(image: ImageData, depth: Float32Array, left: number, top: number, pigment?: Uint8ClampedArray) {
  const { data, width } = image
  const materials = new Uint8Array(depth.length)
  const ground = pigment ?? data
  for (let k = 0; k < depth.length; k++) {
    materials[k] = material(depth[k] === -Infinity ? ground : data, depth[k], k)
  }
  return { data, width, materials, left, top }
}

function material(data: Uint8ClampedArray, depth: number, k: number) {
  const r = data[k * 4], g = data[k * 4 + 1], b = data[k * 4 + 2]
  if (depth !== -Infinity) return g > r && g > b ? canopy : rock
  // The two pale shallows and the shaded waterline fall outside the blue ramp.
  const color = r << 16 | g << 8 | b
  if (color === 0xc3ebc7 || color === 0xe2f3cb || color === 0x806044 ||
    g > r + 18 && b > r + 24 && b > g - 38) return water
  if (g > r && g > b + 8 || r > 110 && Math.abs(r - g) < 10 && b < g * .63) return grass
  if (r > 140 && r > g * 1.8) return fire
  return earth
}

function loose(kind: number) {
  return kind === grass || kind === earth || kind === water
}

function hash(seed: number, x: number, y: number) {
  return mix(seed ^ Math.imul(x, 73856093) ^ Math.imul(y, 19349663))
}

export function microGround(patch: NativePatch, seed: number, left: number, top: number, resolution: number, step: number) {
  const pad = worldTileApron
  const n = resolution + 2 * pad
  const { canvas, ctx } = pixels(n, n)
  const image = ctx.createImageData(n, n)
  const data = image.data
  const surfaces = new Uint8Array(n * n)
  const owners = new Uint16Array(n * n)
  const candidates: number[] = []
  const west = left - pad * step, north = top - pad * step
  const { data: source, materials, width } = patch
  const index = (x: number, y: number) => (Math.floor(y) - patch.top) * width + Math.floor(x) - patch.left

  // Broken bands of color interlock adjacent native pixels without blurring
  // silhouettes. Successively finer facets stay fixed as the camera travels.
  for (let j = 0; j < n; j++) {
    const y = north + j * step
    for (let i = 0; i < n; i++) {
      const x = west + i * step
      const k = j * n + i
      let sample = index(x, y)
      const kind = materials[sample]
      const a = hash(seed, Math.floor(x * 3 + y * 2), Math.floor(y * 6))
      const b = hash(seed, Math.floor(x * 14 - y * 9), Math.floor(y * 28))
      const c = hash(seed, Math.floor(x * 51), Math.floor(y * 97))
      const dx = ((a & 15) - 7) / 39 + ((b & 15) - 7) / 91 + ((c & 7) - 3) / 192
      const dy = ((a >>> 4 & 15) - 7) / 74 + ((b >>> 4 & 15) - 7) / 177
      const near = index(x + dx, y + dy)
      if (kind === materials[near] || loose(kind) && loose(materials[near])) sample = near
      surfaces[k] = materials[sample]
      let light = ((a >>> 29) - 4) + ((b >>> 29) - 3)
      if (step <= 1 / 128) light += (c >>> 30) * 2 - 3
      data[k * 4] = source[sample * 4] + light
      data[k * 4 + 1] = source[sample * 4 + 1] + light
      data[k * 4 + 2] = source[sample * 4 + 2] + light * .65
      data[k * 4 + 3] = 255
    }
  }

  let owner = 0, surface = 0
  let r = 0, g = 0, b = 0
  function span(y: number, start: number, end: number, light: number, warmth: number) {
    const right = Math.min(n, Math.round(end))
    for (let i = Math.max(0, Math.round(start)); i < right; i++) {
      const k = y * n + i
      if (surfaces[k] !== surface) continue
      owners[k] = owner
      data[4 * k] = r + light + warmth
      data[4 * k + 1] = g + light
      data[4 * k + 2] = b + light * .72 - warmth * .62
    }
  }

  function focus(x: number, y: number) {
    if (x >= pad && x < n - pad && y >= pad && y < n - pad) {
      candidates.push(Math.floor(y) * n + Math.floor(x), owner, west + x * step, north + y * step)
    }
  }

  const pen = { span, focus, n }
  // Each cell owns one cluster. Iterate just the cells that can reach the
  // apron and clip every scanline, even when one blade spans several tiles.
  function scatter(pitch: number) {
    const rows = pitch * .6
    const scale = pitch / step
    const salt = seed ^ Math.round(12481 * pitch)
    const lastRow = Math.floor((north + n * step) / rows) + 2
    const lastCol = Math.floor((west + n * step) / pitch) + 1
    for (let row = Math.floor(north / rows) - 2; row <= lastRow; row++) {
      for (let col = Math.floor(west / pitch) - 1; col <= lastCol; col++) {
        const s = hash(salt, col, row)
        const wx = (col + .1 + .8 * (s & 255) / 256) * pitch
        const wy = (row + .1 + .8 * ((s >>> 8) & 255) / 256) * rows
        const x = (wx - west) / step, y = (wy - north) / step
        const size = scale * (.6 + .4 * (s >>> 24) / 256)
        if (x < -size || x > n + size || y < -size || y > n + size) continue
        const k = index(wx, wy)
        surface = materials[k]
        if (pitch > 2 && surface !== rock) continue
        r = source[k * 4]
        g = source[k * 4 + 1]
        b = source[k * 4 + 2]
        owner++
        const variant = mix(s)
        if (surface === grass || surface === canopy) {
          if (surface === grass && (pitch === 2 || pitch === .5 && variant % 7 === 0)) {
            tuft(pen, x, y, size, variant, pitch === 2 ? 1 : .69)
          } else if (variant % 3) leaf(pen, x, y, size, variant)
        } else if (surface === water) {
          if (pitch === 2 || variant % 6 === 0) ripple(pen, x, y, size, variant)
          else if (variant % 3) flake(pen, x, y, size, variant, .09)
        } else if (surface === rock || surface === fire) {
          if (pitch > 2 || pitch === 2 && variant % 3 === 0 || variant % 7 === 0) {
            fracture(pen, x, y, size, variant, surface === fire ? 1 : -1)
          } else flake(pen, x, y, size, variant, .32)
        } else if (pitch === 2 || variant % 5 === 0) {
          stone(pen, x, y, size * (.16 + (variant & 7) * .075), variant)
        } else {
          flake(pen, x, y, size, variant, .45)
        }
      }
    }
  }

  for (const pitch of [1 / 32, 1 / 8, .5, 2, 6]) if (pitch / step >= 16) scatter(pitch)
  const points: number[] = []
  for (let i = 0; i < candidates.length; i += 4) {
    if (owners[candidates[i]] === candidates[i + 1]) points.push(candidates[i + 2], candidates[i + 3])
  }
  ctx.putImageData(image, 0, 0)
  return { canvas, points: new Float64Array(points) }
}
