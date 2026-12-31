import { pixels } from '../src/rendering/pixels.ts'
import { wizardFrame } from '../src/rendering/wizard-frame.ts'

// North through east to south. Cut the forearm from the follow-through drawing
// and hinge it at the standing sleeve. Coordinates are in battle pixels.
const arms = [
  // Arm crop, pivot height, standing elbow, release angle, resting hand mask.
  [[29, 47, 49, 64], 57, 50, 58, 24, [26, 42, 48, 42, 48, 53, 46, 61, 26, 61]],
  [[80, 52, 103, 65], 58, 76, 64, -24, [81, 52, 96, 52, 96, 73, 80, 73, 79, 68, 81, 64]],
  [[80, 47, 101, 63], 56, 72, 62, -18, [76, 46, 96, 46, 96, 64, 78, 64, 75, 58]],
  [[79, 52, 104, 65], 58, 73, 64, -12, [79, 53, 95, 53, 95, 73, 78, 73, 75, 69, 78, 64]],
  [[80, 51, 104, 69], 62, 72, 61, 18, [76, 50, 95, 50, 95, 70, 74, 70, 74, 62]],
  [[80, 53, 102, 66], 59, 74, 63, 10, [79, 55, 95, 55, 95, 73, 77, 73, 75, 65]],
  [[80, 53, 106, 68], 60, 73, 61, 16, [79, 51, 95, 51, 95, 66, 75, 66, 74, 61]],
  [[80, 53, 102, 65], 59, 76, 65, 23, [84, 55, 96, 55, 96, 72, 81, 72, 78, 70, 77, 66]],
  [[77, 56, 100, 69], 62, 77, 65, 34, [88, 55, 96, 55, 96, 68, 85, 68, 82, 70, 79, 70, 78, 64]],
] as const

export function bakeCasts(sheet: OffscreenCanvas, scale: number) {
  const w = wizardFrame.width * scale, h = wizardFrame.height * scale
  const body = pixels(w, h), arm = pixels(w, h)
  const target = sheet.getContext('2d')!
  for (const [view, [[l, t, r, b], sy, x, y, angle, cut]] of arms.entries()) {
    const left = view * w
    const ctx = body.ctx
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(sheet, left, 0, w, h, 0, 0, w, h)
    ctx.save()
    ctx.scale(scale, scale)
    ctx.beginPath()
    for (let i = 0; i < cut.length; i += 2) ctx.lineTo(cut[i], cut[i + 1])
    ctx.clip()
    ctx.clearRect(0, 0, w, h)
    // In the two front views the hand covers the inside of the cape.
    if (view >= 7) {
      ctx.fillStyle = '#141322'
      ctx.beginPath()
      ctx.ellipse(79, 66, view === 8 ? 7 : 3, 6, 0, 0, 2 * Math.PI)
      ctx.fill()
    }
    ctx.restore()

    arm.ctx.clearRect(0, 0, w, h)
    const sx = view === 0 ? r : l
    const width = (r - l) * scale, height = (b - t) * scale
    arm.ctx.drawImage(sheet, left + l * scale, 11 * h + t * scale, width, height,
      l * scale, t * scale, width, height)
    for (const [row, lift] of [[3, 26], [10, 15], [4, 0], [11, 9]]) {
      target.clearRect(left, row * h, w, h)
      target.drawImage(body.canvas, left, row * h)
      target.save()
      target.translate(left + x * scale, row * h + y * scale)
      target.rotate((angle + (view === 0 ? lift : -lift)) * Math.PI / 180)
      target.drawImage(arm.canvas, -sx * scale, -sy * scale)
      target.restore()
    }
  }
}
