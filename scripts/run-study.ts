import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp, { type Sharp } from 'sharp'

async function unpack(sheet: Sharp, layout: number[], width: number, height: number, views: number, frames: number, body: number) {
  const { data, info } = await sheet.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const rgba = Buffer.alloc(width * height * 4)
  const shadow = height / frames - body
  for (let index = 0; index < views * frames * 2; index++) {
    const row = Math.floor(index / views)
    if (row % frames >= 4) continue
    const [u, v, left, top, right, bottom] = layout.slice(index * 6, index * 6 + 6)
    const view = index % views
    const x = view * width / views
    const source = (row * views + (3 * views / 2 - view) % views) * 6
    // A mirrored body shares the exact crop of its opposite view. Older builds stored both.
    const flip = row < frames && view > views / 4 && view < 3 * views / 4 &&
      layout[source] === u && layout[source + 1] === v
    const y = row < frames ? row * body : frames * body + (row - frames) * shadow
    for (let j = top; j < bottom; j++) {
      const start = ((v + j - top) * info.width + u) * 4
      const base = (y + j) * width + x
      if (flip) {
        for (let i = left; i < right; i++) {
          const pixel = start + (i - left) * 4
          data.copy(rgba, (base + width / views - 1 - i) * 4, pixel, pixel + 4)
        }
      } else data.copy(rgba, (base + left) * 4, start, start + (right - left) * 4)
    }
  }
  return sharp(rgba, { raw: { width, height, channels: 4 } })
}

// Load each revision's own catalog and frame geometry. Run only on trusted local builds.
async function capture(root: URL) {
  const local = (file: string) => new URL(file, root)
  await import(local('src/campaign-codec.ts').href)
  const { unitCatalogs }: typeof import('../src/content/units.ts') = await import(local('src/content/units.ts').href)
  const { unitViews, unitFrame, unitFrames, sheetHeight, shadowHeight, shadowTop, closeScale }: typeof import('../src/rendering/unit-sheet.ts') =
    await import(local('src/rendering/unit-sheet.ts').href)
  const { stepMs, projection }: typeof import('../src/world-core.ts') = await import(local('src/world-core.ts').href)
  const { unitTransforms, shadowTransform }: typeof import('../src/rendering/unit-effects.ts') =
    await import(local('src/rendering/unit-effects.ts').href)
  const { castX, castY }: typeof import('../src/rendering/lighting.ts') = await import(local('src/rendering/lighting.ts').href)
  const result = []
  for (const { race, order } of Object.values(unitCatalogs)) {
    for (const { art, name, body, movement, runPhasePerUnit } of order) {
      const file = local(`src/generated/${race}-${art}-close.webp`)
      const { width: w, height: h, feet } = unitFrame(art, 0, 0)
      const image = sharp(await readFile(file))
      const sheet = await unpack(image,
        JSON.parse(await readFile(local(`src/generated/${race}-${art}-close.json`), 'utf8')),
        w * unitViews * closeScale, sheetHeight(art) * closeScale, unitViews, unitFrames, h * closeScale)
      const { width, height } = await sheet.metadata()
      const scale = width / (w * unitViews)
      if (unitViews !== 8 || !Number.isInteger(scale) || height !== sheetHeight(art) * scale) {
        throw new Error(`Rebuild sprites or check the sheet layout for ${file}`)
      }
      const mask = movement.kind !== 'flight' ? {
        rows: shadowHeight(art), top: shadowTop(art),
        src: (await sheet.clone().extract({ left: 0, top: unitFrames * h * scale, width, height: 4 * shadowHeight(art) * scale })
          .webp({ lossless: true }).toBuffer()).toString('base64'),
      } : undefined
      const strip = await sheet.extract({ left: 0, top: 0, width, height: 4 * h * scale }).webp({ lossless: true }).toBuffer()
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
