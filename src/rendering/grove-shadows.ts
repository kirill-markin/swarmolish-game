import { projection } from '../world-core.ts'
import type { Ridge } from '../generation/world-scenery.ts'
import { contactBands, contactRuns, stampContact } from './contact.ts'

// Project each canopy once, keeping holes between branches. Each run is a
// root-relative row, left edge, exclusive right edge and darkness.
export function groveShadow(sheet: ImageData, origin: number, w: number, h: number, anchor: number,
  scale: number, base: 'rock' | 'trunk') {
  const { data, width } = sheet
  // Only the roots reach the anchor on trees. The sides of a rock bed rise above it.
  const floor = base === 'rock' ? anchor - Math.ceil(w / 4) : anchor
  const feet = new Int32Array(w)
  let span = 0
  for (let i = 0; i < w; i++) {
    for (let j = h - 1; j >= floor; j--) {
      if (data[(origin + j * width + i) * 4 + 3] < 128) continue
      feet[i] = j + 1
      span++
      break
    }
  }
  // Start the cast inside the rock bed, behind the near rim and toward the shaded side.
  const inset = base === 'rock' ? Math.round(span * projection / 4) : 0
  const runs: number[] = []
  const pad = 2 * scale - 1
  const right = Math.max(w / 2 + pad, Math.ceil(w * .42 + h * .38) + inset)
  const first = Math.min(floor - anchor - scale, -Math.ceil(w * .09) - inset)
  for (let y = first; y < Math.ceil(h * .31) - inset; y++) {
    let start: number | undefined
    for (let x = -w / 2 - pad; x <= right; x++) {
      const i = Math.floor(.96 * (x - inset) - 1.52 * (y + inset) + w / 2)
      const j = Math.floor(-.56 * (x - inset) - 3.28 * (y + inset) + anchor)
      const solid = x < right && i >= 0 && i < w && j >= 0 && j < h && data[(origin + j * width + i) * 4 + 3] >= 128
      if (solid) start ??= x
      else if (start !== undefined) {
        runs.push(y, start, x, 1)
        start = undefined
      }
    }
  }
  for (const [x, y, length, strength] of contactRuns(feet, scale, () => true)) {
    runs.push(y - anchor, x - w / 2, x - w / 2 + length, strength)
  }
  return { runs, feet }
}

const castLength = .8
const lightByStrength = [1, .75, .64, .54]

// Allow for crags above the nominal summit and the visible front slope.
export function shadowReach(ridge: Ridge) {
  return castLength * (ridge.rise * 1.25 + ridge.depth * 1.05 * projection) + 2
}

export type TerrainShadows = ReturnType<typeof terrainShadows>

export function terrainShadows(image: ImageData) {
  const { width, height, data } = image
  const depth = new Float32Array(width * height).fill(-Infinity)
  let mask: Uint8Array | undefined
  function projectRidge(ridge: Ridge, left: number, top: number, scale: number, maxLift: number) {
    const cx = (ridge.x - left) * scale, cy = (ridge.y * projection - top) * scale
    const radius = ridge.radius * scale
    // Round the ray and its tip before translating to the tile's pixel grid.
    const origin = Math.floor(top * scale)
    const base = (cy + origin) * 2
    // Clip against the bottom left corner, allowing for raised rims and the preceding column.
    const pitch = 1 - ridge.lean / ridge.radius
    const west = cx + (2 * (cy - maxLift - height) - cx) / pitch
    const margin = Math.min(Math.ceil(shadowReach(ridge) * scale), Math.max(0, -Math.floor(west))) + 1
    const bands = scale >= .5 ? contactBands(scale) : undefined
    const pad = bands?.outer[0] ?? 0
    const first = Math.max(Math.ceil(cx - radius), -Math.max(margin, pad))
    const last = Math.min(width + pad, Math.ceil(cx + radius))
    let previousX = -Infinity, previousRay = 0
    function cast(x: number, rise: number, rim: number, bottom: number) {
      if (bands && x >= -pad && bottom + bands.outer.length > 0 && bottom - bands.outer.length < height) {
        mask ??= new Uint8Array(width * height)
        stampContact(mask, width, x, bottom, bands)
      }
      if (x >= width) return
      // Keep the projection inside the rock where a ledge ends above the ridge axis.
      const axis = base + (x - cx) * ridge.lean / ridge.radius
      const mid = Math.min(axis, (rim + origin) * 2)
      const tip = Math.ceil((mid + rise * castLength) * projection) - origin
      // x - 2y is constant along the light. A step up the rim exposes more
      // than one ray. Join adjacent columns before clipping to the tile.
      const current = x - Math.round(mid) + origin * 2
      const from = previousX === x - 1 ? Math.min(current, previousRay + 1) : current
      previousX = x
      previousRay = current
      if (mid >= (height + origin) * 2 || tip <= 0) return
      const root = mid * projection - origin
      const foot = Math.min(rim, (root + tip) / 2, root + ridge.depth * scale * .25)
      const inner = Math.round(foot + (tip - foot) / 3)
      for (let ray = from; ray <= current; ray++) {
        const start = Math.max(0, Math.ceil((Math.max(0, x) - ray) / 2))
        const end = Math.min(height, Math.ceil((width - ray) / 2), tip)
        if (start >= end) continue
        mask ??= new Uint8Array(width * height)
        for (let k = start * (width + 2) + ray, j = start; j < end; j++, k += width + 2)
          mask[k] = Math.max(mask[k], j < inner ? 2 : 1)
      }
    }
    return { first, last, cast }
  }
  function contact(k: number) {
    mask ??= new Uint8Array(width * height)
    mask[k] = Math.max(mask[k], 2)
  }
  function stamp(x: number, y: number, runs: number[], scale: number) {
    mask ??= new Uint8Array(width * height)
    for (let p = 0; p < runs.length; p += 4) {
      const row = y + Math.round(runs[p] * scale)
      const bottom = Math.min(height, scale === 1 ? row + 1 : y + Math.round((runs[p] + 1) * scale))
      if (row >= bottom || bottom <= 0) continue
      const end = Math.min(width, x + Math.round(runs[p + 2] * scale))
      const strength = runs[p + 3] === 2 ? 3 : 1
      const start = Math.max(0, x + Math.round(runs[p + 1] * scale))
      for (let j = Math.max(0, row); j < bottom; j++) {
        for (let i = start; i < end; i++) {
          const k = j * width + i
          mask[k] = Math.max(mask[k], strength)
        }
      }
    }
  }
  function darken(k: number, strength: number) {
    const light = lightByStrength[strength]
    data[k * 4] *= light
    data[k * 4 + 1] *= light
    data[k * 4 + 2] *= light + .12
  }
  function apply() {
    if (!mask) return
    for (let k = 0; k < mask.length; k++) {
      if (!mask[k] || depth[k] !== -Infinity) continue
      darken(k, mask[k])
    }
  }
  return { depth, stamp, projectRidge, contact, darken, apply }
}
