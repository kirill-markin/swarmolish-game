import { projection } from '../src/world-core.ts'
import { fortProfiles, originalFortProfile } from '../src/fort.ts'
import { gateShadows } from '../src/rendering/city-art.ts'
import { slopeShadows } from '../src/rendering/fort-art.ts'
import { castX, castY, shadowInk } from '../src/rendering/lighting.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { sideBase, wallBase, wallSlope } from '../src/rendering/rampart.ts'
import { shade, type Shadow } from '../src/rendering/shadows.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import type { ArchitectureFrame } from './architecture.ts'

type Brush = ReturnType<typeof pixels>

function shadowFrame(shape: Shadow, paint: (brush: Brush) => void): ArchitectureFrame {
  const { u, v, width, height, left, top } = shape
  const brush = pixels(width * scale, height * scale)
  brush.ctx.translate(left * scale, top * scale)
  paint(brush)
  brush.ctx.resetTransform()
  brush.ctx.globalCompositeOperation = 'source-in'
  brush.box(0, 0, brush.canvas.width, brush.canvas.height, shadowInk + '57')
  return { u, v, canvas: brush.canvas, translucent: true }
}

// Project the silhouette onto the ground, sweeping it along the light to give the roof depth.
export function buildingShadow(shape: Shadow, source: OffscreenCanvas, feet: number) {
  return shadowFrame(shape, ({ ctx }) => {
    const depth = Math.round(source.width / 12)
    for (let x = 0; x <= depth; x += 2) {
      ctx.setTransform(.96, -.25, -.4, -.2, shape.left * scale + x, shape.top * scale + x * projection)
      ctx.drawImage(source, -source.width / 2, -feet * scale)
    }
  })
}

export function defenseShadows() {
  const frames: ArchitectureFrame[] = []
  function pillar({ box }: Brush, x: number, y: number, radius: number, height: number) {
    for (let h = 0; h <= height * scale; h += 2) {
      const dx = x * scale + castX(h), dy = y * scale + castY(h)
      for (let j = -radius * scale / 2; j <= radius * scale / 2; j++) {
        const half = radius * scale - 2 * Math.abs(j)
        box(dx - half, dy + j, half * 2 + 1, 1, shadowInk)
      }
    }
  }
  for (const [i, shape] of slopeShadows.entries()) {
    const slope = i ? -wallSlope : wallSlope
    frames.push(shadowFrame(shape, brush => {
      for (let x = -12; x <= 12; x++) pillar(brush, x, x * slope, 6, 18)
      for (const x of [-10, -2, 6]) pillar(brush, x, x * slope, 5, 23)
    }))
    frames.push(shadowFrame(gateShadows[i], brush => {
      for (const x of [-14, 14]) pillar(brush, x, x * slope, 5, 22)
    }))
  }
  const { span } = fortProfiles[originalFortProfile]
  frames.push(shadowFrame(shade.gate, brush => {
    for (const side of [-1, 1]) pillar(brush, side * (span / 2 + 5), 0, 7, 25)
  }))
  for (const shape of [shade.wall, shade.side]) {
    const width = (shape === shade.side ? 14 : span) * scale
    const base = (shape === shade.side ? sideBase : wallBase) * scale
    frames.push(shadowFrame(shape, ({ box }) => {
      for (let h = 0; h <= 23 * scale; h++) {
        const dx = castX(h), dy = castY(h)
        if (h <= 17 * scale) box(dx - width / 2, dy - base, width, 2 * base + scale, shadowInk)
        else if (shape === shade.wall) {
          for (const x of [-17, -5, 7]) box(x * scale + dx, base + dy - scale, 8 * scale, 2 * scale, shadowInk)
        } else {
          for (const y of [-base, 0]) box(5 * scale + dx, y + dy, 2 * scale, 8 * scale, shadowInk)
        }
      }
    }))
  }
  return frames
}
