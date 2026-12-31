import { pixels } from '../src/rendering/pixels.ts'
import { wizardFrame } from '../src/rendering/wizard-frame.ts'

// North through east to south, in battle pixels. The two robe outlines follow
// the gold trim of the drawn windup and release, above the standing boots.
const views = [
  { offset: [0, -1], grip: [43, 55], ankles: [[59, 86], [70, 86]],
    boots: [52, 88, 54, 86, 64, 86, 66, 86, 75, 86, 78, 87],
    windup: [50, 85, 56, 86, 61, 87, 65, 86, 71, 87, 77, 85, 84, 82],
    release: [50, 85, 56, 87, 61, 88, 65, 87, 71, 88, 77, 86, 84, 82] },
  { offset: [-1, -1], grip: [87, 58], ankles: [[58, 86], [71, 87]],
    boots: [50, 88, 52, 86, 60, 86, 65, 88, 71, 86, 75, 86, 79, 87, 82, 88],
    windup: [48, 86, 54, 86, 61, 88, 65, 90, 71, 88, 76, 85, 83, 82, 86, 80],
    release: [48, 85, 54, 86, 61, 88, 65, 89, 71, 87, 76, 85, 83, 81, 86, 80] },
  { offset: [-1, 1], grip: [87, 54], ankles: [[53, 86], [65, 88]],
    boots: [47, 87, 49, 85, 54, 86, 59, 88, 64, 88, 69, 87, 74, 87, 77, 88],
    windup: [48, 84, 51, 84, 54, 83, 57, 84, 64, 87, 70, 86, 74, 83, 81, 80, 87, 77],
    release: [47, 83, 49, 83, 52, 82, 56, 83, 63, 87, 67, 86, 71, 83, 77, 81, 82, 78] },
  { offset: [0, 0], grip: [88, 57], ankles: [[57, 85], [68, 87]],
    boots: [50, 87, 52, 85, 57, 85, 63, 87, 68, 87, 73, 86, 78, 86, 81, 87],
    windup: [50, 85, 57, 85, 65, 87, 70, 86, 77, 82, 84, 80],
    release: [48, 84, 51, 84, 56, 86, 63, 86, 68, 85, 74, 82, 80, 81, 85, 80] },
  { offset: [-1, 0], grip: [86, 58], ankles: [[57, 86], [71, 82]],
    boots: [50, 88, 52, 86, 59, 86, 64, 87, 68, 83, 73, 81, 77, 82, 80, 83],
    windup: [49, 84, 54, 84, 60, 86, 66, 87, 73, 86, 79, 82, 84, 80],
    release: [46, 83, 49, 82, 52, 82, 58, 85, 65, 87, 71, 86, 73, 84, 79, 82, 84, 80] },
  { offset: [-1, 0], grip: [87, 58], ankles: [[58, 86], [73, 84]],
    boots: [52, 88, 54, 86, 59, 86, 65, 87, 70, 85, 74, 83, 78, 84, 81, 85],
    windup: [47, 82, 51, 81, 60, 85, 64, 86, 69, 86, 72, 84, 77, 82, 81, 79, 85, 77],
    release: [46, 83, 49, 81, 51, 82, 57, 84, 63, 87, 69, 87, 73, 84, 78, 82, 83, 79, 85, 79] },
  { offset: [-1, -1], grip: [90, 59], ankles: [[56, 84], [71, 81]],
    boots: [50, 86, 52, 84, 59, 84, 64, 85, 68, 81, 74, 79, 80, 81, 83, 82],
    windup: [49, 81, 51, 82, 55, 85, 61, 87, 69, 87, 71, 84, 77, 83, 82, 81, 85, 79],
    release: [47, 82, 50, 82, 56, 85, 62, 87, 67, 87, 69, 85, 73, 85, 80, 82, 84, 81] },
  { offset: [0, 0], grip: [87, 58], ankles: [[58, 86], [70, 85]],
    boots: [51, 88, 53, 86, 62, 86, 65, 87, 70, 85, 74, 84, 79, 85, 82, 86],
    windup: [49, 82, 52, 83, 57, 86, 62, 87, 66, 87, 68, 85, 73, 84, 78, 81, 82, 79, 85, 79],
    release: [45, 83, 48, 81, 50, 81, 54, 81, 60, 84, 65, 87, 70, 86, 74, 85, 81, 81, 84, 81] },
  { offset: [0, 0], grip: [86, 60], ankles: [[59, 86], [70, 86]],
    boots: [51, 88, 53, 86, 61, 86, 66, 87, 74, 86, 77, 87],
    windup: [48, 84, 51, 84, 56, 86, 65, 88, 66, 86, 72, 86, 80, 83, 85, 82],
    release: [49, 84, 53, 84, 59, 86, 65, 88, 68, 87, 72, 86, 77, 85, 83, 83] },
] as const

