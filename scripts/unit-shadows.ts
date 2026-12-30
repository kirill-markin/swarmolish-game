import { projection } from '../src/world-core.ts'
import { fallenFrame, lyingFrame, poseHeight, seatedFrame, shadowHeight, shadowTop, unitFrame, unitFrames, unitViews, type FieldArt } from '../src/rendering/unit-sheet.ts'
import { shadowInk } from '../src/rendering/lighting.ts'
import { pixels } from '../src/rendering/pixels.ts'

// Append one compact strip per pose. Grounded units use this at either resolution
// with the same draw call and depth as the projected airborne silhouette.
export function paintUnitShadows(page: OffscreenCanvas, art: FieldArt, scale: number) {
  const tile = unitFrame(art, 0, 0)
  const w = tile.width * scale, h = tile.height * scale, feet = tile.feet * scale
  const height = shadowHeight(art) * scale, top = shadowTop(art) * scale
  const size = poseHeight[art] * scale
  const mask = pixels(w, height)
  const ctx = page.getContext('2d')!
  const source = ctx.getImageData(0, 0, page.width, h * unitFrames).data
  for (let frame = 0; frame < unitFrames; frame++) {
    const low = frame === seatedFrame || frame === lyingFrame || frame === fallenFrame
    for (let view = 0; view < unitViews; view++) {
      const left = view * w, start = frame * h
      mask.ctx.clearRect(0, 0, w, height)
      const bottoms = new Int32Array(w)
      for (let x = 0; x < w; x++) {
        for (let y = h - 1; y >= 0; y--) {
          if (source[((start + y) * page.width + left + x) * 4 + 3] < 128) continue
          bottoms[x] = y + 1
          break
        }
      }
      const ground = Math.min(0, Math.max(...bottoms) - feet)
      const floor = top + ground
      if (low) {
        // Follow the underside of the reclining body, including equipment on the ground.
        const reach = Math.ceil(size * .05)
        for (let i = 0; i <= reach; i++) {
          mask.ctx.drawImage(page, left, start, w, h, i, top - feet + Math.round(i * projection), w, h)
        }
      } else {
        mask.ctx.save()
        mask.ctx.translate(w / 2, floor)
        mask.ctx.transform(.9, 0, -.27, -.27 * projection, 0, 0)
        mask.ctx.drawImage(page, left, start, w, h, -w / 2, -feet - ground, w, h)
        mask.ctx.restore()
        // Keep a stepped core between the feet. Join each supporting edge to it
        // independently so the far boot can sit higher than the near one.
        const span = art === 'fast' || art === 'veteranGuard' ? .29 : .22
        for (let j = -Math.ceil(.12 * size); j <= .07 * size; j++) {
          const radius = Math.round(size * span - Math.max(0, Math.abs(j) - size * .05) * 1.5)
          mask.box(w / 2 + j * .45 - radius, floor + j, 2 * radius, 1, shadowInk)
        }
        const depth = frame >= 8 ? .19 : .10
        for (let x = 0; x < w; x++) {
          const y = bottoms[x] - feet
          if (!bottoms[x] || y < ground - size * depth) continue
          for (let j = -1; j <= Math.ceil(size * .055); j++) {
            mask.box(x + Math.max(j, 0) - 1, top + y + j, 3, 1, shadowInk)
          }
        }
      }
      mask.ctx.globalCompositeOperation = 'source-in'
      mask.ctx.fillStyle = shadowInk
      mask.ctx.fillRect(0, 0, w, height)
      mask.ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = .32
      ctx.drawImage(mask.canvas, left, h * unitFrames + frame * height)
      ctx.globalAlpha = 1
    }
  }
}
