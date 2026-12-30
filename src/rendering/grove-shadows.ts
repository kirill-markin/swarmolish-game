import { projection } from '../world-core.ts'
import type { Ridge } from '../generation/world-scenery.ts'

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
  const right = Math.ceil(w * .42 + h * .38) + inset
  const first = Math.min(floor - anchor, -Math.ceil(w * .09) - inset)
  for (let y = first; y < Math.ceil(h * .31) - inset; y++) {
    let start = 0, last = 0
    for (let x = -w / 2; x <= right; x++) {
      const i = Math.floor(.96 * (x - inset) - 1.52 * (y + inset) + w / 2)
      const j = Math.floor(-.56 * (x - inset) - 3.28 * (y + inset) + anchor)
      const solid = x < right && i >= 0 && i < w && j >= 0 && j < h && data[(origin + j * width + i) * 4 + 3] >= 128
      const gap = x < w / 2 ? y + anchor - feet[x + w / 2] : -1
      const shade = gap >= 0 && gap < scale ? 2 : solid ? 1 : 0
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
  function projectRidge(ridge: Ridge, left: number, top: number, scale: number) {
    const cx = (ridge.x - left) * scale, cy = (ridge.y * projection - top) * scale
    const radius = ridge.radius * scale
    // Round the ray and its tip before translating to the tile's pixel grid.
    const origin = Math.floor(top * scale)
    const base = (cy + origin) * 2
    // x - 2y is constant along each light ray. Clip the source columns
    // against the bottom left corner, including peaks outside the tile.
    const pitch = 1 - ridge.lean / ridge.radius
    const west = cx + (2 * (cy - height) - cx) / pitch
    const margin = Math.min(Math.ceil(shadowReach(ridge) * scale), Math.max(0, -Math.floor(west)))
    const first = Math.max(Math.ceil(cx - radius), -margin)
    const last = Math.min(width, Math.ceil(cx + radius))
    function axis(x: number) {
      return base + (x - cx) * ridge.lean / ridge.radius
    }
    function cast(x: number, rise: number) {
      const mid = axis(x)
      const tip = Math.ceil((mid + rise * castLength) * projection) - origin
      if (mid >= (height + origin) * 2 || tip <= 0) return
      // Start the inner third near the foot of the ridge. Use the unclipped ray
      // so adjacent tiles keep the same transition even with an offscreen peak.
      const root = mid * projection - origin
      const foot = root + Math.min((tip - root) / 2, ridge.depth * scale * .25)
      const inner = Math.round(foot + (tip - foot) / 3)
      const next = x + 1 - Math.round(axis(x + 1)) + origin * 2
      for (let ray = x - Math.round(mid) + origin * 2; ray < next; ray++) {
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
