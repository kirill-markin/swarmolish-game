import { contactProfile } from './contact-profile.ts'
import { contactOffset } from '../src/rendering/contact-profile.ts'
import { fortProfiles, originalFortProfile } from '../src/fort.ts'
import type { Race } from '../src/content/races.ts'
import type { SiteRecipe } from '../src/content/building-art.ts'
import type { MaterialRecipe } from '../src/content/materials.ts'
import { ashContactInk, contactInk, contactStrip, supportRows, type Contact } from '../src/rendering/contact.ts'
import { castX, castY, shadowInk } from '../src/rendering/lighting.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { sideBase, wallSlope } from '../src/rendering/rampart.ts'
import { siteShadow, type Shadow } from '../src/rendering/shadows.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import type { ArchitectureFrame } from './architecture.ts'

type Brush = ReturnType<typeof pixels>

function shadowFrame(shape: Shadow, rows: Int32Array, feet: number, contact: Contact,
  supports: (x: number, y: number) => boolean, paint: (brush: Brush) => void): ArchitectureFrame {
  const { u, v, width, height, left, top } = shape
  const brush = pixels(width * scale, height * scale)
  brush.ctx.translate(left * scale, top * scale)
  paint(brush)
  brush.ctx.resetTransform()
  brush.ctx.globalCompositeOperation = 'source-in'
  brush.box(0, 0, brush.canvas.width, brush.canvas.height, shadowInk + '57')
  brush.ctx.globalCompositeOperation = 'source-over'
  contactStrip(brush.ctx, rows, left * scale - rows.length / 2, (top - feet) * scale, contact, supports)
  return { u, v, canvas: brush.canvas, translucent: true }
}

// One column inside each low hanging sign or crossbeam, in projected world pixels.
const raisedDetailX: Record<Race, Partial<Record<SiteRecipe | 'keep', number>>> = {
  humans: { inn: 58 },
  demons: { inn: 61, mill: 36 },
}

// A sloping foundation can rise above the ground band. Follow each continuous
// edge that reaches it, stopping at gaps and vertical jumps to raised details.
function foundation(rows: Int32Array, feet: number, raisedX: number | undefined) {
  const ground = (feet - 3) * scale
  const maxStep = 2 * scale
  const mask = new Uint8Array(rows.length)
  for (let x = 0; x < rows.length;) {
    const start = x
    let bottom = rows[x++]
    if (!bottom) continue
    while (x < rows.length && rows[x] && Math.abs(rows[x] - rows[x - 1]) <= maxStep) {
      bottom = Math.max(bottom, rows[x++])
    }
    if (raisedX !== undefined && start <= raisedX * scale && raisedX * scale < x) continue
    if (bottom >= ground) mask.fill(1, start, x)
  }
  return mask
}

// Project each solid run from its own footing so parapets, flags and gaps survive.
function castColumns(ctx: OffscreenCanvasRenderingContext2D, image: ImageData, rows: Int32Array, feet: number,
  span: (i: number) => [number, number] | undefined, peak: number) {
  const { width, data } = image
  ctx.fillStyle = shadowInk
  for (let i = 0; i < width; i++) {
    if (!rows[i]) continue
    const bounds = span(i)
    if (!bounds) continue
    const [back, front] = bounds
    const center = Math.round((back + front) / 2)
    let last = -1
    for (let y = rows[i] - 1; y >= 0; y--) {
      if (data[(y * width + i) * 4 + 3] < 128) continue
      const rise = Math.max(0, center + feet * scale - y)
      const dx = castX(rise)
      if (dx === last) continue
      last = dx
      // Peaks and flags narrow toward the top instead of casting the full wall depth.
      const half = Math.min(center - back, Math.max(scale, peak - rise))
      ctx.fillRect(i - width / 2 + dx, center + castY(rise) - half, 1, half * 2 + 1)
    }
  }
}

export function buildingShadow(race: Race, kind: SiteRecipe | 'keep', material: MaterialRecipe, source: OffscreenCanvas, feet: number) {
  const shape = siteShadow(kind, material)
  const contact = {
    thickness: (kind === 'keep' ? 2 : 1.5) * scale,
    ink: kind === 'keep' && race === 'demons' ? ashContactInk : contactInk,
  }
  const image = source.getContext('2d')!.getImageData(0, 0, source.width, source.height)
  const top = Math.floor(image.data.findIndex((alpha, i) => i % 4 === 3 && alpha >= 128) / (4 * source.width))
  const rows = supportRows(image, 0, 0, source.width, source.height)
  const base = foundation(rows, feet, raisedDetailX[race][kind])
  const supports = Array.from({ length: rows.length / scale }, (_, i) => {
    const x = i * scale + scale / 2
    return base[x] ? rows[x] / scale - feet : NaN
  })
  const profile = contactProfile(supports)
  const frame = shadowFrame(shape, rows, feet, contact, x => !!base[x], ({ ctx }) => {
    // Estimate the hidden rear edge by turning the visible foundation around its ground point.
    const edge = (i: number) => Math.round(contactOffset(profile, (i + .5) / scale) * scale)
    castColumns(ctx, image, rows, feet, i => {
      const front = edge(i)
      const back = Math.min(front - 2 * scale, -edge(source.width - 1 - i))
      return [back, front]
    }, feet * scale - top)
  })
  return { ...frame, profile }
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
  const image = source.getContext('2d')!.getImageData(0, 0, source.width, source.height)
  const rows = supportRows(image, 0, 0, source.width, source.height)
  const supports = (x: number, y: number) => y >= (feet + floor((x - source.width / 2) / scale)) * scale
  return shadowFrame(shape, rows, feet, contact, supports, ({ ctx }) => {
    castColumns(ctx, image, rows, feet, i => {
      const x = i - source.width / 2
      const base = floor(x / scale)
      if (!Number.isFinite(base)) return
      const axis = support === 'posts' ? Math.sign(x) * 14 * slope * wallSlope : base + 3
      const front = Math.max(rows[i] - feet * scale, Math.round(axis * scale))
      const back = support === 'side' ? -sideBase * scale : front - depth * scale
      return [back, front]
    }, 31 * scale)
  })
}
