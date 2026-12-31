import type { Race } from '../src/content/races.ts'
import { ashContactInk, contactInk, contactStrip, supportRows } from '../src/rendering/contact.ts'
import { projection } from '../src/world-core.ts'
import { fallenFrame, lyingFrame, poseHeight, seatedFrame, unitFrame, unitFrames, unitViews, type FieldArt } from '../src/rendering/unit-sheet.ts'
import { wizardFrame } from '../src/rendering/wizard-frame.ts'
import { shadowInk } from '../src/rendering/lighting.ts'
import { pixels } from '../src/rendering/pixels.ts'

// Append one compact strip per pose. Grounded units use this at either resolution
// with the same draw call and depth as the projected airborne silhouette.
export function paintUnitShadows(page: OffscreenCanvas, race: Race, art: FieldArt | 'wizard', scale: number) {
  const contact = { thickness: Math.max(1, Math.round(scale * .75)), ink: race === 'demons' ? ashContactInk : contactInk }
  const tile = art === 'wizard' ? wizardFrame : unitFrame(art, 0, 0)
  const frames = art === 'wizard' ? wizardFrame.rows : unitFrames
  const views = art === 'wizard' ? wizardFrame.columns : unitViews
  const w = tile.width * scale, h = tile.height * scale, feet = tile.feet * scale
  const height = tile.shadowRows * scale, top = feet - tile.shadowOffset * scale
  const size = (art === 'wizard' ? 78 : poseHeight[art]) * scale
  const mask = pixels(w, height)
  const ctx = page.getContext('2d')!
  const source = ctx.getImageData(0, 0, page.width, h * frames)
  for (let frame = 0; frame < frames; frame++) {
    const low = art !== 'wizard' && (frame === fallenFrame || art !== 'civilian' && (frame === seatedFrame || frame === lyingFrame))
    for (let view = 0; view < views; view++) {
      const left = view * w, start = frame * h
      mask.ctx.clearRect(0, 0, w, height)
      const bottoms = supportRows(source, left, start, w, h)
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
        const depth = art === 'wizard' || frame >= 8 ? .19 : .10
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
      const row = h * frames + frame * height
      ctx.drawImage(mask.canvas, left, row)
      ctx.globalAlpha = 1
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, row, w, height)
      ctx.clip()
      // Only the low band of a pose bears weight. Exclude outstretched weapons
      // and the upper portions of a lifted boot, even on a long stride.
      const reach = size * (low ? .17 : art === 'wizard' ? .14 : frame < 4 ? .065 : .105)
      const spread = size * (art === 'fast' || art === 'veteranGuard' ? .61 : .48)
      contactStrip(ctx, bottoms, left, row + top - feet, contact, (x, y) =>
        y >= feet + ground - reach && top + y - feet + contact.thickness <= height &&
        (low || Math.abs(x - w / 2) <= spread))
      ctx.restore()
    }
  }
}
