import type { Race } from '../content/races.ts'
import { closeBatch } from './close-art.ts'
import { closeScale, fieldArt, unitFrames, unitFrame, sheetHeight, unitPageWidth, unitViews, type FieldArt } from './unit-sheet.ts'

const urls = import.meta.glob<string>('../generated/*-close.webp', { eager: true, import: 'default' })
const layouts = import.meta.glob<number[]>('../generated/*-close.json', { import: 'default' })
const idleMs = 2500
type Entry = {
  art: FieldArt, race: Race, row: number, last: number, failed?: number, pending?: AbortController,
  image?: ImageBitmap, texture?: WebGLTexture, rows: number, ready?: number,
  x: number, y: number, width: number, height: number, weight: number
}

// Two texels per body or shadow: atlas transform and visible bounds in local units.
const frameCount = unitFrames * unitViews * 2
async function load(entry: Entry, signal: AbortSignal) {
  const name = '../generated/' + entry.race + '-' + entry.art + '-close'
  const url = urls[name + '.webp']
  if (!url || !layouts[name + '.json']) throw new Error('Missing close-up art for ' + name)
  const [response, frames] = await Promise.all([fetch(url, { signal }), layouts[name + '.json']()])
  if (!response.ok) throw new Error('Cannot load ' + name + ': HTTP ' + response.status)
  if (frames.length !== frameCount * 6) throw new RangeError('Invalid close-up frame table ' + name)
  const image = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply' })
  if (signal.aborted) return image.close()
  const table = new Float32Array(frameCount * 8)
  for (let i = 0; i < frameCount; i++) {
    const [u, v, left, top, right, bottom] = frames.slice(i * 6, i * 6 + 6)
    table.set([(u - left) / closeScale, (v - top) / closeScale, image.width / closeScale, image.height / closeScale,
      left / closeScale, top / closeScale, right / closeScale, bottom / closeScale], i * 8)
  }
  return { image, table }
}

export function closeTextures(gl: WebGL2RenderingContext, program: WebGLProgram) {
  const entries = new Map<number, Entry>()
  const active: Entry[] = []
  const frames = gl.createTexture()
  const atlas = gl.TEXTURE3 + closeBatch
  gl.activeTexture(atlas)
  gl.bindTexture(gl.TEXTURE_2D, frames)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, frameCount * 2, fieldArt.length * 2)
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
  const fade = new Float32Array(2 * closeBatch)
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

  function visible(race: Race, art: FieldArt, time: number) {
    const row = fieldArt.indexOf(art) + (race === 'demons' ? fieldArt.length : 0)
    const entry = entries.get(row)
    if (entry) {
      entry.last = time
      return
    }
    const tile = unitFrame(art, 0, 0)
    entries.set(row, { art, race, row, last: time, rows: 0, x: 0, y: 0,
      width: tile.width * unitViews, height: sheetHeight(art), weight: 0 })
    if (timer === undefined) timer = window.setTimeout(expire, idleMs)
  }

  function request(entry: Entry) {
    const controller = new AbortController()
    entry.pending = controller
    void load(entry, controller.signal).then(result => {
      if (!result) return
      entry.image = result.image
      gl.activeTexture(atlas)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, entry.row, frameCount * 2, 1, gl.RGBA, gl.FLOAT, result.table)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.activeTexture(gl.TEXTURE0)
    }).catch(error => {
      if (controller.signal.aborted) return
      entry.failed = performance.now()
      console.warn('Close-up sprite unavailable', { race: entry.race, art: entry.art, error })
    }).finally(() => { entry.pending = undefined })
  }

  function upload(entry: Entry, image: ImageBitmap, time: number) {
    gl.activeTexture(atlas)
    if (!entry.texture) {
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
    if (!group.length) return
    units.fill(0)
    for (let i = 0; i < group.length; i++) {
      const entry = group[i]
      gl.activeTexture(gl.TEXTURE3 + i)
      gl.bindTexture(gl.TEXTURE_2D, entry.texture!)
      units[i] = 3 + i
      bounds[4 * i] = entry.x
      bounds[4 * i + 1] = entry.y
      bounds[4 * i + 2] = entry.width
      bounds[4 * i + 3] = entry.height
      fade[2 * i] = entry.weight
      fade[2 * i + 1] = entry.row
    }
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform1iv(pages, units)
    gl.uniform4fv(rect, bounds)
    gl.uniform2fv(weights, fade)
  }

  function prepare(time: number, density: number, sheets: readonly { starter: boolean }[]) {
    if (!entries.size && !active.length) return
    active.length = 0
    let busy = 0, uploaded = false
    for (const entry of entries.values()) {
      if (!entry.pending && !entry.image) continue
      // An unfinished sheet outside the viewport must not block a new one after a pan.
      if (time - entry.last > 250) {
        release(entry)
        continue
      }
      busy++
    }
    for (const entry of entries.values()) {
      if (entry.last !== time) continue
      if (entry.image && !uploaded) {
        upload(entry, entry.image, time)
        uploaded = true
      }
      if (entry.ready === undefined) {
        if (busy < 2 && !entry.pending && !entry.image && (entry.failed === undefined || time - entry.failed >= 10000)) {
          request(entry)
          busy++
        }
        continue
      }
      if (density <= 1) continue
      const page = Number(entry.race === 'demons')
      const starter = sheets[page].starter
      if (starter && entry.art !== 'worker') continue
      const tile = unitFrame(entry.art, 0, 0)
      entry.x = (page + 1) * unitPageWidth + (starter ? 0 : tile.u)
      entry.y = starter ? 0 : tile.v
      entry.weight = Math.min(1, (time - entry.ready) / 160)
      active.push(entry)
    }
    if (active.length <= closeBatch) bind(active)
  }

  // Split only at the next distinct sheet that won't fit. Reordering would
  // break translucent actors and their shadows at equal depth.
  const group: Entry[] = []
  function draw(data: Float32Array, start: number, end: number, batch: (from: number, to: number) => void) {
    group.length = 0
    for (let i = start; i < end; i += 8) {
      const x = data[i + 2], y = data[i + 3]
      if (x < unitPageWidth) continue
      const entry = active.find(e => x >= e.x && x < e.x + e.width && y >= e.y && y < e.y + e.height)
      if (!entry || group.includes(entry)) continue
      if (group.length === closeBatch) {
        bind(group)
        batch(start, i)
        start = i
        group.length = 0
      }
      group.push(entry)
    }
    if (group.length) bind(group)
    batch(start, end)
  }
  return { visible, prepare, get overflow() { return active.length > closeBatch }, draw }
}
