import { propRadius } from '../generation/neighborhood.ts'
import { projection, type Level } from '../world.ts'
import { castX, castY, shadowInk } from './lighting.ts'
import { brushes } from './pixels.ts'

const heights = { lamp: 25, sign: 16, well: 16, stall: 22, fence: 9, cart: 14, yard: 9 }

export function paintPropGround(layer: () => OffscreenCanvasRenderingContext2D, level: Level,
  left: number, top: number, width: number, height: number, step: number) {
  const { origin, props } = level.terrain!.world!
  if (!props?.length) return
  const cx = origin.x - left, cy = Math.round(origin.y * projection) - top
  const { oval, box, line } = brushes(layer())
  const ash = level.race === 'demons'
  for (const block of props) {
    if (cx + block.left > width * step + 24 || cx + block.right < -24 ||
      cy + block.top > height * step + 16 || cy + block.bottom < -16) continue
    for (const prop of block.props) {
      const { kind } = prop
      const x = Math.round((cx + prop.x) / step), y = Math.round((cy + Math.round(prop.y * projection)) / step)
      const r = Math.max(1, Math.round(propRadius[kind] / step))
      const h = Math.round(heights[kind] / step)
      if (step <= 2) {
        oval(x, y, r + Math.ceil(2 / step), Math.ceil(r / 2 + 1 / step), ash ? '#622c4170' : '#9d623a78')
        for (let i = 0; i < 3; i++) {
          const dx = (i - 1) * r, dy = Math.round(r * (i === 1 ? .5 : .25))
          box(x + dx, y + dy, Math.ceil(2 / step), Math.ceil(1 / step), ash ? '#ee833e' : '#d6ac68')
        }
      }
      if (kind === 'lamp' || kind === 'sign') {
        line(x, y, x + castX(h), y + castY(h), shadowInk + '3b', Math.ceil(2 / step))
        oval(x + castX(h), y + castY(h), Math.ceil(r * .75), Math.ceil(r * .35), shadowInk + '44')
      } else oval(x + castX(h), y + castY(h), r, Math.ceil(r * .48), shadowInk + '55')
      oval(x, y, Math.ceil(r * .8), Math.ceil(r * .38), shadowInk + '66')
    }
  }
}
