import { projection } from '../world.ts'
import { gold, ink, light, type Brush } from './masonry.ts'
import { sailTiles } from './sheet.ts'

// The sails turn a quarter over one loop.
export function paintSails({ line, box, oval }: Brush, frame: number) {
  // Recover the horizontal foreshortening from the projected facade slope.
  const acrossScale = projection / Math.hypot(projection, .5)
  for (let arm = 0; arm < 4; arm++) {
    const angle = (arm + frame / sailTiles.frames) * Math.PI / 2 + 0.3
    const dx = Math.cos(angle), dy = Math.sin(angle)
    const at = (r: number, side: number): [number, number] => {
      const x = (r * dx - side * dy) * acrossScale
      return [x, r * dy + side * dx + x / 2]
    }
    for (let r = 10; r <= 35; r++) {
      for (let s = 1; s <= 9; s++) {
        const [x, y] = at(r, s)
        box(x - 1, y - 1, 3, 3, ink)
      }
    }
    for (let r = 11; r <= 34; r += 0.5) {
      for (let s = 1; s <= 8; s += 0.5) {
        const [x, y] = at(r, s)
        const lath = Math.floor(r) % 6 === 0 || s > 7
        box(x, y, 1, 1, lath ? '#a8683f' : s < 4 ? '#fff6d8' : '#ecd5ac')
      }
    }
    line(0, 0, ...at(37, 0), ink, 3)
    line(0, 0, ...at(36, 0), '#d58a46', 1)
  }
  oval(0, 0, 4, 4, ink)
  oval(0, 0, 3, 3, gold)
  box(-1, -2, 2, 1, light)
}
