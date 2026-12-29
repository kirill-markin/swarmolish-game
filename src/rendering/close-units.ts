import { inspectionFade, prepareZoom } from './atlas-tiles.ts'
import type { Body, CloseSprite } from './inspection-sprites.ts'
import { directions } from '../facing.ts'
import type { Race } from '../content/races.ts'
import { closeScale, unitFrames, unitFrame, sheetHeight, unitPageWidth, unitViews, type FieldArt } from './unit-sheet.ts'

const urls = import.meta.glob<string>('../generated/*-close.webp', { eager: true, import: 'default' })
const layouts = import.meta.glob<number[]>('../generated/*-close.json', { eager: true, import: 'default' })
type Entry = { controller: AbortController, art: FieldArt, race: Race, last: number, image?: ImageBitmap, weight: number, failed?: number }
const pages: Entry[] = []
const capacity = 4

async function load(entry: Entry) {
  const name = entry.race + '-' + entry.art + '-close.webp'
  const url = urls['../generated/' + name]
  if (!url) throw new Error('Missing close-up art for ' + name)
  const response = await fetch(url, { signal: entry.controller.signal })
  if (!response.ok) throw new Error('Cannot load ' + name + ': HTTP ' + response.status)
  const bitmap = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply' })
  if (pages.includes(entry)) entry.image = bitmap
  else bitmap.close()
}

// Keep a working set of complete poses. Never evict a page used in the previous
// frame to make room for a fifth type in a mixed crowd.
export function closeUnit(race: Race, art: FieldArt, time: number) {
  const page = pages.find(item => item.race === race && item.art === art)
  if (page) {
    if (page.failed === undefined || time - page.failed < 10000) {
      page.last = time
      return page
    }
    pages.splice(pages.indexOf(page), 1)
  }
  if (pages.length === capacity) {
    const oldest = pages.reduce((a, b) => a.last < b.last ? a : b)
    if (time - oldest.last < 500) return
    oldest.controller.abort()
    oldest.image?.close()
    pages.splice(pages.indexOf(oldest), 1)
  }
  const entry: Entry = { controller: new AbortController(), race, art, last: time, weight: 0 }
  pages.push(entry)
  void load(entry).catch(error => {
    if (entry.controller.signal.aborted) return
    entry.failed = performance.now()
    console.warn('Close-up sprite unavailable', { race, art, error })
  })
  return entry
}

export function closeSprite({ race, art, frame, direction, sprite }: Body, refine?: (image: ImageBitmap) => number): CloseSprite | undefined {
  const entry = pages.find(item => item.race === race && item.art === art)
  if (!entry?.image) return
  const { image } = entry
  // Frozen canvases can blend a decoded page without waiting for a WebGL upload.
  const weight = refine ? Math.max(entry.weight, refine(image)) : entry.weight
  if (!weight) return
  const frames = layouts['../generated/' + race + '-' + art + '-close.json']
  const view = Math.round(direction * unitViews / directions) % unitViews
  const index = (frame * unitViews + view) * 6
  const [u, v, left, top, right, bottom] = frames.slice(index, index + 6)
  return { image, weight, u, v, width: right - left, height: bottom - top, scale: closeScale,
    x: sprite.x + left / closeScale, y: sprite.y + top / closeScale }
}

export function releaseClose(keep?: { visible: readonly Body[], time: number }) {
  for (const entry of [...pages]) {
    if (keep?.visible.some(body => body.race === entry.race && body.art === entry.art)) {
      entry.last = keep.time
      continue
    }
    pages.splice(pages.indexOf(entry), 1)
    entry.controller.abort()
    entry.image?.close()
  }
}

type Slot = { entry: Entry, texture: WebGLTexture, rows: number, ready?: number }

