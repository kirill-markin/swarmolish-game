import { projection } from '../src/world-core.ts'
import { fortProfiles, originalFortProfile } from '../src/fort.ts'
import type { Race } from '../src/content/races.ts'
import type { SiteRecipe } from '../src/content/building-art.ts'
import type { MaterialRecipe } from '../src/content/materials.ts'
import { ashContactInk, bottomRows, contactInk, contactStrip, type Contact } from '../src/rendering/contact.ts'
import { castX, castY, shadowInk } from '../src/rendering/lighting.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { sideBase, wallSlope } from '../src/rendering/rampart.ts'
import { siteShadow, type Shadow } from '../src/rendering/shadows.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import type { ArchitectureFrame } from './architecture.ts'

type Brush = ReturnType<typeof pixels>

function shadowFrame(shape: Shadow, source: OffscreenCanvas, feet: number, contact: Contact, floor: (x: number) => number,
  paint: (brush: Brush, rows: Int32Array) => void): ArchitectureFrame {
  const { u, v, width, height, left, top } = shape
  const brush = pixels(width * scale, height * scale)
  brush.ctx.translate(left * scale, top * scale)
  const rows = bottomRows(source)
  paint(brush, rows)
  brush.ctx.resetTransform()
  brush.ctx.globalCompositeOperation = 'source-in'
  brush.box(0, 0, brush.canvas.width, brush.canvas.height, shadowInk + '57')
  brush.ctx.globalCompositeOperation = 'source-over'
  contactStrip(brush.ctx, rows, left * scale - source.width / 2, (top - feet) * scale, contact,
    (x, y) => y >= (feet + floor((x - source.width / 2) / scale)) * scale)
  return { u, v, canvas: brush.canvas, translucent: true }
}

// Project the silhouette onto the ground, sweeping it along the light to give the roof depth.
export function buildingShadow(race: Race, kind: SiteRecipe | 'keep', material: MaterialRecipe, source: OffscreenCanvas, feet: number) {
  const shape = siteShadow(kind, material)
  const contact = {
    thickness: (kind === 'keep' ? 2 : 1.5) * scale,
    ink: kind === 'keep' && race === 'demons' ? ashContactInk : contactInk,
  }
  return shadowFrame(shape, source, feet, contact, () => -3, ({ ctx }) => {
    const depth = Math.round(source.width / 12)
    for (let x = 0; x <= depth; x += 2) {
      ctx.setTransform(.96, -.25, -.4, -.2, shape.left * scale + x, shape.top * scale + x * projection)
      ctx.drawImage(source, -source.width / 2, -feet * scale)
    }
  })
}

type Support = 'span' | 'posts' | 'corner' | 'wall' | 'side' | 'gate' | 'closed'

export function defenseShadow(shape: Shadow, source: OffscreenCanvas, support: Support, slope: number) {
  const diagonal = support === 'span' || support === 'posts' || support === 'corner'
  const { span } = fortProfiles[originalFortProfile]
  function floor(x: number) {
    if (support === 'gate' && Math.abs(x) < span / 2) return Infinity
    if (diagonal) return x * slope * wallSlope - 3
    return support === 'side' ? -sideBase : -2
  }
  const contact = { thickness: 2 * scale, ink: contactInk }
  const feet = diagonal ? 48 : 40
  const depth = support === 'corner' ? 11 : 7
  return shadowFrame(shape, source, feet, contact, floor, ({ ctx }, rows) => {
    const { width, height } = source
    const { data } = source.getContext('2d')!.getImageData(0, 0, width, height)
    ctx.fillStyle = shadowInk
    // Project each solid run from its own footing so parapets, flags and gaps survive.
    for (let i = 0; i < width; i++) {
      if (!rows[i]) continue
      const x = i - width / 2
      const base = floor(x / scale)
      if (!Number.isFinite(base)) continue
      const axis = support === 'posts' ? Math.sign(x) * 14 * slope * wallSlope : base + 3
      const front = Math.max(rows[i] - feet * scale, Math.round(axis * scale))
      const back = support === 'side' ? -sideBase * scale : front - depth * scale
      const center = Math.round((back + front) / 2)
      let last = -1
      for (let y = rows[i] - 1; y >= 0; y--) {
        if (data[(y * width + i) * 4 + 3] < 128) continue
        const rise = Math.max(0, center + feet * scale - y)
        const dx = castX(rise)
        if (dx === last) continue
        last = dx
        // The narrow tops of the poles carry flags above the masonry.
        const half = Math.min(center - back, Math.max(scale, 31 * scale - rise))
        ctx.fillRect(x + dx, center + castY(rise) - half, 1, half * 2 + 1)
      }
    }
  })
}
