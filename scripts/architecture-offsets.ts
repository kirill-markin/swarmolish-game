import type { MaterialRecipe } from '../src/content/materials.ts'
import type { SiteRecipe } from '../src/content/building-art.ts'
import type { Race } from '../src/content/races.ts'

// Fixed artwork offsets for the current 4× drawings. Each run shifts rows
// relative to an anchor column, keeping chimneys and doorsteps in place.
type Run = [left: number, right: number, shiftPerColumn: number, anchor?: number]
type Offsets = { roof?: Run, base?: Run }
const stoneSites: Record<Race, Partial<Record<SiteRecipe, Offsets>>> = {
  humans: {
    barracks: { roof: [169, 299, -.16483], base: [260, 340, .05949, 260] },
    stables: { roof: [225, 310, .0773] },
    workshop: { roof: [182, 276, -.1107] },
    abbey: { roof: [226, 308, -.13003] },
  },
  demons: {
    manor: { base: [300, 375, -.204648, 300] },
  },
}

// Front and rear spans in both directions. Guard posts use the same offsets.
const spans = {
  humans: { wood: [], stone: [.032, -.027, .028, -.0247] },
  demons: { wood: [.0675, -.0657, .027, -.026], stone: [.0999, -.091, .04, -.036] },
}

function offset(x: number, run?: Run) {
  if (!run) return 0
  const [left, right, shift, anchor = (left + right) / 2] = run
  return (Math.max(left, Math.min(right, x)) - anchor) * shift
}

export function registerStoneSite(canvas: OffscreenCanvas, race: Race, kind: SiteRecipe) {
  const offsets = stoneSites[race][kind]
  if (offsets) register(canvas, offsets)
}

export function registerSpan(canvas: OffscreenCanvas, race: Race, material: MaterialRecipe, face: number) {
  const shift = spans[race][material][face]
  if (!shift) return
  const run: Run = [76, 180, shift]
  register(canvas, { roof: run, base: run })
}

// Blend through the facade with integer samples before baking shadows and damage.
function register(canvas: OffscreenCanvas, { roof, base }: Offsets) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')!
  const source = ctx.getImageData(0, 0, width, height)
  const target = ctx.createImageData(width, height)
  const from = new Uint32Array(source.data.buffer)
  const to = new Uint32Array(target.data.buffer)
  for (let x = 0; x < width; x++) {
    const top = offset(x, roof), bottom = offset(x, base)
    for (let y = 0; y < height; y++) {
      const t = Math.max(0, Math.min(1, (y / height - .55) / .2))
      const row = y - Math.round(top + (bottom - top) * t)
      if (row >= 0 && row < height) to[y * width + x] = from[row * width + x]
    }
  }
  ctx.putImageData(target, 0, 0)
}
