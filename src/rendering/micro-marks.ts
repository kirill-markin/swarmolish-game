import { mix } from '../generation/campaign-base.ts'

type Pen = {
  n: number
  span: (y: number, start: number, end: number, light: number, warmth: number) => void
  focus: (x: number, y: number) => void
}

function oval({ span, n }: Pen, x: number, y: number, rx: number, ry: number, light: number, warmth: number) {
  const end = Math.min(n, Math.round(y + ry))
  for (let j = Math.max(0, Math.round(y - ry)); j < end; j++) {
    const w = rx * Math.sqrt(1 - ((j + .5 - y) / ry) ** 2)
    span(j, x - w, x + w, light, warmth)
  }
}

function dew(pen: Pen, x: number, y: number, r: number) {
  oval(pen, x + r * .24, y + r * .35, r, r * .87, -39, -7)
  oval(pen, x, y, r, r * .9, -9, -33)
  oval(pen, x, y + r * .28, r * .78, r * .52, 33, -29)
  oval(pen, x - r * .31, y - r * .37, r * .37, r * .24, 132, 0)
  oval(pen, x + r * .31, y + r * .36, r * .18, r * .14, 88, 8)
  pen.focus(x, y)
}

export function tuft(pen: Pen, x: number, y: number, size: number, seed: number, contrast: number) {
  const { span, n } = pen
  const breeze = ((seed & 31) - 13) / 110
  oval(pen, x + size * .08, y, size * .28, size * .059, -26 * contrast, -7)
  oval(pen, x + size * .025, y, size * .14, size * .043, -46 * contrast, -9)
  for (const side of [-1, 1, 0]) {
    const s = mix(seed + side)
    const length = size * (.39 + (s & 255) / 900 - Math.abs(side) * .14)
    const root = x + side * size * .04
    const base = y + (side ? -.014 : .02) * size
    const reach = size * (side * (.16 + (s >>> 24) / 1370) + breeze)
    const sway = size * (((s >>> 8 & 31) - 16) / 210)
    const width = size * (.037 + (s >>> 16 & 31) / 1030)
    const tilt = ((s >>> 13 & 15) - 7) * .043
    const middle = (t: number) => root + reach * t * (.37 + .63 * t) + sway * t * (1 - t) * 4
    const end = Math.min(n, Math.round(base))
    for (let j = Math.max(0, Math.round(base - length)); j < end; j++) {
      const t = (base - j - .5) / length
      const center = middle(t)
      const w = width * (1 - t) * (.66 + 2.45 * t)
      const vein = center + w * (tilt + .42 * t)
      const light = (t < .19 ? -35 : t < .34 ? -16 : t < .73 ? 2 : 21) * contrast
      const gold = (t > .68 ? 18 : -7) * contrast
      span(j, center - w, vein, light + 14 * contrast, gold)
      span(j, vein, center + w, light - 16 * contrast, gold - 6)
      if (w >= 2) {
        span(j, center - w, center - .84 * w, light + 30 * contrast, gold + 10)
        span(j, center + w * .84, center + w, light - 28 * contrast, gold - 7)
        span(j, vein - w * .09, vein + w * .09, light + 33 * contrast, gold + 8)
      }
      if (w >= 8) {
        for (const sign of [-1, 1]) {
          const face = center + sign * w - vein
          const rib = vein + face * (.44 + .075 * Math.sin(t * 19 + sign))
          span(j, rib - .036 * w, rib + .036 * w, light - sign * 11 + 10, gold)
          if (w < 20) continue
          const growth = (t * 13 + sign * .18) % 1
          if (growth > .12 && growth < .83) {
            const branch = vein + face * growth
            span(j, branch - w * .023, branch + w * .023, light - sign * 14 + 8, gold + 4)
          }
          const stripe = vein + face * .68
          span(j, stripe - w * .014, stripe + w * .014, light - sign * 14 - 8, gold)
        }
      }
    }
    pen.focus(middle(.82), base - .82 * length)
    pen.focus(middle(.47), base - .47 * length)
    if (size >= 32 && (s >>> 8) % 8 === 0) dew(pen, middle(.55) - width * .26, base - .55 * length, width * .48)
  }
}

