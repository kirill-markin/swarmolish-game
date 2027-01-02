import { materialRecipes, type MaterialRecipe } from '../src/content/materials.ts'
import { debris } from '../src/rendering/damage.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { damageY, debrisY, smoke } from '../src/rendering/sheet.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import type { ArchitectureFrame } from './architecture.ts'

function cloud(ctx: OffscreenCanvasRenderingContext2D, art: CanvasImageSource, row: number,
  phase: number, x: number, y: number, width: number, height: number) {
  const column = Math.min(2, Math.floor(phase))
  const blend = phase - column
  ctx.save()
  const opacity = ctx.globalAlpha
  for (const [index, alpha] of [[column, 1 - blend], [(column + 1) % 3, blend]]) {
    if (!alpha) continue
    ctx.globalAlpha = opacity * alpha
    ctx.drawImage(art, index * 384, row * 288, 384, 288, Math.round(x - width / 2), Math.round(y - height), width, height)
  }
  ctx.restore()
}

export function dust(ctx: OffscreenCanvasRenderingContext2D, art: CanvasImageSource, material: MaterialRecipe, row: 0 | 1,
  phase: number, x: number, y: number, width: number, height: number) {
  cloud(ctx, art, material === 'wood' ? row + 3 : row, phase, x, y, width, height)
}

export function damageEffects(art: CanvasImageSource) {
  const frames: ArchitectureFrame[] = []
  for (const material of materialRecipes) for (let frame = 0; frame < debris.frames; frame++) {
    const size = debris.size * scale
    const { ctx, canvas } = pixels(size, size)
    const t = frame / debris.frames
    ctx.globalAlpha = Math.min(1, (1 - t) * 2)
    dust(ctx, art, material, 1, t * 2.4, size / 2, (36 + 3 * t) * scale, (36 + 62 * t) * scale, (32 + 12 * t) * scale)
    frames.push({ u: debris.u + frame * debris.size, v: debrisY(material), canvas, translucent: true })
  }
  for (let frame = 0; frame < smoke.frames; frame++) {
    const { ctx, canvas } = pixels(smoke.size * scale, smoke.height * scale)
    ctx.globalAlpha = .64
    cloud(ctx, art, 2, frame * 3 / smoke.frames, 14 * scale, 36 * scale, 35 * scale, 33 * scale)
    frames.push({ u: smoke.u + frame * smoke.size, v: damageY, canvas, translucent: true })
  }
  return frames
}
