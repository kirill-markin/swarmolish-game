import { gold, ink, light, type Brush } from './masonry.ts'

const shadow = '#3a3653', dark = '#545474', iron = '#7884a1', steel = '#acbed1', shine = '#e9faff'
const bronze = '#a95932', copper = '#e98a32'
const wine = '#681e39', shade = '#a31e37', red = '#e43333', vermilion = '#ff5c39', peach = '#ff9960'

export function helm(brush: Brush, x: number, y: number, dx: number, dy: number, flutter: number) {
  const { oval, box } = brush
  const crest = x - dx * 3
  const drift = -dx * 18 + dy * dy * 10
  // Bend the plume back and let the tip flutter independently of the crown.
  const locks = Array.from({ length: 19 }, (_, i) => {
    const t = i / 18
    const arc = Math.sin(Math.PI * t)
    return {
      u: crest + drift * t, v: y - 16 - arc * 4 + t * (flutter + 3 - dy * 4),
      height: Math.round(5 + 4 * arc),
    }
  })
  for (const { u, v, height } of locks) box(u - 4, v - 2, 9, height + 4, ink)
  for (const { u, v, height } of locks.reverse()) {
    box(u - 3, v, 7, height, shade)
    box(u - 3, v, 5, height - 2, red)
    box(u - 2, v, 4, 3, vermilion)
    box(u - 2, v, 2, 1, peach)
  }
  oval(crest, y - 12, 5, 4, ink)
  oval(crest, y - 12, 3, 3, copper)
  box(crest - 2, y - 14, 3, 2, light)

  // Each column wraps around the helmet. Lighting stays fixed as the visor turns.
  const facing = Math.atan2(dx, dy)
  for (let i = -12; i <= 12; i++) {
    const u = x + i
    const round = Math.sqrt(1 - (i / 12.1) ** 2)
    const top = y - Math.round(11 * round)
    const rim = y - 4 + Math.round(3 * round)
    const bottom = y + 4 + Math.round(6 * round)
    const metal = i < -9 ? iron : i < -3 ? steel : i < 4 ? iron : i < 9 ? dark : shadow
    const edge = i < -9 ? copper : i < -3 ? light : i < 5 ? gold : i < 10 ? copper : bronze
    const a = Math.asin(i / 12.1) - facing
    const front = Math.cos(a)
    box(u, top - 2, 1, bottom - top + 4, ink)
    box(u, top, 1, bottom - top, metal)
    box(u, top, 1, 2, i < -2 ? shine : i < 6 ? steel : iron)
    if (front > .99 || front < -.99) {
      box(u, top, 1, rim - top, edge)
      box(u, top, 1, 2, light)
    }
    box(u, rim - 2, 1, 4, ink)
    box(u, rim - 2, 1, 2, edge)
    box(u, rim, 1, 1, bronze)
    if (front > .46) {
      const slit = rim + Math.round(3 * (front - .46))
      box(u, rim + 1, 1, bottom - rim, ink)
      box(u, slit + 4, 1, bottom - slit - 4, i < 0 ? iron : dark)
      if (front > .73 && front < .97) {
        box(u, slit + 1, 1, 3, '#fc5a23')
        box(u, slit + 1, 1, 2, '#fff893')
      }
      if (Math.round(Math.sin(a) * 12) % 3 === 0) box(u, slit + 5, 1, 3, ink)
      if (front > .987) {
        box(u, rim - 2, 1, bottom - rim + 2, Math.sin(a) < 0 ? gold : copper)
        box(u, rim - 2, 1, 3, light)
      }
    } else {
      box(u, rim + 1, 1, 3, shadow)
      box(u, rim + 4, 1, 1, metal)
      box(u, bottom - 3, 1, 3, dark)
      box(u, bottom - 3, 1, 1, ink)
      box(u, bottom - 2, 1, 1, iron)
    }
  }
  if (Math.abs(dx) > .3) {
    const pin = x - Math.sign(dx) * dy * 11
    oval(pin, y + 1, 3, 3, ink)
    oval(pin, y + 1, 2, 2, bronze)
    box(pin - 1, y, 2, 2, gold)
    box(pin - 1, y, 1, 1, light)
  }
}

