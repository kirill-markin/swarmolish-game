import { groundOffset } from '../src/rendering/magic-tiles.ts'
import { random, scaledBrushes } from '../src/rendering/pixels.ts'
import { projection } from '../src/world-core.ts'
import { cell } from './magic-projection.ts'

type Spell = 'fireball' | 'arrowStorm' | 'giantsFist' | 'portal' | 'timeStop'
const ice = '#d9ffff', ivory = '#fff9cb', gold = '#ffca65'

// Coordinates follow the projected paintings. Keep the fine inlays on the
// destination grid, including the half-depth marks around the two dials.
export function paintArcaneDetail(ctx: OffscreenCanvasRenderingContext2D, kind: Spell, size: number): void {
  const scale = size / cell
  const roll = random(173)
  ctx.save()
  ctx.scale(scale, scale)
  const { line, box, oval } = scaledBrushes(ctx, scale)

  function glint(x: number, y: number, length: number, color: string) {
    line(x, y - length, x, y + length, color, .65)
    line(x - length * .7, y, x + length * .7, y, color, .65)
    oval(x, y, length * .22, length * .3, color)
  }

  function stroke(color: string, width: number, ...points: number[]) {
    for (let i = 2; i < points.length; i += 2)
      line(points[i - 2], points[i - 1], points[i], points[i + 1], color, width)
  }

  if (kind === 'fireball') {
    // Hot streamers break off the trailing edge of the incoming bolt.
    stroke('#fa6722', 2, 93, 92, 116, 77, 123, 77, 155, 54, 166, 51)
    stroke(gold, 1, 94, 92, 115, 78, 123, 78)
    stroke(ivory, 1.5, 120, 107, 146, 82, 155, 80, 175, 61, 190, 53)
    stroke('#ff8c25', 1.5, 140, 123, 169, 105, 174, 96, 187, 89)
    glint(98, 171, 13, '#ffffff')
    for (let i = 0; i < 38; i++) {
      const a = i * 2.4
      if (Math.sin(a) < -.8) continue
      const x = 106 + Math.cos(a) * (67 + roll(27)), y = 172 + Math.sin(a) * (44 + roll(26))
      const w = 3 + roll(9), dx = w * Math.cos(a), dy = w * Math.sin(a) - 5
      line(x, y, x + dx, y + dy, '#ee4620', 2.4)
      line(x, y, x + dx * .6, y + dy * .6, gold, 1.5)
      box(x, y, 1, 1, ivory)
    }
  } else if (kind === 'arrowStorm') {
    // The projected shafts taper towards the back of the volley. Anchor the
    // bindings and the two steel faces to opposite ends of each shaft.
    for (const [x, y, u, v, head] of [
      [52, 99, 68, 60, 10], [98, 63, 112, 26, 10], [175, 84, 184, 51, 9],
      [138, 119, 154, 66, 14], [81, 170, 106, 100, 24], [185, 181, 214, 106, 23],
      [101, 228, 125, 158, 0], [151, 198, 175, 124, 0],
    ]) {
      const dx = (u - x) / (y - v)
      const length = head > 0 && head < 16 ? .7 : 1
      line(x + dx * head, y - head, u, v, '#e39343', 1.4 * length)
      for (let i = 0; i < 4; i++) {
        const k = i * 3 * length
        line(u - dx * k, v + k, u - dx * k + 6 * length, v + k - 3 * length, '#ffe7b0', .8)
        line(u - dx * k, v + k, u - dx * k - 2 * length, v + k - 4 * length, '#fff3cb', .65)
      }
      for (let k = 12 * length; k <= 16 * length; k += 2)
        line(u - dx * k - length, v + k, u - dx * k + length, v + k + length, '#af3925', .85)
      for (let k = 0; k < head; k += 1 / scale) {
        const w = k * .26, center = x + dx * k
        box(center - w, y - k, w, 1 / scale, '#ffefd4')
        box(center, y - k, w, 1 / scale, '#897367')
        box(center - w * .3, y - k, w * .25, 1 / scale, '#fffbee')
      }
    }
    for (const [x, y] of [[26, 159], [48, 189], [101, 228], [151, 198], [219, 167]]) {
      for (let i = 0; i < 6; i++) {
        const dx = roll(37) - 18, dy = roll(17) + 5
        line(x + dx * .65, y - dy * .65, x + dx, y - dy, '#ff9454', .75)
      }
      glint(x, y, 5, ivory)
    }
  } else if (kind === 'giantsFist') {
    // A bronze cuff, chipped on the exposed upper edge.
    stroke('#ffe095', 1.3, 104, 79, 112, 73, 124, 69, 140, 68, 155, 71, 168, 77)
    for (const [x, y] of [[113, 62], [132, 58], [157, 63], [177, 75]]) {
      oval(x, y, 3, 3.5, '#713525')
      oval(x - .5, y - .5, 2.3, 2.5, '#df8a3c')
      box(x - 2, y - 2, 2, 2, ivory)
    }
    stroke('#44313a', 1.6, 121, 105, 115, 115, 120, 118, 115, 127, 116, 135)
    stroke('#d6a960', .9, 122, 106, 117, 114, 122, 117)
    stroke('#493134', 1.6, 147, 120, 151, 129, 158, 133, 153, 142, 155, 152)
    for (const [x, y, dx, dy] of [[63, 168, -27, -8], [91, 181, -20, 12], [120, 192, -6, 17], [162, 187, 14, 11], [189, 170, 29, -7]]) {
      stroke('#f39642', 1.8, x, y, x + dx * .4, y + dy * .65, x + dx * .54, y + dy * .35, x + dx, y + dy)
      line(x, y, x + dx * .4, y + dy * .65, ivory, 1)
    }
  } else if (kind === 'portal') {
    for (let arm = 0; arm < 3; arm++) {
      for (let i = 0; i < 165; i++) {
        const a = arm * Math.PI * 2 / 3 - i / 27, r = 5 + i * .24
        const x = 128 + r * Math.cos(a), y = 106 + r * Math.sin(a)
        const w = 1.8 + Math.sin(i / 11)
        if (i < 86 || i % 23 < 14) box(x, y, w, w, i < 55 ? '#fff4fc' : '#cb82f7')
      }
    }
    stroke('#b15df3', 1.5, 109, 199, 98, 182, 91, 156, 91, 144)
    stroke('#efbaff', 1.2, 128, 202, 149, 183, 166, 149, 171, 126)
    for (const [x, y] of [[73, 48], [160, 37], [128, 106], [162, 158], [98, 179], [210, 87]]) glint(x, y, 5, '#fff0ff')
  } else {
    // Two piles of luminous sand connected by a narrow stream at the neck.
    stroke(ice, 1, 106, 53, 110, 64, 120, 73, 127, 78, 127, 93)
    for (let x = -16; x <= 16; x += 1 / scale) {
      const h = Math.round(14 - Math.abs(x) * .8) + roll(2), base = 112 - .016 * x * x
      box(128 + x, 59, 1 / scale, h, x > 2 ? '#f29636' : gold)
      box(128 + x, base - h, 1 / scale, h, x > 2 ? '#e48143' : gold)
      if (roll(3)) box(128 + x, base - h, 1 / scale, 1, ivory)
    }
    oval(128, 59, 16, 2.5, '#ffe798')
    for (const y of [73, 76, 80, 83, 87, 92, 96]) box(128, y, 1, 2, gold)
    for (const [x, y] of [[62, 44], [108, 48], [145, 106], [188, 60], [128, 173]]) glint(x, y, 6, ice)
  }

  if (kind === 'portal' || kind === 'timeStop') {
    const clock = kind === 'timeStop'
    for (let i = 0; i < 60; i++) {
      const a = i * Math.PI / 30
      if (clock ? i % 15 === 0 : i > 30 || Math.abs(i % 10 - 5) <= 2) continue
      const x = Math.cos(a), y = Math.sin(a) * projection, cy = cell * (.5 + groundOffset)
      const r = clock ? 111 : 106
      const inside = r - (i % 5 ? 3 : 7)
      line(128 + x * r, cy + y * r, 128 + x * inside, cy + y * inside, clock ? gold : ice, i % 5 ? 1 : 2)
    }
  }
  ctx.restore()
}