export function stone(pen: Pen, x: number, y: number, size: number, seed: number) {
  const { span, n } = pen
  const w = size * .5, h = size * (.15 + (seed >>> 26) / 450)
  const tilt = ((seed >>> 12 & 31) - 15) / 64
  const warmth = (seed >>> 6 & 15) - 9
  const light = (seed >>> 17 & 31) - 16
  oval(pen, x + w * .32, y + h * .54, w * 1.13, h * .8, -29, -6)
  const end = Math.min(n, Math.round(y + h))
  for (let j = Math.max(0, Math.round(y - h)); j < end; j++) {
    const v = (j + .5 - y) / h
    const left = x + w * Math.max(-1 + v * tilt, -.56 - (1 + v) * .73, -.32 - (1 - v) * 1.6)
    const right = x + w * Math.min(.95 - v * tilt, .19 + (1 + v) * 1.06, .48 + (1 - v) * .79)
    const corner = x + w * (.37 + tilt - v * .32)
    const seam = x + w * (v + .14) * 2.7
    span(j, left, right, light - 23, warmth - 3)
    span(j, left, Math.min(right, corner), light, warmth)
    span(j, Math.max(left, seam), Math.min(right, corner), light + 23, warmth + 3)
    span(j, left, Math.min(right, left + w * .19), light + (v < 0 ? 39 : 15), warmth + 4)
    if (w > 10 && v < -.24) span(j, left, Math.min(right, left + w * .075), light + 53, warmth + 8)
  }
  pen.focus(x - w * .23, y - h * .45)
  if (size >= 24) {
    oval(pen, x + w * .64, y + h * .45, w * .11, h * .105, light - 39, warmth)
    oval(pen, x - w * .4, y - h * .69, w * .14, h * .074, light + 55, warmth + 4)
  }
  if (size >= 80) {
    for (let i = 0; i < 11; i++) {
      const s = mix(seed + i)
      const u = x + w * ((s & 255) / 260 - .64)
      const v = y + h * ((s >>> 8 & 255) / 338 - .8)
      const r = w * (.012 + (s >>> 25) / 2600)
      flake(pen, u, v, r * 4.5, s, .56)
    }
  }
}

export function fracture(pen: Pen, x: number, y: number, size: number, seed: number, polarity: number) {
  const { span, n } = pen
  const turn = seed & 1 ? 1 : -1
  const slope = turn * (.18 + (seed >>> 25) / 142)
  const h = size * (.21 + (seed >>> 9 & 31) / 180)
  const width = size * (.012 + (seed >>> 16 & 7) / 240)
  const end = Math.min(n, Math.round(y + h))
  for (let j = Math.max(0, Math.round(y - h)); j < end; j++) {
    const t = (j + .5 - y) / h
    const offset = Math.min(.19, Math.max(0, t * 1.7)) - Math.min(.11, Math.max(0, (t + .6) * 1.3))
    const grain = Math.sin(t * 57) + Math.sin(t * 23) * 2
    const a = x + h * (t * slope - turn * offset) + width * grain * .086
    const w = width * (1 - Math.abs(t)) * (1 + grain * .09)
    span(j, a - 3 * w, a, polarity * 17, -4)
    span(j, a - w, a + w, polarity * 45, -5)
    span(j, a + w, a + 1.7 * w, -polarity * 32, 7)
    if (t > 0 && t < .61 && size >= 24) {
      const branch = x + h * (turn * .11 - t * slope * 1.7 + .051 * Math.sin(t * 13))
      const half = w * (.78 - t)
      span(j, branch - half, branch + half, polarity * 32, -4)
    }
  }
  pen.focus(x + turn * h * .11, y)
}

