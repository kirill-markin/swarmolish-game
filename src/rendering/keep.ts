import { pixels, random } from './pixels.ts'

export function keep(): HTMLCanvasElement {
  const { canvas, box, oval, line } = pixels(144, 152)
  const rand = random(83)
  const ink = '#282235', shade = '#514759', mortar = '#786771'
  const stone = ['#d3b99a', '#c4aa92', '#edd2a6', '#d2b798', '#e3c69d']
  const dark = ['#8d7880', '#a28b86', '#987f80', '#b0998b', '#a38982']
  const light = '#ffedbf', red = '#d83238', gold = '#ffcb44'

  function wall(x: number, y: number, w: number, h: number) {
    box(x - 2, y - 2, w + 4, h + 4, ink)
    box(x, y, w, h, mortar)
    for (let j = 0; j < h; j += 5) {
      for (let i = (j % 2) * -5; i < w; i += 10) {
        const left = Math.max(i, 0)
        const width = Math.min(w, i + 9) - left
        if (width <= 0) continue
        const color = (i >= w * 0.6 ? dark : stone)[rand(5)]
        box(x + left, y + j, width, Math.min(4, h - j), color)
        if (i < w * 0.6) box(x + left, y + j, width, 1, '#ffe4ae88')
      }
    }
    box(x, y, 2, h, '#ffefc178')
    box(x + w - 4, y, 4, h, '#3c304967')
    box(x, y, w, 4, '#36284460')
  }

  function ledge(x: number, y: number, w: number) {
    box(x - 2, y - 1, w + 4, 7, ink)
    box(x - 1, y, w + 2, 4, shade)
    box(x, y, w, 3, '#ad9185')
    box(x, y, w * 0.62, 3, '#e0c49f')
    box(x, y, w - 2, 1, light)
  }

  function windowAt(x: number, y: number) {
    box(x - 4, y, 9, 12, '#7b6163')
    box(x - 2, y - 2, 5, 14, ink)
    box(x - 3, y, 7, 11, ink)
    box(x - 1, y + 1, 3, 8, '#eb6a26')
    box(x - 1, y + 4, 2, 5, gold)
    box(x - 4, y + 11, 9, 2, light)
  }

  function roof(x: number, base: number, width: number, height: number) {
    for (let j = 0; j < height; j++) {
      const r = Math.round(width * (j / height) ** 1.24) + 1
      const y = base - height + j
      box(x - r - 2, y, 2 * r + 5, 1, ink)
      box(x - r, y, r * 2 + 1, 1, '#343360')
      box(x - r, y, r * 1.25, 1, '#5164a2')
      box(x - r, y, r * 0.56, 1, '#779ad0')
      if ((height - j) % 5 === 1) box(x - r - 1, y, 2 * r + 3, 2, '#282643')
      else if ((height - j) % 5 === 0) {
        box(x - r, y, r * 1.25, 1, '#98c4de')
        for (let i = -r + rand(4); i < r; i += 6) box(x + i, y, 1, 3, '#22203e66')
      }
    }
    box(x - width - 2, base, width * 2 + 5, 3, ink)
    oval(x, base - height, 3, 3, ink)
    oval(x, base - height, 2, 2, gold)
  }

  function banner(x: number, y: number) {
    for (let i = -6; i <= 6; i++) {
      box(x + i, y, 1, 21 - Math.abs(i), ink)
      if (Math.abs(i) < 6) box(x + i, y, 1, 19 - Math.abs(i), i < 2 ? red : '#952436')
    }
    box(x - 6, y, 13, 2, gold)
    for (let i = -3; i <= 3; i++) box(x - 3 + Math.abs(i), y + 9 + i, 7 - Math.abs(i) * 2, 1, gold)
  }

  box(70, 5, 3, 32, ink)
  box(71, 5, 1, 29, '#b57539')
  oval(71, 4, 2, 2, gold)
  for (let i = 0; i < 28; i++) {
    const y = Math.round(8 + 1.5 * Math.sin(i / 4))
    const cut = Math.max(0, i - 19)
    box(73 + i, y, 1, 14 - cut, '#741e38')
    box(73 + i, y, 1, 11 - cut, i > 10 && i < 18 ? '#bc243d' : '#f14236')
    box(73 + i, y, 1, 2, '#ff8552')
  }
  wall(47, 59, 49, 53)
  ledge(45, 80, 53)
  for (const x of [56, 72, 87]) windowAt(x, 65)
  ledge(45, 56, 53)
  roof(71, 55, 30, 30)
  wall(30, 94, 84, 38)
  ledge(28, 129, 88)
  for (let x = 30; x <= 107; x += 13) wall(x, 87, 7, 9)
  ledge(28, 95, 88)
  for (const x of [32, 111]) {
    wall(x - 12, 86, 25, 41)
    ledge(x - 14, 123, 29)
    ledge(x - 13, 102, 27)
    banner(x, 105)
    windowAt(x, 90)
    ledge(x - 14, 82, 29)
    roof(x, 81, 18, 30)
  }
  for (const [r, color] of [[17, ink], [15, '#eed4ac'], [12, shade], [11, ink]] as const) {
    oval(72, 117, r, r, color)
    box(72 - r, 117, r * 2 + 1, 19, color)
  }
  for (let x = -9; x <= 9; x += 3) {
    const y = 118 - Math.round(Math.sqrt(90 - x * x))
    box(72 + x, y, 2, 135 - y, x < 0 ? '#ab5b36' : '#83402c')
    box(72 + x, y, 1, 135 - y, '#d78343')
  }
  for (const y of [119, 130]) {
    box(61, y, 23, 3, ink)
    for (let x = 63; x < 84; x += 6) box(x, y, 1, 1, gold)
  }
  line(72, 108, 72, 135, ink, 1)
  box(69, 124, 2, 3, gold)
  box(74, 124, 2, 3, gold)
  box(68, 99, 9, 7, shade)
  box(69, 99, 7, 6, light)
  box(58, 136, 29, 2, '#eed4ac')
  box(56, 138, 33, 2, '#877477')
  return canvas
}