// Two texels per body or shadow: atlas transform and visible bounds in local units.
const frameCount = unitFrames * unitViews * 2
function frameTable(entry: Entry, image: ImageBitmap) {
  const key = '../generated/' + entry.race + '-' + entry.art + '-close.json'
  const frames = layouts[key]
  if (frames?.length !== frameCount * 6) throw new RangeError('Invalid close-up frame table ' + key)
  const table = new Float32Array(frameCount * 8)
  for (let i = 0; i < frameCount; i++) {
    const [u, v, left, top, right, bottom] = frames.slice(i * 6, i * 6 + 6)
    table.set([(u - left) / closeScale, (v - top) / closeScale, image.width / closeScale, image.height / closeScale,
      left / closeScale, top / closeScale, right / closeScale, bottom / closeScale], i * 8)
  }
  return table
}

export function closeTextures(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const slots = new Map<number, Slot>()
  const frames = gl.createTexture()
  gl.activeTexture(gl.TEXTURE3 + capacity)
  gl.bindTexture(gl.TEXTURE_2D, frames)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, frameCount * 2, capacity)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.uniform1i(gl.getUniformLocation(program, 'detailFrames'), 3 + capacity)
  gl.activeTexture(gl.TEXTURE0)
  const rect = gl.getUniformLocation(program, 'detailRect[0]')
  const weights = gl.getUniformLocation(program, 'weights')
  const bounds = new Float32Array(4 * capacity)
  const fade = new Float32Array(capacity)
  return (time: number, zoom: number, starter: readonly boolean[]) => {
    let uploaded = false
    for (let i = 0; i < capacity; i++) {
      const offset = i * 4
      fade[i] = 0
      const slot = slots.get(i)
      if (!slot) continue
      const { entry, texture } = slot
      entry.weight = 0
      if (!pages.includes(entry) || time - entry.last > 2500) {
        gl.uniform1i(gl.getUniformLocation(program, 'detail' + i), 0)
        gl.deleteTexture(texture)
        slots.delete(i)
        if (pages.includes(entry)) {
          entry.image?.close()
          pages.splice(pages.indexOf(entry), 1)
        }
        continue
      }
      const image = entry.image!
      if (slot.rows < image.height && !uploaded && zoom > prepareZoom && time - entry.last < 500) {
        gl.activeTexture(gl.TEXTURE3 + i)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        const rows = Math.min(256, image.height - slot.rows)
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, slot.rows)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, slot.rows, image.width, rows, gl.RGBA, gl.UNSIGNED_BYTE, image)
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
        slot.rows += rows
        uploaded = true
        if (slot.rows === image.height) slot.ready = time
      }
      if (slot.ready === undefined) continue
      const tile = unitFrame(entry.art, 0, 0)
      const page = Number(entry.race === 'demons')
      if (starter[page] && entry.art !== 'worker') continue
      bounds[offset] = (page + 1) * unitPageWidth + (starter[page] ? 0 : tile.u)
      bounds[offset + 1] = starter[page] ? 0 : tile.v
      bounds[offset + 2] = tile.width * unitViews
      bounds[offset + 3] = sheetHeight(entry.art)
      entry.weight = fade[i] = Math.max(0, Math.min(1, (time - slot.ready) / 160, inspectionFade(zoom)))
    }
    if (!uploaded && zoom > prepareZoom) {
      const entry = pages.find(p => p.image && time - p.last < 500 && ![...slots.values()].some(slot => slot.entry === p))
      if (entry) {
        let i = 0
        while (slots.has(i)) i++
        const table = frameTable(entry, entry.image!)
        gl.activeTexture(gl.TEXTURE3 + capacity)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, i, frameCount * 2, 1, gl.RGBA, gl.FLOAT, table)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
        const texture = gl.createTexture()
        gl.activeTexture(gl.TEXTURE3 + i)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, entry.image!.width, entry.image!.height)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
        gl.uniform1i(gl.getUniformLocation(program, 'detail' + i), 3 + i)
        slots.set(i, { entry, texture, rows: 0 })
      }
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform4fv(rect, bounds)
    gl.uniform4fv(weights, fade)
  }
}
