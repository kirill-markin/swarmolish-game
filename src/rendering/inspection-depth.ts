import type { TerrainDepth } from './atlas-depth.ts'
import type { MacroCamera } from './macro-unit.ts'
import { drawSprite, type Body, type Building, type Paint } from './inspection-sprites.ts'

export function browsingDepth(ctx: CanvasRenderingContext2D) {
  const mask = new OffscreenCanvas(1, 1)
  const grid = mask.getContext('2d')!
  const layer = new OffscreenCanvas(1, 1)
  const actor = layer.getContext('2d')!

  function browse(view: MacroCamera, visible: Building[], terrain: TerrainDepth) {
    const { width, height } = ctx.canvas
    const { zoom } = view
    const x = Math.floor(view.x), y = Math.floor(view.y)
    const w = Math.ceil(view.x + width / zoom) - x, h = Math.ceil(view.y + height / zoom) - y
    // Keep terrain queries in world pixels and resolve the mask at the finest visible prop scale.
    const scale = visible.reduce((max, b) => Math.max(max, b.scale), 1)
    const maskView = { x, y, zoom: scale }
    const left = (x - view.x) * zoom, top = (y - view.y) * zoom

    // Only the visible columns of a diagonal wall need separate depth samples.
    const buildings = visible.flatMap(b => {
      if (!b.slope) return [b]
      const columns: Building[] = []
      const end = Math.min(b.width, x + w - b.x)
      for (let i = Math.max(0, x - b.x); i < end; i++) {
        columns.push({ ...b, x: b.x + i, u: b.u + i, width: 1, depth: b.depth + b.slope * (i + .5 - b.width / 2) })
      }
      return columns
    }).sort((a, b) => a.depth - b.depth)
    for (const building of buildings) {
      const path = terrain(x, y, w, h, building.depth)
      if (path) {
        ctx.save()
        ctx.setTransform(zoom, 0, 0, zoom, -view.x * zoom, -view.y * zoom)
        ctx.clip(path, 'evenodd')
        ctx.resetTransform()
      }
      drawSprite(ctx, building, view)
      if (path) ctx.restore()
    }

    return (body: Body, paint: Paint) => {
      const path = terrain(x, y, w, h, body.depth)
      if (!path && !buildings.some(b => b.depth > body.depth)) return paint(ctx, view)
      if (mask.width !== w * scale || mask.height !== h * scale) {
        mask.width = w * scale
        mask.height = h * scale
        grid.imageSmoothingEnabled = false
      }
      grid.clearRect(0, 0, mask.width, mask.height)
      if (path) {
        grid.setTransform(scale, 0, 0, scale, -x * scale, -y * scale)
        grid.fill(path, 'evenodd')
        grid.resetTransform()
      } else grid.fillRect(0, 0, mask.width, mask.height)
      grid.globalCompositeOperation = 'destination-out'
      for (const building of buildings) if (building.depth > body.depth) drawSprite(grid, building, maskView)
      grid.globalCompositeOperation = 'source-over'

      if (layer.width !== width || layer.height !== height) {
        layer.width = width
        layer.height = height
        actor.imageSmoothingEnabled = false
      }
      if (body.art !== 'civilian') {
        actor.clearRect(0, 0, width, height)
        paint(actor, view)
        actor.globalCompositeOperation = 'destination-out'
        actor.drawImage(mask, left, top, w * zoom, h * zoom)
        actor.globalCompositeOperation = 'source-atop'
        actor.fillStyle = body.team === 0 ? 'rgba(61,237,255,.42)' : 'rgba(255,107,56,.42)'
        actor.fillRect(0, 0, width, height)
        ctx.globalAlpha = .52
        ctx.drawImage(layer, 0, 0)
        ctx.globalAlpha = 1
      }
      actor.globalCompositeOperation = 'source-over'
      actor.clearRect(0, 0, width, height)
      paint(actor, view)
      actor.globalCompositeOperation = 'destination-in'
      actor.drawImage(mask, left, top, w * zoom, h * zoom)
      actor.globalCompositeOperation = 'source-over'
      ctx.drawImage(layer, 0, 0)
    }
  }

  return { browse, clear() { layer.width = layer.height = mask.width = mask.height = 1 } }
}
