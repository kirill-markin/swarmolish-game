import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'

type Strip = { rgba: Buffer, width: number, cell: number, body: number, shadow: number, rows: number[] }

async function unpack(file: string, views: number, first: number, packed: number, strip: Strip) {
  const { rgba, width, cell, body, shadow, rows } = strip
  const layout: number[] = JSON.parse(await readFile(new URL(file + '.json'), 'utf8'))
  if (layout.length !== 2 * packed * views * 6) throw new RangeError(`Invalid frame table for ${file}`)
  const { data, info } = await sharp(await readFile(new URL(file + '.webp'))).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const frames = rows.length
  for (let index = 0; index < views * frames * 2; index++) {
    const row = Math.floor(index / views), view = index % views
    const pose = rows[row % frames] + (row < frames ? 0 : packed)
    const offset = (pose * views + view) * 6
    const [u, v, left, top, right, bottom] = layout.slice(offset, offset + 6)
    const x = (first + view) * cell
    const source = (pose * views + (3 * views / 2 - view) % views) * 6
    const flip = views > 1 && row < frames && view > views / 4 && view < 3 * views / 4 &&
      layout[source] === u && layout[source + 1] === v
    const y = row < frames ? row * body : frames * body + (row - frames) * shadow
    for (let j = top; j < bottom; j++) {
      const start = ((v + j - top) * info.width + u) * 4
      const base = (y + j) * width + x
      if (flip) {
        for (let i = left; i < right; i++) {
          const pixel = start + (i - left) * 4
          data.copy(rgba, (base + cell - 1 - i) * 4, pixel, pixel + 4)
        }
      } else data.copy(rgba, (base + left) * 4, start, start + (right - left) * 4)
    }
  }
}

// Load each revision's own catalog and frame geometry. Run only on trusted local builds.
async function capture(root: URL) {
  const local = (file: string) => new URL(file, root)
  await import(local('src/campaign-codec.ts').href)
  const { unitCatalogs }: typeof import('../src/content/units.ts') = await import(local('src/content/units.ts').href)
  const { unitViews, unitFrame, unitBands, shadowHeight, shadowTop, closeScale: scale }: typeof import('../src/rendering/unit-sheet.ts') =
    await import(local('src/rendering/unit-sheet.ts').href)
  const { stepMs, projection }: typeof import('../src/world-core.ts') = await import(local('src/world-core.ts').href)
  const { unitTransforms, shadowTransform }: typeof import('../src/rendering/unit-effects.ts') =
    await import(local('src/rendering/unit-effects.ts').href)
  const { castX, castY }: typeof import('../src/rendering/lighting.ts') = await import(local('src/rendering/lighting.ts').href)
  const result = []
  for (const { race, order } of Object.values(unitCatalogs)) {
    for (const { art, name, body, movement, runPhasePerUnit } of order) {
      const prefix = `src/generated/${race}-${art}`
      const { width: w, height: h, feet, v, shadowV } = unitFrame(art, 0, 0)
      const width = w * unitViews * scale
      const frames = (shadowV - v) / h
      const rows = [0, 1, 2, 3].map(frame => (unitFrame(art, 0, frame).v - v) / h)
      const bands = unitBands?.(art) ?? [{ first: 0, index: 0, views: unitViews }]
      if (unitViews !== 8 || rows.some(row => !Number.isInteger(row) || row < 0 || row >= frames)) {
        throw new Error(`Rebuild sprites or check the sheet layout for ${local(prefix)}`)
      }
      const height = rows.length * (h + shadowHeight(art)) * scale
      const rgba = Buffer.alloc(width * height * 4)
      const target = { rgba, width, cell: w * scale, body: h * scale, shadow: shadowHeight(art) * scale, rows }
      for (const { index, first, views } of bands) {
        const file = local(prefix + (index ? '-' + index : '') + '-close').href
        await unpack(file, views, first, frames, target)
      }
      const sheet = sharp(rgba, { raw: { width, height, channels: 4 } })
      const mask = movement.kind !== 'flight' ? {
        rows: shadowHeight(art), top: shadowTop(art),
        src: (await sheet.clone().extract({ left: 0, top: rows.length * h * scale, width, height: rows.length * shadowHeight(art) * scale })
          .webp({ lossless: true }).toBuffer()).toString('base64'),
      } : undefined
      const strip = await sheet.extract({ left: 0, top: 0, width, height: rows.length * h * scale }).webp({ lossless: true }).toBuffer()
      const altitude = movement.kind === 'flight' ? movement.altitude : 0
      result.push({
        race, art, name, w, h, feet, scale, stepMs, projection, mask, speed: body.speed,
        altitude, cast: [castX(altitude), castY(altitude)], transform: unitTransforms[shadowTransform],
        phasePerUnit: runPhasePerUnit,
        src: strip.toString('base64'),
      })
    }
  }
  return result
}

if (process.argv.length !== 3) throw new Error('Usage: node scripts/run-study.ts <baseline directory> > comparison.html')
const before = await capture(pathToFileURL(resolve(process.argv[2]) + '/'))
const after = await capture(new URL('../', import.meta.url))
const pairs = after.map(unit => {
  const match = before.find(old => old.race === unit.race && old.art === unit.art)
  if (!match) throw new Error(`Missing baseline for ${unit.race} ${unit.art}`)
  return [match, unit]
})
const template = await readFile(new URL('run-study.html', import.meta.url), 'utf8')
process.stdout.write(template.replace('/* pairs */ []', () => JSON.stringify(pairs).replaceAll('<', '\\u003c')))
