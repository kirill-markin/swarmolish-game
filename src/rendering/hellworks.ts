import type { MaterialRecipe as Material } from '../content/materials.ts'
// Replace sandstone and timber with basalt. Preserve lamps and the green hospital markings.
export function basalt(ctx: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number, material: Material) {
  const block = ctx.getImageData(x, y, w, h)
  const data = block.data
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const r = data[i], g = data[i + 1], b = data[i + 2]
    if (g > r + 18 && g > b || r > 230 && g > 115 && b < 80) continue
    if (b > r + 26 || r > g * 1.65 && r > 125) {
      data[i] = Math.min(255, Math.max(r, b) * 1.16)
      data[i + 1] = g * .42
      data[i + 2] = 33 + b * .15
    } else {
      const value = (r + 2 * g + b) / 4
      if (material === 'wood') {
        data[i] = value * .64
        data[i + 1] = value * .40
        data[i + 2] = value * .38 + 18
        continue
      }
      if (material === 'brick') {
        data[i] = value * .78
        data[i + 1] = value * .33
        data[i + 2] = value * .40 + 16
        continue
      }
      data[i] = value * .56 + Math.max(0, value - 200) * 1.6
      data[i + 1] = value * .39 + Math.max(0, value - 200) * .75
      data[i + 2] = value * .52 + 13
    }
  }
  ctx.putImageData(block, x, y)
}
