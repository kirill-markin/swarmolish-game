import type { Race } from '../content/races.ts'
import type { View } from '../world.ts'
import type { SceneFrame } from './frame.ts'
import { wizardFrame } from './wizard-frame.ts'
import { fadeDetails } from './detail-fade.ts'
import { closeBatch, structurePage, wizardPage } from './close-art.ts'
import { detailRows, inspectStructures, type Structure, type Tile } from './close-architecture.ts'
import { closeScale, factionRows, unitFrames, unitFrame, sheetHeight, unitPageWidth, unitViews, type FieldArt, type UnitBand } from './unit-sheet.ts'

const urls = import.meta.glob<string>('../generated/*-close.webp.ts', { eager: true, import: 'default' })
const layouts = import.meta.glob<number[]>('../generated/*-close.json', { import: 'default' })
const idleMs = 2500
// Bound the cost of panning across many districts without limiting visible sheets.
const spareBytes = 32 * 1024 * 1024
type Unit = { art: FieldArt, race: Race, row: number, band: UnitBand } | { art: 'wizard', row: number }
type Entry = (Unit | Structure) & {
  last: number, failed?: number, pending?: AbortController,
  image?: ImageBitmap, texture?: WebGLTexture, rows: number, bytes: number, ready?: number, revealed?: number,
  x: number, y: number, width: number, height: number, weight: number
}

// Each address uses two texels: atlas transform and visible bounds in local units.
const frameCount = unitFrames * unitViews * 2
const wizardCount = wizardFrame.rows * wizardFrame.columns * 2
async function unitPage(entry: Unit, signal: AbortSignal) {
  const wizard = entry.art === 'wizard'
  const name = wizard ? '../generated/wizard-close' : '../generated/' + entry.race + '-' + entry.band.name
  const url = urls[name + '.webp.ts']
  if (!url || !layouts[name + '.json']) throw new Error('Missing close-up art for ' + name)
  const [response, frames] = await Promise.all([fetch(url, { signal }), layouts[name + '.json']()])
  if (frames.length !== (wizard ? wizardCount : entry.band.poses.length * entry.band.views * 2) * 6) throw new RangeError('Invalid close-up frame table ' + name)
  return { response, frames }
}

async function load(entry: Entry, signal: AbortSignal) {
  const { response, frames } = 'art' in entry ? await unitPage(entry, signal)
    : { response: await fetch(entry.url, { signal }), frames: entry.frames }
  if (!response.ok) throw new Error('Cannot load ' + response.url + ': HTTP ' + response.status)
  const count = frames.length / 6
  if (count > frameCount && !('art' in entry)) throw new RangeError('Too many frames in ' + response.url)
  const image = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply' })
  if (signal.aborted) return image.close()
  const table = new Float32Array(count * 8)
  const scale = 'art' in entry ? closeScale : entry.scale
  for (let i = 0; i < count; i++) {
    const [u, v, left, top, right, bottom] = frames.slice(i * 6, i * 6 + 6)
    table.set([(u - left) / scale, (v - top) / scale, image.width / scale, image.height / scale,
      left / scale, top / scale, right / scale, bottom / scale], i * 8)
  }
  return { image, table }
}

