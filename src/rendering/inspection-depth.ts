import type { TerrainDepth } from './atlas-depth.ts'
import type { MacroCamera } from './macro-unit.ts'
import { drawSprite, type Body, type Building, type Paint } from './inspection-sprites.ts'

// The atlas stores occlusion at native world resolution, even at eye scale.
// Combine it with foreground building pixels before magnifying the mask.
export function browsingDepth(ctx: CanvasRenderingContext2D) {
  const mask = new OffscreenCanvas(1, 1)
  const grid = mask.getContext('2d')!
  const layer = new OffscreenCanvas(1, 1)
  const actor = layer.getContext('2d')!

  function browse(view: MacroCamera, buildings: Building[], terrain: TerrainDepth) {
    const { width, height } = ctx.canvas
    const { zoom } = view
    const x = Math.floor(view.x), y = Math.floor(view.y)
    const w = Math.ceil(view.x + width / zoom) - x, h = Math.ceil(view.y + height / zoom) - y
    const native = { x, y, zoom: 1 }
    const left = (x - view.x) * zoom, top = (y - view.y) * zoom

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
      if (mask.width !== w || mask.height !== h) {
        mask.width = w
        mask.height = h
      }
      grid.clearRect(0, 0, w, h)
      if (path) {
        grid.translate(-x, -y)
        grid.fill(path, 'evenodd')
        grid.resetTransform()
      } else grid.fillRect(0, 0, w, h)
      grid.globalCompositeOperation = 'destination-out'
      for (const building of buildings) if (building.depth > body.depth) drawSprite(grid, building, native)
      grid.globalCompositeOperation = 'source-over'

      if (layer.width !== width || layer.height !== height) {
        layer.width = width
        layer.height = height
        actor.imageSmoothingEnabled = false
      }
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