export function ripple(pen: Pen, x: number, y: number, size: number, seed: number) {
  const { span, n } = pen
  const w = size * .44, h = size * (.065 + (seed >>> 27) / 560)
  const light = seed & 1 ? 35 : 16
  const end = Math.min(n, Math.round(y + h))
  for (let j = Math.max(0, Math.round(y - h)); j < end; j++) {
    const v = (j + .5 - y) / h
    const arc = w * Math.sqrt(1 - v * v)
    const inner = w * Math.sqrt(Math.max(0, .74 - v * v))
    const a = x - arc, b = x + arc
    if (v < -.43 || v > .15) span(j, a, x - inner, v < 0 ? -16 : light, -5)
    if (v < -.21 || v > .54) span(j, x + inner, b, v < 0 ? light : -12, -6)
    if (v > .74 && v < .91) span(j, a, a + arc * .42, light + 23, -8)
  }
  const glint = x - w * .24
  oval(pen, glint, y, w * .37, h * .17, light, -8)
  oval(pen, glint - w * .13, y, w * .15, h * .12, light + 39, 3)
  oval(pen, x + w * .23, y - .18 * h, w * .12, h * .1, light + 10, -4)
  if (size >= 46) {
    oval(pen, glint + w * .18, y + h * .28, w * .12, h * .035, light + 28, -5)
    oval(pen, glint - w * .09, y - h * .23, w * .11, h * .047, light + 13, -2)
    oval(pen, glint + w * .09, y, w * .11, h * .058, light + 72, 10)
  }
  if (seed % 4 === 0 || size >= 160) {
    const radius = h * (seed % 4 === 0 ? .62 : .24)
    const end = Math.min(n, Math.round(y + radius))
    for (let j = Math.max(0, Math.round(y - radius)); j < end; j++) {
      const t = 1 - Math.abs(j + .5 - y) / radius
      const ray = radius * (.09 * t + 1.27 * t ** 6)
      span(j, glint - ray, glint + ray, 120, 11)
    }
    oval(pen, glint, y, radius * .21, radius * .21, 171, 27)
    oval(pen, glint + radius * .59, y - radius * .43, radius * .1, radius * .11, 120, 12)
  }
  pen.focus(glint, y)
}

export function leaf(pen: Pen, x: number, y: number, size: number, seed: number) {
  const { span, n } = pen
  const dir = seed & 1 ? 1 : -1
  const w = size * (.09 + (seed >>> 26) / 350)
  const h = size * (.03 + (seed >>> 11 & 15) / 230)
  const end = Math.min(n, Math.round(y + h))
  const light = (seed >>> 17 & 31) - 13
  for (let j = Math.max(0, Math.round(y - h)); j < end; j++) {
    const t = (j + .5 - y) / h
    const a = x - dir * w * .62 * t
    const dx = w * (1 - t * t)
    span(j, a - dx, a, light + 9, 3)
    span(j, a, a + dx, light - 12, -5)
    if (w >= 6) span(j, a - dx * .09, a + dx * .09, light + 24, 6)
  }
  if (size >= 32 && seed % 9 === 0) dew(pen, x, y, h * .53)
  else if (light > 10) pen.focus(x, y)
}

export function flake(pen: Pen, x: number, y: number, size: number, seed: number, aspect: number) {
  const w = size * (.07 + (seed >>> 26) / 305)
  const h = w * aspect
  const light = (seed >>> 17 & 31) - 18
  const tilt = ((seed >>> 6 & 15) - 7) * .092
  const end = Math.min(pen.n, Math.round(y + h))
  for (let j = Math.max(0, Math.round(y - h)); j < end; j++) {
    const v = (j + .5 - y) / h
    const a = x + w * v * tilt
    const dx = w * Math.min(1, (1 - Math.abs(v)) * 1.63)
    pen.span(j, a - dx, a + dx, light + (v > 0 ? -8 : 10), 0)
    if (v < 0 && w > 6) pen.span(j, a - dx, a - dx * .61, light + 23, 3)
  }
  if (light > 6) pen.focus(x, y)
}
