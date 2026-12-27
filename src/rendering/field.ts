import { pixels, random } from './pixels.ts'
import { projection, type View } from '../world.ts'

export function field({ w, h, cx, cy }: View): HTMLCanvasElement {
  const { canvas, box, oval, line } = pixels(w, h)
  const rand = random(145)
  const grass = ['#76ae46', '#80b64b', '#8abc4e', '#92c451', '#98c956']
  const earth = ['#b28249', '#cea056', '#dcae62', '#e4bb70', '#eaca7a']
  // Broad patches of turf, then winding paths with broken grassy edges.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx
      const dy = (y - cy) / projection
      const patch = Math.sin(x / 30 + y / 16) + Math.cos(x / 19 - y / 12) + Math.cos(x / 9 + Math.cos(y / 8))
      const trail = Math.min(Math.hypot(dx, dy) - 48,
        Math.abs(dy + Math.abs(dx) * 0.47 + 11 * Math.sin(dx / 44)),
        dy > 0 ? Math.abs(dx - Math.sin(dy / 32) * 12) - 3 : Infinity)
      const edge = trail + patch * 1.5 + rand(5)
      const tone = Math.max(0, Math.min(4, Math.floor(2.4 + patch * 0.58 + rand(5) * 0.12)))
      box(x, y, 1, 1, edge < 15 ? earth[edge > 11 ? 1 : tone] : grass[tone])
    }
  }
  for (let i = 0; i < w * h / 20; i++) {
    const x = rand(w), y = rand(h)
    box(x, y, 1 + rand(4), 1, rand(2) ? '#faffab2a' : '#3149201c')
  }
  function rock(x: number, y: number, size: number) {
    oval(x + 1, y + 1, size + 2, 2, '#364b3166')
    oval(x, y - 1, size, Math.ceil(size * 0.66), '#42534c')
    oval(x, y - 2, size - 1, Math.floor(size * 0.58), '#829285')
    box(x - size + 2, y - Math.floor(size * 0.65) - 1, size, 2, '#c2c7a6')
    box(x + size - 2, y - 2, 2, 3, '#606e67')
  }
  function bush(x: number, y: number, r: number) {
    oval(x + 2, y + 2, r + 3, Math.floor(r * 0.45), '#38592f88')
    const colors = ['#214839','#2c633c','#397e3c','#599b39','#89bb43','#b4d956']
    for (let i = 0; i < 5; i++) {
      const bx = x + (rand(r + 1) - r / 2)
      const by = y - r / 2 - rand(r / 2 + 1)
      const s = Math.floor(r * 0.63)
      oval(bx, by, s + 1, s, colors[0])
      oval(bx, by - 1, s, s - 1, colors[1])
      oval(bx - 1, by - 2, s - 1, s - 2, colors[2])
      for (let j = 0; j < r * 2; j++) {
        const px = rand(s * 2) - s
        const py = rand(s * 2) - s
        if (px * px + py * py < s * s) box(bx + px - 1, by + py - 2, 2 + rand(3), 2, colors[(py < 0 ? 3 : 1) + rand(3)])
      }
    }
  }
  for (let i = 0; i < w * h / 190; i++) {
    const x = rand(w), y = rand(h)
    const dx = x - cx, dy = (y - cy) / projection
    if (Math.hypot(dx, dy) < 70 || Math.abs(dy + Math.abs(dx) * 0.47 + 11 * Math.sin(dx / 44)) < 18 ||
      (dy > 0 && Math.abs(dx - Math.sin(dy / 32) * 12) < 20)) continue
    for (let j = 0; j < 3; j++) {
      const px = x + rand(11), py = y + rand(6)
      line(px, py, px + rand(3) - 1, py - 1 - rand(3), rand(2) ? '#619b39' : '#70aa3e', 1)
      box(px - 1, py + 1, 3, 1, '#a7d95a')
    }
    const kind = rand(36)
    if (kind === 1) rock(x, y, rand(3) + 2)
    if (kind < 6 && kind > 1) {
      const petal = ['#fff8cd', '#ffd24a', '#ff9779', '#fbf7d8'][kind - 2]
      for (let j = 0; j < 3; j++) {
        const px = x + rand(10), py = y + rand(6)
        box(px, py, 1, 3, '#42833d')
        box(px - 1, py, 3, 1, petal)
        box(px, py - 1, 1, 2, petal)
      }
    }
  }
  for (let y = -8; y <= h + 24; y += 10) {
    for (let x = -6; x <= w + 10; x += 13) {
      const depth = Math.min(x, w - x, y, h - y)
      const corner = Math.min(x, w - x) + Math.min(y, h - y)
      if (depth > 4 + rand(16) && corner > 48 + rand(35)) continue
      if (Math.abs(x - cx) < 36 || Math.abs(y - cy + Math.abs(x - cx) * 0.32) < 21) continue
      if (rand(7) === 0) rock(x, y, 5 + rand(6))
      else bush(x + rand(6), y + rand(7), 6 + rand(12))
    }
  }
  oval(cx + 6, cy + 6, 57, 28, '#593e3780')
  oval(cx, cy + 4, 50, 26, '#392c3280')
  return canvas
}