export function closeTextures(gl: WebGL2RenderingContext, program: WebGLProgram, canvas: HTMLCanvasElement) {
  const entries = new Map<number, Entry>()
  const active: Entry[] = []
  const troops: Entry[] = []
  const frames = gl.createTexture()
  const atlas = gl.TEXTURE3 + closeBatch
  gl.activeTexture(atlas)
  gl.bindTexture(gl.TEXTURE_2D, frames)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, Math.max(frameCount, wizardCount) * 2, detailRows + 1)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.uniform1i(gl.getUniformLocation(program, 'detailFrames'), 3 + closeBatch)
  gl.activeTexture(gl.TEXTURE0)
  const pageCount = gl.getUniformLocation(program, 'pageCount')
  const pages = gl.getUniformLocation(program, 'pages[0]')
  const rect = gl.getUniformLocation(program, 'detailRect[0]')
  const weights = gl.getUniformLocation(program, 'weights[0]')
  const units = new Int32Array(closeBatch)
  const bounds = new Float32Array(4 * closeBatch)
  const fade = new Float32Array(3 * closeBatch)
  let timer: number | undefined
  function release(entry: Entry) {
    entry.pending?.abort()
    entry.image?.close()
    if (entry.texture) gl.deleteTexture(entry.texture)
    entries.delete(entry.row)
  }

  function expire() {
    timer = undefined
    const now = performance.now()
    for (const entry of entries.values()) if (now - entry.last >= idleMs) release(entry)
    if (entries.size) timer = window.setTimeout(expire, idleMs)
  }

  function touch(row: number, time: number) {
    const entry = entries.get(row)
    if (entry) entry.last = time
    else if (timer === undefined) timer = window.setTimeout(expire, idleMs)
    return !!entry
  }

  const viewport = { left: 0, top: 0, right: 0, bottom: 0 }
  function begin(view: View, screen: View) {
    viewport.left = view.cx - screen.cx
    viewport.top = view.cy - screen.cy
    viewport.right = viewport.left + screen.w
    viewport.bottom = viewport.top + screen.h
  }

  function visible(race: Race, art: FieldArt, band: UnitBand, time: number, x: number, y: number, width: number, height: number) {
    if (x + width <= viewport.left || x >= viewport.right || y + height <= viewport.top || y >= viewport.bottom) return
    const row = band.row + (race === 'demons' ? factionRows : 0)
    if (touch(row, time)) return
    const tile = unitFrame(art, 0, 0)
    entries.set(row, { art, race, row, band, last: time, rows: 0, bytes: 0, x: 0, y: 0,
      width: tile.width * band.views, height: sheetHeight(art), weight: 0 })
  }

  function wizard(time: number) {
    if (touch(detailRows, time)) return
    const { width, height, columns, rows, shadowRows } = wizardFrame
    entries.set(detailRows, { art: 'wizard', row: detailRows, last: time, rows: 0, bytes: 0,
      x: wizardPage * unitPageWidth, y: 0, width: width * columns, height: rows * (height + shadowRows), weight: 0 })
  }

  const visiblePages = new Set<number>()
  function structure(page: Structure, time: number) {
    visiblePages.add(page.row)
    preparePage(page, time)
    return entries.get(page.row)!.ready !== undefined
  }

  function preparePage(page: Structure, time: number) {
    if (touch(page.row, time)) return
    entries.set(page.row, { ...page, last: time, rows: 0, bytes: 0, x: (structurePage + page.row) * unitPageWidth, y: 0,
      width: unitPageWidth, height: unitPageWidth * frameCount, weight: 0 })
  }

  function request(entry: Entry) {
    const controller = new AbortController()
    entry.failed = undefined
    entry.pending = controller
    void load(entry, controller.signal).then(result => {
      if (!result) return
      entry.image = result.image
      gl.activeTexture(atlas)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, entry.row, result.table.length / 4, 1, gl.RGBA, gl.FLOAT, result.table)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.activeTexture(gl.TEXTURE0)
    }).catch(error => {
      if (controller.signal.aborted) return
      entry.failed = performance.now()
      console.warn('Close-up sprite unavailable', { row: entry.row, error })
    }).finally(() => { entry.pending = undefined })
  }

  function upload(entry: Entry, image: ImageBitmap, time: number) {
    gl.activeTexture(atlas)
    if (!entry.texture) {
      entry.bytes = image.width * image.height * 4
      entry.texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, entry.texture)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, image.width, image.height)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    } else gl.bindTexture(gl.TEXTURE_2D, entry.texture)
    const rows = Math.min(256, image.height - entry.rows)
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, entry.rows)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, entry.rows, image.width, rows, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
    gl.bindTexture(gl.TEXTURE_2D, frames)
    gl.activeTexture(gl.TEXTURE0)
    entry.rows += rows
    if (entry.rows === image.height) {
      image.close()
      entry.image = undefined
      entry.ready = time
    }
  }

  function bind(group: Entry[]) {
    gl.uniform1i(pageCount, group.length)
    units.fill(0)
    if (!group.length) return gl.uniform1iv(pages, units)
    for (let i = 0; i < group.length; i++) {
      const entry = group[i]
      gl.activeTexture(gl.TEXTURE3 + i)
      gl.bindTexture(gl.TEXTURE_2D, entry.texture!)
      units[i] = 3 + i
      bounds[4 * i] = entry.x
      bounds[4 * i + 1] = entry.y
      bounds[4 * i + 2] = entry.width
      bounds[4 * i + 3] = entry.height
      fade[3 * i] = entry.weight
      fade[3 * i + 1] = entry.row
      fade[3 * i + 2] = 'art' in entry ? entry.art === 'wizard' ? wizardFrame.rows : entry.band.poses.length : 0
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform1iv(pages, units)
    gl.uniform4fv(rect, bounds)
    gl.uniform3fv(weights, fade)
  }

  // Composite UI crops on the camera plane independently of the battle grid.
  const icons: { element: HTMLImageElement, tile: Tile }[] = []
  function clearIcons(keep: number) {
    while (icons.length > keep) icons.pop()!.element.remove()
  }

  function prepare(time: number, density: number, sheets: readonly { starter: boolean }[], frame: SceneFrame | undefined, terrainDensity: number, overlaysOnly: boolean) {
    visiblePages.clear()
    let waiting = terrainDensity < density
    let structures: ReturnType<typeof inspectStructures> | undefined
    let used = 0
    if (frame) {
      const { upload } = frame
      function label(tile: Tile, i: number) {
        const { page, index, left, top, right, bottom } = tile
        const size = upload[i + 4]
        if (!canvas.parentElement) return
        const scale = size / (upload[i + 6] * page.scale)
        const x = upload[i] + left * scale * page.scale
        const y = upload[i + 1] + top * scale * page.scale
        let icon = icons[used]
        if (icon?.tile !== tile) {
          const element = icon?.element ?? new Image()
          if (icon?.tile.page.url !== page.url) {
            element.alt = ''
            element.hidden = true
            element.onerror = () => console.warn('Cannot load combat icons', { url: page.url })
            element.src = page.url
          }
          const u = page.frames[6 * index], v = page.frames[6 * index + 1]
          element.style.cssText = `position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;
            width:${(right - left) * page.scale}px;height:${(bottom - top) * page.scale}px;
            object-fit:none;object-position:-${u}px -${v}px`
          if (!icon) canvas.after(element)
          icon = icons[used] = { element, tile }
        }
        used++
        // Keep the resident sprite until the browser has the sheet. UI crops need no GPU upload.
        const { element } = icon
        if (element.hidden) {
          if (!element.complete || !element.naturalWidth) return
          element.hidden = false
        }
        element.style.transform = `translate(${x}px,${y}px) scale(${scale})`
        upload[i + 4] = 0
      }
      // Short flashes can finish before the first upload. Warm those pages
      // at inspection zoom without spending texture slots until they appear.
      structures = inspectStructures(frame, viewport, time, structure, label, overlaysOnly, density)
      waiting ||= structures.indexing
      for (const page of structures.warm) preparePage(page, time)
    }
    clearIcons(used)
    if (!entries.size && !active.length) return
    active.length = troops.length = 0
    let busy = 0, uploaded = false, idle = 0
    for (const entry of entries.values()) {
      // An unfinished sheet outside the viewport must not block a new one after a pan.
      if (entry.pending || entry.image) {
        if (!frame || time - entry.last > 250) {
          release(entry)
          continue
        }
        busy++
      }
      if (entry.last !== time) idle += entry.bytes
    }
    if (idle > spareBytes) {
      const stale = Array.from(entries.values()).filter(e => e.last !== time && e.bytes).sort((a, b) => a.last - b.last)
      for (const entry of stale) {
        if (entry.image) busy--
        release(entry)
        idle -= entry.bytes
        if (idle <= spareBytes) break
      }
    }
    function advance(entry: Entry) {
      if (entry.image && !uploaded) {
        upload(entry, entry.image, time)
        uploaded = true
      }
      if (entry.ready === undefined && busy < 2 && !entry.pending && !entry.image && (entry.failed === undefined || time - entry.failed >= 10000)) {
        request(entry)
        busy++
      }
    }
    for (const entry of entries.values()) {
      if (!frame || entry.last !== time) continue
      if (!('art' in entry) && !visiblePages.has(entry.row)) continue
      advance(entry)
      if (density <= 1 && ('art' in entry || !entry.magic)) continue
      const starter = 'race' in entry && sheets[Number(entry.race === 'demons')].starter
      if (starter && 'art' in entry && entry.art !== 'worker') continue
      if (entry.ready === undefined) {
        waiting ||= entry.failed === undefined && ('art' in entry || !entry.magic)
        continue
      }
      if ('art' in entry && entry.art === 'wizard') troops.push(entry)
      else if ('art' in entry) {
        const page = Number(entry.race === 'demons')
        const tile = unitFrame(entry.art, 0, 0)
        entry.x = (page + 1) * unitPageWidth + (starter ? 0 : tile.u + tile.width * entry.band.first)
        entry.y = starter ? 0 : tile.v
        troops.push(entry)
      }
      active.push(entry)
    }
    // Warm short-lived effects with spare capacity so they can appear immediately.
    if (structures) for (const page of structures.warm) {
      const entry = entries.get(page.row)!
      if (!visiblePages.has(page.row) && (!structures.indexing || entry.image)) advance(entry)
      entry.revealed = entry.ready
    }
    fadeDetails(active, time, waiting)
    // An impact can finish during a terrain fade. Swap its complete texture at once.
    for (const entry of active) if (!('art' in entry) && entry.magic) entry.weight = 1
    if (active.length <= closeBatch) bind(active)
  }

  // Split only at the next distinct sheet that won't fit. Reordering would
  // break translucent actors and their shadows at equal depth.
  const group: Entry[] = []
  function draw(data: Float32Array, start: number, end: number, batch: (from: number, to: number) => void) {
    if (start === end) return
    group.length = 0
    for (let i = start; i < end; i += 8) {
      const x = data[i + 2], y = data[i + 3]
      if (x < unitPageWidth) continue
      const entry = x >= structurePage * unitPageWidth ? entries.get(Math.floor(x / unitPageWidth) - structurePage)
        : troops.find(e => x >= e.x && x < e.x + e.width && y >= e.y && y < e.y + e.height)
      if (!entry?.weight || group.includes(entry)) continue
      if (group.length === closeBatch) {
        bind(group)
        batch(start, i)
        start = i
        group.length = 0
      }
      group.push(entry)
    }
    bind(group)
    batch(start, end)
  }
  return { begin, visible, wizard, prepare, clearIcons, get overflow() { return active.length > closeBatch }, draw }
}
