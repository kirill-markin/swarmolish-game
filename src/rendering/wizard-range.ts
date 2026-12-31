import { projection, type Point } from '../world.ts'
import { wizardRadius } from '../wizard.ts'
import type { AtlasView } from '../input/atlas.ts'
import type { TerrainDepth } from './atlas-depth.ts'

// Query only blocks touching the stroke. Terrain depth already excludes ground shadows.
function clipGround(ctx: CanvasRenderingContext2D, depth: TerrainDepth, x: number, y: number,
  left: number, top: number, zoom: number) {
  const block = 32
  const pad = 3 / zoom
  const reach = Math.hypot(block / 2, block / 2 / projection) + pad / projection
  const right = Math.min(left + ctx.canvas.width / zoom, x + wizardRadius + pad)
  const bottom = Math.min(top + ctx.canvas.height / zoom, y + wizardRadius * projection + pad)
  const clip = new Path2D()
  for (let b = Math.max(top, y - wizardRadius * projection - pad); b < bottom; b += block) {
    for (let a = Math.max(left, x - wizardRadius - pad); a < right; a += block) {
      const distance = Math.hypot(a + block / 2 - x, (b + block / 2 - y) / projection)
      if (Math.abs(distance - wizardRadius) > reach) continue
      const visible = depth(a, b, block, block, -Infinity)
      if (visible) clip.addPath(visible)
      else clip.rect(a, b, block, block)
    }
  }
  ctx.clip(clip, 'evenodd')
}

export function paintWizardRange(ctx: CanvasRenderingContext2D, wizard: Point, view: AtlasView, depth?: TerrainDepth) {
  const { width, height } = ctx.canvas
  const { zoom } = view
  const left = view.x - width / (2 * zoom), top = view.y - height / (2 * zoom)
  const x = wizard.x, y = wizard.y * projection
  // At world scale the actual circle fits inside the wizard icon.
  const radius = Math.max(wizardRadius, 32 / zoom)
  ctx.clearRect(0, 0, width, height)
  const distance = Math.hypot(x - view.x, (y - view.y) / projection)
  if (Math.abs(distance - radius) * zoom > Math.hypot(width / 2, height / (2 * projection)) + 6) return
  ctx.save()
  ctx.setTransform(zoom, 0, 0, zoom, -left * zoom, -top * zoom)
  if (depth) clipGround(ctx, depth, x, y, left, top, zoom)
  ctx.beginPath()
  ctx.ellipse(x, y, radius, radius * projection, 0, 0, 2 * Math.PI)
  ctx.lineCap = 'round'
  // Fit whole dashes around the 2:1 ellipse so the ends meet without a long dash.
  const perimeter = 4.84422 * radius
  const period = perimeter / Math.round(perimeter * zoom / 18)
  ctx.setLineDash([period * .56, period * .44])
  ctx.lineDashOffset = period * .28
  ctx.strokeStyle = '#241633b3'
  ctx.lineWidth = 4 / zoom
  ctx.stroke()
  ctx.strokeStyle = '#83fff2'
  ctx.lineWidth = 2 / zoom
  ctx.stroke()
  ctx.restore()
}