// Output row, drawing, lean, vertical offset and wrist follow-through.
const gestures = [
  [3, 10, -1, 0, 0], [10, 10, -2, -1, 0], [5, 11, 0, -1, -19],
  [4, 11, 2, 0, 0], [11, 11, 1, 1, 7], [12, 11, 0, 0, -12],
] as const

function trace(ctx: OffscreenCanvasRenderingContext2D, edge: readonly number[]) {
  for (let i = 0; i < edge.length; i += 2) ctx.lineTo(edge[i], edge[i + 1])
}

export function bakeCasts(sheet: OffscreenCanvas, scale: number) {
  const { width, height } = wizardFrame
  const w = width * scale, h = height * scale
  const source = pixels(w, 2 * h), body = pixels(w, h), stance = pixels(w, h)
  const target = sheet.getContext('2d')!
  const radians = Math.PI / 180
  for (const [view, { offset, grip, ankles, boots, windup, release }] of views.entries()) {
    const left = view * w
    source.ctx.clearRect(0, 0, w, 2 * h)
    source.ctx.drawImage(sheet, left, 10 * h, w, 2 * h, 0, 0, w, 2 * h)
    const feet = stance.ctx
    feet.clearRect(0, 0, w, h)
    feet.save()
    feet.scale(scale, scale)
    // A raised hem exposes the tops of the boots.
    for (const [x, y] of ankles) {
      feet.fillStyle = '#160f20'
      feet.beginPath()
      feet.ellipse(x, y - 4, 3.8, 7, 0, 0, Math.PI * 2)
      feet.fill()
      feet.fillStyle = '#492c27'
      feet.beginPath()
      feet.ellipse(x, y - 3, 2.7, 6, 0, 0, Math.PI * 2)
      feet.fill()
    }
    feet.beginPath()
    feet.moveTo(0, 98)
    trace(feet, boots)
    feet.lineTo(width, 99)
    feet.lineTo(width, height)
    feet.lineTo(0, height)
    feet.clip()
    feet.drawImage(sheet, left, 0, w, h, 0, 0, width, height)
    feet.restore()

    for (const [row, drawing, lean, rise, flick] of gestures) {
      const hem = drawing === 10 ? windup : release
      const top = (drawing - 10) * h
      const ctx = body.ctx
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(source.canvas, 0, top, w, h, 0, 0, w, h)
      ctx.save()
      ctx.scale(scale, scale)
      if (flick) {
        const [x, y] = grip
        const start = view === 0 ? 24 : x - 2
        const span = view === 0 ? x + 2 - start : 112 - start
        ctx.save()
        ctx.clearRect(view === 0 ? start : x + 1, y - 9, span - 3, 12)
        ctx.translate(x, y)
        ctx.rotate((view === 0 ? -flick : flick) * radians)
        ctx.drawImage(source.canvas, start * scale, top + (y - 9) * scale, span * scale, 12 * scale, start - x, -9, span, 12)
        ctx.restore()
      }
      ctx.globalCompositeOperation = 'source-atop'
      ctx.strokeStyle = '#160f20'
      ctx.lineWidth = 2
      ctx.lineJoin = 'round'
      ctx.beginPath()
      trace(ctx, hem)
      ctx.stroke()
      ctx.restore()

      target.save()
      target.translate(left, row * h)
      target.clearRect(0, 0, w, h)
      target.drawImage(stance.canvas, 0, 0)
      target.scale(scale, scale)
      target.translate(64, 80 + rise)
      target.rotate(lean * Math.sin(view * Math.PI / (views.length - 1)) * radians)
      target.translate(offset[0] - 64, offset[1] - 80)
      target.beginPath()
      target.moveTo(0, 0)
      target.lineTo(0, 85)
      trace(target, hem)
      target.lineTo(width, 72)
      target.lineTo(width, 0)
      target.clip()
      target.drawImage(body.canvas, 0, 0, width, height)
      target.restore()
    }
  }
}
