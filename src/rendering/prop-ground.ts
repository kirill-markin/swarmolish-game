import humans from '../generated/humans-contacts.json' with { type: 'json' }
import demons from '../generated/demons-contacts.json' with { type: 'json' }
import { closeScale } from './unit-sheet.ts'
import { propWidth, propTop } from './prop-layout.ts'
import { propRadius, type Prop } from '../generation/neighborhood.ts'
import { projection, type Level } from '../world.ts'
import { districtStep } from './atlas-tiles.ts'
import { contactInk, contactStrip } from './contact.ts'
import { shadowInk } from './lighting.ts'
import { pixels } from './pixels.ts'

const contacts: Record<string, Record<string, number[]>> = { humans, demons }
const stamps = new Map<string, OffscreenCanvas>()

// Measured from the painted ground anchor. Skip raised cloth, shafts and rails.
function supports(kind: Prop['kind'], race: Level['race'], x: number, y: number) {
  switch (kind) {
    case 'stall':
      if (race === 'demons') return y >= 0
      return y >= 1 && (x < -7.5 || x > 7 || y >= 6)
    case 'cart':
      if (race === 'humans') return x > 0 && y >= 4
      return x > 0 && (y >= 4 || x > 6 && y >= 2.5)
    case 'fence':
      return Math.abs(x - Math.round(x / 7) * 7) <= 2.25 && y + x / 2 >= 0
    case 'yard':
      return race === 'demons' ? y >= 1.25 : y >= -1
    default:
      return y >= -1
  }
}

// In ground axes the sun casts toward +v. Keep the gaps between elevated
// rails, beams and wheels, and darken only the faces that touch the ground.
function stamp(kind: Prop['kind'], race: Level['race'], step: number) {
  const key = race + kind + step
  const cached = stamps.get(key)
  if (cached) return cached
  const { canvas, ctx, box } = pixels(48 / step, 32 / step)
  const ash = race === 'demons'
  const mask = new Uint8Array(canvas.width * canvas.height)
  const scale = step < 1 ? closeScale : 1
  const source = contacts[race][step < 1 ? kind + closeScale : kind]
  function beam(u: number, v: number, across: number, along: number, bottom: number, top: number) {
    const near = v - along / 2 + bottom * .4, far = v + along / 2 + top * .4
    for (let y = 0; y < canvas.height; y++) {
      const dy = (y + .5) * step - 16
      const left = Math.max(u - across / 2 + dy, near - dy)
      const right = Math.min(u + across / 2 + dy, far - dy)
      const end = Math.round((2 * right + 24) / step)
      for (let x = Math.round((2 * left + 24) / step); x < end; x++) mask[y * canvas.width + x] = 1
    }
  }
  switch (kind) {
    case 'fence':
      for (const u of [-8, -1, 6]) beam(u, 1, 2.4, 2.4, 0, 10)
      for (const h of [2, 7]) beam(-1, 1, 14, .7, h, h + 1.8)
      break
    case 'lamp': {
      const u = ash ? 1 : 2.5, v = ash ? -1 : .5
      beam(u, v, 3.5, 3.5, 0, 2)
      beam(u, v, 1.5, 1.5, 0, 24)
      if (ash) {
        beam(u, v, 6, 5, 15, 20)
        beam(u, v, 2, 2, 20, 26)
      } else {
        beam(u - 3, v, 8, 1, 19, 21)
        beam(u - 6, v, 4, 3, 10, 18)
        beam(u + 1, v, 1, 4, 9, 15)
      }
      break
    }
    case 'sign':
      beam(1, -1, 3.5, 3.5, 0, 1)
      beam(1, -1, 1.6, 1.6, 0, 17)
      beam(0, -1, 9, 1, 6, 9)
      beam(2, -1, 9, 1, 12, 15)
      break
    case 'well':
      beam(0, 0, 10, 10, 0, 5)
      for (const v of [-5, 5]) beam(0, v, 2, 2, 5, 13)
      beam(0, 0, ash ? 3 : 8, 12, 13, 16)
      break
    case 'stall':
      beam(0, 0, 10, 11, 0, 8)
      for (const u of [-5, 5]) for (const v of [-6, 6]) beam(u, v, 1, 1, 0, 17)
      beam(0, 0, 10, 13, 16, 21)
      break
    case 'cart':
      for (const v of [-6, 6]) {
        beam(1, v, 5, 1, 0, 7)
        beam(-6, v / 2, 13, 1.3, 1, 3)
      }
      beam(1, 0, 10, 10, 4, 12)
      break
    case 'yard':
      if (ash) {
        for (const u of [-3, 3]) beam(u, 0, 2, 2, 0, 5)
        beam(0, 0, 8, 8, 5, 10)
      } else {
        for (const v of [-4, 4]) beam(-1, v, 7, 7, 0, 9)
      }
  }
  const rows = new Int32Array(propWidth / step)
  const left = (24 - propWidth / 2) / step
  for (let x = 0; x < rows.length; x++) {
    const column = (x + .5) * step
    const foot = source[Math.floor(column * scale)] / scale - propTop
    if (!supports(kind, race, column - propWidth / 2, foot)) continue
    const row = Math.floor((16 + foot) / step)
    // At overview scale even one extra pixel would join fence posts.
    if (step > 1) mask[row * canvas.width + left + x] = 2
    else rows[x] = row
  }
  if (step <= 2) {
    const radius = propRadius[kind]
    for (const i of [-1, 0, 1]) {
      const y = kind === 'fence' ? -i * radius / 2 + 2 : radius * (i === 0 ? .5 : .25)
      const col = Math.round((24 + i * radius) / step), row = Math.round((16 + y) / step)
      const w = Math.ceil(2 / step), h = Math.ceil(1 / step)
      for (let j = row; j < row + h; j++) for (let x = col; x < col + w; x++) {
        if (!mask[j * canvas.width + x]) box(x, j, 1, 1, ash ? '#ee833e' : '#d6ac68')
      }
    }
  }
  for (let i = 0; i < mask.length;) {
    const start = i++, tone = mask[start]
    if (!tone) continue
    while (mask[i] === tone && i % canvas.width) i++
    box(start % canvas.width, Math.floor(start / canvas.width), i - start, 1, shadowInk + (tone === 2 ? '85' : '48'))
  }
  if (step <= 1) contactStrip(ctx, rows, left, 0, { thickness: 1 / step, ink: contactInk }, () => true)
  stamps.set(key, canvas)
  return canvas
}

export function paintPropGround(layer: () => OffscreenCanvasRenderingContext2D, level: Level,
  left: number, top: number, width: number, height: number, step: number) {
  const { origin, props } = level.terrain!.world!
  if (!props?.length || step > districtStep) return
  const cx = origin.x - left, cy = Math.round(origin.y * projection) - top
  const ctx = layer()
  for (const block of props) {
    if (cx + block.left > width * step + 24 || cx + block.right < -24 ||
      cy + block.top > height * step + 16 || cy + block.bottom < -16) continue
    for (const prop of block.props) {
      const x = Math.round((cx + prop.x) / step), y = Math.round((cy + Math.round(prop.y * projection)) / step)
      const shade = stamp(prop.kind, level.race, step)
      ctx.drawImage(shade, x - shade.width / 2, y - shade.height / 2)
    }
  }
}
