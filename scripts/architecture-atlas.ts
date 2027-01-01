import { writeFile } from 'node:fs/promises'
import type { Race } from '../src/content/races.ts'
import { bottomRows, supportRows } from '../src/rendering/contact.ts'
import { propKinds, propWidth, propHeight, propTop, propSupport } from '../src/rendering/prop-layout.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { closeScale } from '../src/rendering/unit-sheet.ts'
import { architecture, type ArchitectureFrame } from './architecture.ts'
import type { artwork } from './art.ts'
import { contactProfile } from './contact-profile.ts'
import { packCells } from './pack-close.ts'

// Limit the blended colors introduced by downsampling. Even a nearly transparent
// edge would otherwise write depth and tint troops outside the silhouette.
function stamp(ctx: OffscreenCanvasRenderingContext2D, { u, v, canvas, translucent }: ArchitectureFrame) {
  const width = canvas.width / closeScale, height = canvas.height / closeScale
  ctx.drawImage(canvas, u, v, width, height)
  const tile = ctx.getImageData(u, v, width, height)
  const rgba = tile.data
  for (let i = 0; i < rgba.length; i += 4) {
    // Keep dust clouds and the cast shadow under rubble.
    if (!translucent) rgba[i + 3] = rgba[i + 3] >= 128 ? 255 : 0
    for (let c = i; c < i + 3; c++) rgba[c] = Math.round(rgba[c] / 16) * 16
  }
  ctx.putImageData(tile, u, v)
}

// Pack only one type at a time. Building a full 4× copy of the scenery sheet would take nearly 1 GB.
function page(name: string, frames: ArchitectureFrame[], base: OffscreenCanvasRenderingContext2D) {
  const columns = Math.ceil(Math.sqrt(frames.length))
  const width = Math.max(...frames.map(f => f.canvas.width))
  const height = Math.max(...frames.map(f => f.canvas.height))
  const sheet = pixels(width * columns, height * Math.ceil(frames.length / columns))
  const cells = frames.map((frame, i) => {
    const { canvas } = frame
    const x = i % columns * width, y = Math.floor(i / columns) * height
    sheet.ctx.drawImage(canvas, x, y)
    stamp(base, frame)
    return { x, y, width: canvas.width, height: canvas.height }
  })
  const { canvas, layout } = packCells(sheet.canvas, name, cells)
  const table = frames.flatMap(({ u, v }, i) => [u, v, ...layout.slice(i * 6, i * 6 + 6)])
  return { canvas, table }
}

export async function buildArchitecture(race: Race, art: Awaited<ReturnType<typeof artwork>>, scenery: OffscreenCanvas,
  output: URL, save: (name: string, canvas: OffscreenCanvas, options: { shadow?: number[] }) => Promise<void>) {
  const ctx = scenery.getContext('2d')!
  const layout: Record<string, number[]> = {}
  const contacts: Record<string, number[]> = {}
  const profiles: Record<string, number[]> = {}
  const addresses = new Set<number>()
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  for (const { name, frames } of architecture(race, art)) {
    if (layout[name]) throw new RangeError('Duplicate architecture page ' + name)
    for (const { u, v } of frames) {
      const key = v * scenery.width + u
      if (addresses.has(key)) throw new RangeError(`Duplicate frame at ${u},${v} on ${name}`)
      addresses.add(key)
    }
    const { canvas, table } = page(name, frames, ctx)
    layout[name] = table
    const profile = frames.at(-1)?.profile
    if (profile) profiles[name] = profile
    const prop = propKinds.find(kind => kind === name)
    if (prop) {
      const frame = frames[0]
      const native = ctx.getImageData(frame.u, frame.v, propWidth, propHeight)
      contacts[name] = Array.from(supportRows(native, 0, 0, propWidth, propHeight))
      const rows = bottomRows(frame.canvas)
      contacts[name + closeScale] = Array.from(rows)
      const supports = Array.from({ length: propWidth }, (_, i) => {
        const y = rows[i * closeScale + closeScale / 2] / closeScale - propTop
        return propSupport(prop, race, i + .5 - propWidth / 2, y) ? y : NaN
      })
      profiles[name] = contactProfile(supports)
      profiles[name + '-reverse'] = contactProfile(supports.toReversed())
    }
    await save(race + '-' + name + '-architecture', canvas, { shadow: profile ? table.slice(-6) : undefined })
  }
  ctx.restore()
  await writeFile(new URL(race + '-foundations.json', output), JSON.stringify(profiles))
  await writeFile(new URL(race + '-contacts.json', output), JSON.stringify(contacts))
  await writeFile(new URL(race + '-architecture.json', output), JSON.stringify(layout))
}
