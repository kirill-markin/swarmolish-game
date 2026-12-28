import { materialFor } from '../content/materials.ts'
import { battlefield, createKingdom, type Location } from '../generation/campaign.ts'
import humans from '../generated/humans.webp'
import demons from '../generated/demons.webp'
import type { PreviewFrame, PreviewImage, PreviewReply, PreviewRequest } from '../settlement-preview.ts'
import { fortMaterial, projection, siteMaterial, siteSpec } from '../world.ts'
import { field } from './field.ts'
import { ridgeX } from './landscape.ts'
import { approachRadius, paintPreviewFrame } from './preview-frame.ts'
import { previewCoverage, previewRoads, previewScale } from './preview-surroundings.ts'
import { gateHeight, rampartFrames, sideBase, wallBase, wallTile } from './rampart.ts'
import { landscapeY, sailTiles, siteFrames } from './sheet.ts'
import { shade, type Shadow } from './shadows.ts'
import { keepFrames } from './soldier.ts'

let world: ReturnType<typeof createKingdom>
const sheets = new Map<Location['race'], ImageBitmap>()
let local: { siteId: number, canvas: OffscreenCanvas, scale: number } | undefined

async function sheetFor(race: Location['race']) {
  const cached = sheets.get(race)
  if (cached) return cached
  const response = await fetch(race === 'humans' ? humans : demons)
  if (!response.ok) throw new Error('Scenery sprites returned HTTP ' + response.status)
  const sheet = await createImageBitmap(await response.blob())
  sheets.set(race, sheet)
  return sheet
}

function paintLocal(site: Location, sheet: ImageBitmap) {
  const level = battlefield(world, site)
  const scale = previewScale(level)
  const terrain = { ...level.terrain!, trail: previewRoads(world, site, level, scale) }
  const { canvas, landmarks, mountains } = field({ ...level, terrain }, approachRadius / scale)
  const ctx = canvas.getContext('2d')!
  const cx = canvas.width / 2, cy = canvas.height / 2
  const row = (y: number) => Math.round(y * projection)
  const sprites: { source: CanvasImageSource, u: number, v: number, w: number, h: number, x: number, y: number, depth: number }[] = []
  function add(source: CanvasImageSource, u: number, v: number, w: number, h: number, x: number, y: number, depth: number) {
    sprites.push({ source, u, v, w, h, x, y, depth })
  }
  function shadow(x: number, y: number, { u, v, width, height, left, top }: Shadow) {
    ctx.drawImage(sheet, u, v, width, height, cx + x - left, cy + y - top, width, height)
  }
  for (const { x, y, u, v, width, height, top } of landmarks) {
    if (mountains && u >= ridgeX) add(mountains, u - ridgeX, v, width, height, x - width / 2, y - top, y)
    else add(sheet, u, landscapeY + v, width, height, x - width / 2, y - top, y)
  }
  const { buildings, towers, fort } = level
  if (fort) {
    const wall = rampartFrames(materialFor(fortMaterial(fort, 'rampart')).art)
    const gate = rampartFrames(materialFor(fortMaterial(fort, 'gate')).art)
    for (const { x, y, vertical } of fort.walls) {
      const at = row(y)
      shadow(x, at, vertical ? shade.side : shade.wall)
      add(sheet, wall.u, wall.wall + Number(vertical) * wallTile, wallTile, wallTile,
        x - 32, at - 40, at + (vertical ? sideBase : wallBase))
    }
    const { x, y } = fort.gate
    const at = row(y)
    shadow(x, at, shade.gate)
    add(sheet, gate.u, gate.gate + gateHeight, wallTile, wallTile - gateHeight, x - 32, at + wallBase, at + wallBase)
    add(sheet, gate.u, gate.gate, wallTile, gateHeight, x - 32, at - 40, at + wallBase)
  }
  for (const [index, { x, y }] of [...buildings, ...towers].entries()) {
    const tower = index >= buildings.length
    const kind = tower ? towers[index - buildings.length].kind ?? 'bombard' : buildings[index].kind ?? 'keep'
    const { art } = materialFor(siteMaterial(level, index))
    const { u, v } = kind === 'keep' ? keepFrames(art) : siteFrames(kind, art)
    const at = row(y)
    const { radius } = siteSpec(level, index)
    shadow(x, at, kind === 'keep' ? shade.keep : kind === 'bombard' ? shade.tower
      : radius >= 30 ? shade.hall : radius >= 25 ? shade.outpost : shade.tower)
    add(sheet, u, v, 144, 152, x - 72, at - 115, at + 8)
    if (kind === 'mill' && level.race === 'humans') {
      const { u, v, size } = sailTiles
      add(sheet, u, v, size, size, x - size / 2, at - 44 - size / 2, at + 8)
    }
  }
  for (const { source, u, v, w, h, x, y } of sprites.sort((a, b) => a.depth - b.depth)) {
    ctx.drawImage(source, u, v, w, h, cx + x, cy + y, w, h)
  }
  feather(ctx, site, level, scale)
  return { siteId: site.id, canvas, scale }
}

function feather(ctx: OffscreenCanvasRenderingContext2D, site: Location, level: ReturnType<typeof battlefield>, scale: number) {
  const { width, height } = ctx.canvas
  const cover = previewCoverage(world, site, level, scale, width / 2, height / 2)
  const mask = new OffscreenCanvas(Math.ceil(2 * scale * width), Math.ceil(2 * scale * height))
  const brush = mask.getContext('2d')!
  const data = brush.createImageData(mask.width, mask.height)
  for (let j = 0; j < mask.height; j++) {
    const y = ((j + .5) / mask.height - .5) * height
    for (let i = 0; i < mask.width; i++) {
      const x = ((i + .5) / mask.width - .5) * width
      data.data[(j * mask.width + i) * 4 + 3] = 255 * cover({ x, y })
    }
  }
  brush.putImageData(data, 0, 0)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(mask, 0, 0, width, height)
}

async function paint({ site, area: requested }: PreviewFrame): Promise<PreviewImage> {
  const sheet = await sheetFor(site.race)
  if (local?.siteId !== site.id) local = paintLocal(site, sheet)
  const { canvas, area, scale } = paintPreviewFrame(world, requested, local.scale, sheet)
  const { width, height } = local.canvas
  const ratio = local.scale / scale
  const x = (site.x - area.left) / scale - width * ratio / 2
  const y = (site.y * projection - area.top) / scale - height * ratio / 2
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(local.canvas, x, y, width * ratio, height * ratio)
  return { image: canvas.transferToImageBitmap(), area, scale }
}

self.onmessage = ({ data }: MessageEvent<PreviewRequest>) => {
  if ('seed' in data) {
    world = createKingdom(data.seed, data.layout)
    return
  }
  void paint(data).then(result => self.postMessage(result satisfies PreviewReply, { transfer: [result.image] }),
    reason => self.postMessage({ error: reason instanceof Error ? reason.message : String(reason) } satisfies PreviewReply))
}
