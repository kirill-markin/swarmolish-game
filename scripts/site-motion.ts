import { pixels, scaledBrushes } from '../src/rendering/pixels.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import type { SiteMotion } from '../src/rendering/site-motion.ts'

const tau = Math.PI * 2
type Brush = ReturnType<typeof scaledBrushes>

// Sample only the painted disc. Hold the socket, horns, portal stones and the
// outer ring of fire fixed so the motion cannot drag the masonry with it.
function disc(brush: ReturnType<typeof pixels>, source: ImageData, detail: 'pupil' | 'vortex', phase: number) {
  const { width, height, data } = source
  const image = brush.ctx.createImageData(width, height)
  const output = new Uint32Array(image.data.buffer), input = new Uint32Array(data.buffer)
  const angle = tau * phase, cos = Math.cos(angle), sin = Math.sin(angle)
  const gaze = 3.2 * scale * Math.tanh(3 * sin)
  const radius = (detail === 'vortex' ? 16.5 : 10) * scale
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - width / 2, dy = y - height / 2
      const r = Math.hypot(dx, dy) / radius
      if (r >= 1) continue
      const sx = detail === 'vortex' ? dx * cos - dy * sin : dx - gaze * Math.min(1, (1 - r) * 1.7)
      const sy = detail === 'vortex' ? dx * sin + dy * cos : dy - cos * scale * (1 - r)
      const i = y * width + x
      output[i] = input[(height / 2 + Math.round(sy)) * width + width / 2 + Math.round(sx)]
      image.data[i * 4 + 3] = Math.min(255, Math.round(1000 * (1 - r)))
    }
  }
  brush.ctx.putImageData(image, 0, 0)
}

function flutter(brush: ReturnType<typeof pixels>, cloth: ImageData, phase: number) {
  const { width, height, data } = cloth
  const frame = brush.ctx.createImageData(width, height)
  for (let x = 0; x < width; x++) {
    const t = x / width
    const wave = tau * (t - phase)
    const shift = Math.round(t * scale * 1.3 * Math.sin(wave))
    const fold = 1 + .24 * Math.cos(wave)
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4
      const red = data[i], green = data[i + 1], blue = data[i + 2]
      if (!data[i + 3] || !(red > green * 1.65 && red > blue * 1.45 || blue > red * 1.4 && blue > green * 1.12)) continue
      const j = i + shift * width * 4
      if (!data[j + 3]) continue
      for (let c = 0; c < 3; c++) frame.data[j + c] = data[i + c] * fold
      frame.data[j + 3] = data[i + 3]
    }
  }
  brush.ctx.putImageData(frame, 0, 0)
}

function boil({ oval }: Brush, phase: number) {
  for (const [x, y, radius, offset] of [[22, 17, 5, 0], [14, 11, 3, .46], [11, 19, 2, .75], [7, 14, 2, .21], [28, 20, 2, .57]]) {
    const t = (phase + offset) % 1
    if (t < .72) {
      const r = radius * (.52 + .65 * t)
      const top = y - t * radius
      oval(x, top, r + .5, r * .7 + .5, '#be3c12')
      oval(x, top, r, r * .7, '#ff961a')
      oval(x - r * .25, top - r * .3, r * .42, r * .24, '#ffe982')
    } else {
      const age = (t - .72) / .28
      const ripple = radius * (1 + age * .45)
      oval(x, y, ripple, ripple / 2, '#ffbf40')
      oval(x, y, ripple - .75, (ripple - .75) / 2, '#e45912')
      for (const side of [-1, 1]) oval(x + side * age * radius, y - radius * (1 + 6 * age * (1 - age)), .7, 1, '#ffde59')
    }
  }
}

// Turn the eight teeth behind the fixed hammer on the workshop sign.
function gear(brush: ReturnType<typeof pixels>, sign: ImageData, phase: number) {
  const { width, height, data } = sign
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - width / 2 + 1, dy = y - height / 2 - dx * .13
      const radius = Math.hypot(dx, dy) / scale
      if (radius > 5.85) continue
      const i = (y * width + x) * 4
      if (radius < 3.6 && (data[i] < 200 || data[i + 1] < 120)) continue
      const tooth = Math.cos(8 * Math.atan2(dy, dx) - phase * tau)
      const edge = 4.1 + Math.max(0, Math.min(1.25, 2 * tooth + .5))
      const color = radius > edge ? '#71381f' : edge - radius < .5 ? (dx + dy < 0 ? '#ffe4a3' : '#cc752a') : '#ffbd58'
      brush.box(x, y, 1, 1, color)
    }
  }
}

function hearth(brush: ReturnType<typeof pixels>, source: ImageData, phase: number) {
  const { width, height, data } = source
  const fire = brush.ctx.createImageData(width, height)
  // Follow the painted flame contours, with hotter streaks travelling up from the bowl.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (data[i] < 194 || data[i + 1] < 37 || data[i + 2] > 94 || data[i + 1] < data[i + 2] * 1.75) continue
      const a = tau * (phase + y / height + .18 * Math.sin(x / scale))
      const heat = Math.sin(a) + .55 * Math.cos(2 * a + x / scale)
      fire.data[i] = data[i] + 36 * heat
      fire.data[i + 1] = data[i + 1] + 76 * heat
      fire.data[i + 2] = data[i + 2] + 26 * heat
      // Keep flicker inside the bowl. Torchlight on nearby walls shares the
      // flame palette, especially on the glowing portal behind the braziers.
      const distance = Math.hypot((x / width - .5) * 2.45, (y / height - .65) * 2)
      fire.data[i + 3] = data[i + 3] * Math.max(0, Math.min(1, (1 - distance) * 3))
    }
  }
  brush.ctx.putImageData(fire, 0, 0)
  for (let i = -1; i <= 1; i++) {
    const age = (phase + .34 * (i + 1)) % 1
    const x = width * (.5 + i * .18) + Math.sin(tau * age) * scale
    brush.oval(x, (height - 2 * scale) * (1 - age), 1, 2, age < .5 ? '#fff399' : '#ff851b')
  }
}

export function animateSite(source: OffscreenCanvas, motion: SiteMotion) {
  const { x, y, u, v, w, h, frames, detail } = motion
  const sample = source.getContext('2d')!.getImageData(x * scale, y * scale, w * scale, h * scale)
  return Array.from({ length: frames }, (_, i) => {
    const brush = pixels(w * scale, h * scale)
    const phase = i / frames
    if (detail === 'vortex' || detail === 'pupil') disc(brush, sample, detail, phase)
    else if (detail === 'banner') flutter(brush, sample, phase)
    else if (detail === 'gear') gear(brush, sample, phase)
    else if (detail === 'boil') {
      brush.ctx.scale(scale, scale)
      boil(scaledBrushes(brush.ctx, scale), phase)
    } else hearth(brush, sample, phase)
    return { u: u + i * w, v, canvas: brush.canvas, translucent: true }
  })
}
