import { projection } from '../world-core.ts'
import type { Ridge } from '../generation/world-scenery.ts'
import { contactFringe, contactRadii } from './contact.ts'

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
  const radii = contactRadii(scale)
  const pad = radii[0]
  const stride = w + pad * 2
  const edge = new Uint8Array(stride * (h - floor + scale * 2))
  for (let i = 0; i < w; i++) {
    if (feet[i]) contactFringe(edge, stride, i + pad, feet[i] - floor + scale, radii, 1)
  }
  const runs: number[] = []
  const right = Math.max(w / 2 + pad, Math.ceil(w * .42 + h * .38) + inset)
  const first = Math.min(floor - anchor - scale, -Math.ceil(w * .09) - inset)
  for (let y = first; y < Math.ceil(h * .31) - inset; y++) {
    let start = 0, last = 0
    for (let x = -w / 2 - pad; x <= right; x++) {
      const i = Math.floor(.96 * (x - inset) - 1.52 * (y + inset) + w / 2)
      const j = Math.floor(-.56 * (x - inset) - 3.28 * (y + inset) + anchor)
      const solid = x < right && i >= 0 && i < w && j >= 0 && j < h && data[(origin + j * width + i) * 4 + 3] >= 128
      const foot = x >= -w / 2 && x < w / 2 ? feet[x + w / 2] : 0
      const gap = y + anchor - foot
      const side = gap >= 0 && x < w / 2 + pad && edge[(y + anchor - floor + scale) * stride + x + w / 2 + pad]
      const shade = gap >= 0 && gap < scale ? 2 : solid || side ? 1 : 0
      if (shade === last) continue
      if (last) runs.push(y, start, x, last)
      start = x
      last = shade
    }
  }
  return runs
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
    const radii = scale >= .5 ? contactRadii(Math.ceil(scale)) : []
    const pad = radii[0] ?? 0
    const first = Math.max(Math.ceil(cx - radius), -Math.max(margin, pad))
    const last = Math.min(width + pad, Math.ceil(cx + radius))
    let previousX = -Infinity, previousRay = 0
    function cast(x: number, rise: number, rim: number, bottom: number) {
      if (pad && x >= -pad && bottom + radii.length > 0 && bottom - radii.length < height) {
        mask ??= new Uint8Array(width * height)
        contactFringe(mask, width, x, bottom, radii, 1)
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
      if (row < 0 || row >= height || scale < 1 && row === y + Math.round((runs[p] + 1) * scale)) continue
      const end = Math.min(width, x + Math.round(runs[p + 2] * scale))
      const strength = runs[p + 3] === 2 ? 3 : 1
      for (let i = Math.max(0, x + Math.round(runs[p + 1] * scale)); i < end; i++) {
        const k = row * width + i
        mask[k] = Math.max(mask[k], strength)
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
