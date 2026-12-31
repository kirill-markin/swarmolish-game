import type { SiteRecipe } from '../src/content/building-art.ts'
import type { Race } from '../src/content/races.ts'
import type { MaterialRecipe } from '../src/content/materials.ts'
import { projection } from '../src/world-core.ts'

// Uninterrupted edges in the 4× source, excluding chimneys, flags and steps.
// A fixed column keeps a chimney or the front corner on its original anchor.
type Edge = [left: number, right: number, anchor?: number]
type Guides = { ridge?: Edge, base?: Edge, leftBase?: Edge, stoneBase?: Edge }
const guides: Record<Race, Partial<Record<SiteRecipe, Guides>>> = {
  humans: {
    house: { ridge: [220, 305, 305], leftBase: [212, 267, 267], base: [286, 404, 286] },
    barracks: { ridge: [169, 299], base: [260, 340, 260] },
    stables: { ridge: [225, 310] },
    workshop: { ridge: [182, 276] },
    abbey: { ridge: [226, 308] },
    bakery: { ridge: [81, 163], base: [173, 246, 173] },
  },
  demons: {
    house: { ridge: [246, 312, 312] },
    manor: { base: [325, 402, 325], stoneBase: [300, 375, 300] },
    lodge: { ridge: [112, 145] },
  },
}

// Fit the slope over the whole run so a single pixel step cannot steer the result.
function slope(image: ImageData, [left, right]: Edge, bottom: boolean) {
  const { width, height, data } = image
  const center = (left + right) / 2
  let xy = 0, xx = 0
  for (let x = left; x <= right; x++) {
    let y = bottom ? height - 1 : 0
    while (y >= 0 && y < height && data[(y * width + x) * 4 + 3] < 128) y += bottom ? -1 : 1
    if (y < 0 || y >= height) throw new RangeError('Missing architectural edge at column ' + x)
    xy += (x - center) * y
    xx += (x - center) ** 2
  }
  return xy / xx
}

function offset(image: ImageData, edge: Edge | undefined, bottom: boolean) {
  if (!edge) return () => 0
  const [left, right, anchor = (left + right) / 2] = edge
  const rise = slope(image, edge, bottom)
  const correction = Math.sign(rise) * projection - rise
  if (Math.abs(correction) > .22 || !rise) throw new RangeError('Check architectural guide ' + edge)
  return (x: number) => (Math.max(left, Math.min(right, x)) - anchor) * correction
}

export function registerSite(canvas: OffscreenCanvas, race: Race, kind: SiteRecipe, material?: MaterialRecipe) {
  const guide = guides[race][kind]
  if (!guide) return
  const base = material === 'stone' && guide.stoneBase ? guide.stoneBase : guide.base
  register(canvas, { ...guide, base })
}

// Use the plain span as a ruler even where a guard post hides the footing.
export function registerSpan(canvas: OffscreenCanvas, plain: OffscreenCanvas) {
  register(canvas, { base: [76, 180] }, plain)
}

// Register the two edges independently before baking damage, shadows and both zoom levels.
// Blend through the facade with integer samples so verticals stay vertical.
function register(canvas: OffscreenCanvas, { ridge, base, leftBase }: Guides, span?: OffscreenCanvas) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')!
  const source = ctx.getImageData(0, 0, width, height)
  const target = ctx.createImageData(width, height)
  const from = new Uint32Array(source.data.buffer)
  const to = new Uint32Array(target.data.buffer)
  const reference = span && span !== canvas ? span.getContext('2d')!.getImageData(0, 0, width, height) : source
  const roof = offset(source, ridge, false), foot = offset(reference, base, true)
  const left = offset(source, leftBase, true)
  for (let x = 0; x < width; x++) {
    const top = roof(x), bottom = left(x) + foot(x)
    for (let y = 0; y < height; y++) {
      const t = span ? 1 : Math.max(0, Math.min(1, (y / height - .55) / .2))
      const row = y - Math.round(top + (bottom - top) * t)
      if (row >= 0 && row < height) to[y * width + x] = from[row * width + x]
    }
  }
  for (const [edge, bottom] of [[ridge, false], [reference === source && base, true], [leftBase, true]] as const) {
    if (edge && Math.abs(Math.abs(slope(target, edge, bottom)) - projection) > .025) {
      throw new RangeError('Check projected edge at columns ' + edge)
    }
  }
  ctx.putImageData(target, 0, 0)
}