export function mantle({ box, line }: Brush, x: number, y: number, dx: number, dy: number, billow: number) {
  const width = Math.round(10 + Math.abs(dy) * 6)
  const length = Math.round(23 - 6 * dy)
  for (let j = 0; j <= length + 4; j++) {
    const t = j / length
    const cx = x - dx * (5 + t * (13 + billow))
    const half = Math.round(width * (.68 + Math.min(t, 1) * .46))
    for (let i = -half - 1; i <= half + 1; i++) {
      const fold = Math.cos(3 * Math.PI * i / half)
      const hem = length + Math.round(2 * fold - dx * i * .2) - j
      if (hem < -1) continue
      const face = fold - i / half * .65
      const color = face < -.7 ? wine : face < .2 ? shade : face < 1 ? red : vermilion
      box(cx + i, y + j, 1, 1, Math.abs(i) > half || hem < 1 ? ink : hem === 2 ? gold : color)
    }
  }
  if (dy < -.65) {
    const mid = x - dx * (11 + billow / 2)
    for (const side of [-1, 1]) {
      line(mid, y + 7, mid + side * 4, y + 13, gold, 2)
      line(mid, y + 20, mid + side * 4, y + 13, gold, 2)
    }
    box(mid, y + 12, 2, 4, light)
  }
}

export function cuirass({ box, oval }: Brush, x: number, y: number, dx: number, dy: number) {
  oval(x, y, 13, 14, ink)
  oval(x, y - 2, 11, 11, dark)
  oval(x - 2, y - 4, 9, 8, iron)
  oval(x - 4, y - 5, 6, 5, steel)
  for (let i = -12; i <= 12; i++) {
    const front = Math.abs(i - dx * 9)
    const u = x + i
    const v = y + Math.max(0, 4 - Math.round(front / 2))
    box(u, v - 1, 1, 13, ink)
    box(u, v - 1, 1, 2, i < 0 ? gold : copper)
    box(u, v + 1, 1, 2, shadow)
    box(u, v + 3, 1, 1, bronze)
    box(u, v + 5, 1, 5, front < 5 ? red : front < 7 ? wine : dark)
    box(u, v + 9, 1, 1, front < 5 ? gold : iron)
  }
  if (dy > -.3) {
    const mid = x + dx * 9
    oval(mid, y + 4, 4, 4, ink)
    oval(mid, y + 4, 3, 3, copper)
    box(mid - 2, y + 2, 4, 3, gold)
    box(mid - 1, y + 3, 2, 2, shade)
  }
}

export function pauldron({ box }: Brush, x: number, y: number) {
  for (let i = -8; i <= 8; i++) {
    const u = x + i
    const top = y - Math.round(Math.sqrt(68 - i * i))
    const rim = y + 1 + Math.round((8 - Math.abs(i)) * .4)
    const enamel = i < -6 ? shade : i < -2 ? vermilion : i < 3 ? red : i < 7 ? shade : wine
    box(u, top - 1, 1, rim - top + 7, ink)
    box(u, top + 1, 1, rim - top, enamel)
    box(u, top + 1, 1, 2, i < -1 ? peach : i < 5 ? vermilion : red)
    box(u, rim - 1, 1, 4, bronze)
    box(u, rim - 1, 1, 2, i < -2 ? light : i < 4 ? gold : copper)
    box(u, rim + 4, 1, 1, i < 2 ? steel : dark)
  }
  box(x - 5, y - 4, 3, 2, light)
  for (const i of [-5, 4]) box(x + i, y, 2, 2, gold)
}

export function greave({ box, oval }: Brush, x: number, y: number, dx: number) {
  oval(x, y - 10, 6, 8, ink)
  oval(x, y - 10, 4, 6, dark)
  oval(x - 1, y - 12, 3, 3, iron)
  box(x - 3, y - 14, 4, 1, steel)
  box(x - 4, y - 9, 9, 2, copper)
  box(x - 4, y - 9, 4, 1, gold)
  const toe = x + dx * 3
  oval(toe, y - 3, 7, 5, ink)
  oval(toe, y - 3, 5, 3, dark)
  box(toe - 4, y - 5, 7, 2, iron)
  box(toe - 3, y - 5, 4, 1, steel)
  box(toe - 5, y, 11, 1, shadow)
}
