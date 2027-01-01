import { projection, type Point } from '../world.ts'
import { wizardRadius, wizardTargetRadius } from '../wizard.ts'
import type { PresenceCircle } from '../town-presence.ts'
import type { AtlasView } from '../input/atlas.ts'
import type { TerrainDepth } from './atlas-depth.ts'

// Query only blocks touching the stroke. Terrain depth already excludes ground shadows.
function clipGround(ctx: CanvasRenderingContext2D, depth: TerrainDepth, x: number, y: number,
  left: number, top: number, zoom: number, radius: number) {
  const block = 32
  const pad = 3 / zoom
  const reach = Math.hypot(block / 2, block / 2 / projection) + pad / projection
  const right = Math.min(left + ctx.canvas.width / zoom, x + radius + pad)
  const bottom = Math.min(top + ctx.canvas.height / zoom, y + radius * projection + pad)
  const clip = new Path2D()
  for (let b = Math.max(top, y - radius * projection - pad); b < bottom; b += block) {
    for (let a = Math.max(left, x - radius - pad); a < right; a += block) {
      const distance = Math.hypot(a + block / 2 - x, (b + block / 2 - y) / projection)
      if (Math.abs(distance - radius) > reach) continue
      const visible = depth(a, b, block, block, -Infinity)
      if (visible) clip.addPath(visible)
      else clip.rect(a, b, block, block)
    }
  }
  ctx.clip(clip, 'evenodd')
}

export function paintWizardRange(ctx: CanvasRenderingContext2D, wizard: Point, view: AtlasView, depth?: TerrainDepth, reach?: number,
  towns?: readonly PresenceCircle[]) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  if (towns) for (const town of towns) drawRange(ctx, town, view, depth, town.radius, '#ffda75')
  // At world scale the actual circle fits inside the wizard icon.
  drawRange(ctx, wizard, view, depth, Math.max(reach ?? wizardRadius, 32 / view.zoom), '#e6ceff')
}

function drawRange(ctx: CanvasRenderingContext2D, center: Point, view: AtlasView, depth: TerrainDepth | undefined, radius: number, color: string) {
  const { width, height } = ctx.canvas
  const { zoom } = view
  const left = view.x - width / (2 * zoom), top = view.y - height / (2 * zoom)
  const x = center.x, y = center.y * projection
  if (Math.abs(x - view.x) > radius + width / (2 * zoom) + 6 / zoom
    || Math.abs(y - view.y) > radius * projection + height / (2 * zoom) + 6 / zoom) return
  const distance = Math.hypot(x - view.x, (y - view.y) / projection)
  if (Math.abs(distance - radius) * zoom > Math.hypot(width / 2, height / (2 * projection)) + 6) return
  ctx.save()
  ctx.setTransform(zoom, 0, 0, zoom, -left * zoom, -top * zoom)
  if (depth) clipGround(ctx, depth, x, y, left, top, zoom, radius)
  ctx.beginPath()
  ctx.ellipse(x, y, radius, radius * projection, 0, 0, 2 * Math.PI)
  strokeRing(ctx, radius, zoom, color, 2)
  ctx.restore()
}

export function paintWizardTarget(ctx: CanvasRenderingContext2D, target: Point, view: AtlasView, depth?: TerrainDepth) {
  const { width, height } = ctx.canvas
  const { zoom } = view
  const x = target.x, y = target.y * projection
  const radius = wizardTargetRadius
  const rx = radius + 4 / zoom, ry = radius * projection + 4 / zoom
  if (Math.abs(x - view.x) > rx + width / (2 * zoom) || Math.abs(y - view.y) > ry + height / (2 * zoom)) return
  ctx.save()
  ctx.setTransform(zoom, 0, 0, zoom, width / 2 - view.x * zoom, height / 2 - view.y * zoom)
  const visible = depth?.(x - rx, y - ry, rx * 2, ry * 2, -Infinity)
  if (visible) ctx.clip(visible, 'evenodd')
  ctx.beginPath()
  ctx.ellipse(x, y, radius, radius * projection, 0, 0, 2 * Math.PI)
  ctx.fillStyle = '#ffdf6799'
  ctx.fill()
  strokeRing(ctx, radius, zoom, '#ffe478', 4)
  ctx.restore()
}

function strokeRing(ctx: CanvasRenderingContext2D, radius: number, zoom: number, color: string, width: number) {
  ctx.lineCap = 'round'
  // Fit whole dashes around the 2:1 ellipse so the ends meet without a long dash.
  const perimeter = 4.84422 * radius
  const period = perimeter / Math.max(1, Math.round(perimeter * zoom / (14 + 2 * width)))
  ctx.setLineDash([period * .56, period * .44])
  ctx.lineDashOffset = period * .28
  ctx.strokeStyle = '#392031d9'
  ctx.lineWidth = (width + 2) / zoom
  ctx.stroke()
  ctx.strokeStyle = color
  ctx.lineWidth = width / zoom
  ctx.stroke()
}
