import { fileURLToPath } from 'node:url'
import { loadImage } from '@napi-rs/canvas'
import sharp from 'sharp'
import { materialRecipes } from '../src/content/materials.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { shadowInk } from '../src/rendering/lighting.ts'
import { shade, type Shadow } from '../src/rendering/shadows.ts'
import { projection } from '../src/world-core.ts'
import { blast, cueKinds, fireArrow, fireTile, pulse, pulseTile } from '../src/rendering/abilities.ts'
import { boulderX, spineSize, spineTile } from '../src/rendering/magic-tiles.ts'
import { arrowSize, arrowY, shotAngle } from '../src/rendering/archer.ts'
import { shellX, towerY } from '../src/rendering/bombard.ts'
import { embers } from '../src/rendering/damage.ts'
import type { Brush } from '../src/rendering/masonry.ts'
import { abilityY, badges, badgeSize, badgeTile, boltTiles, damageY, materialSize, materialTile } from '../src/rendering/sheet.ts'
import { flame } from '../src/rendering/soldier.ts'
import { directions } from '../src/rendering/troop.ts'

type Picture = Awaited<ReturnType<typeof loadImage>>
type Frame = { u: number, v: number, image: Picture, angle: number, dy: number, opacity: number }

// Transparent square cells keep the pivot fixed as a missile turns or a flame flickers.
async function source(name: string, scale: number, columns: number, rows: number) {
  const sheet = sharp(fileURLToPath(new URL('../art/' + name + '.png', import.meta.url)))
  const { width, height, hasAlpha } = await sheet.metadata()
  const side = width / columns
  if (!hasAlpha || !Number.isInteger(side) || height !== side * rows) {
    throw new RangeError('Expected transparent ' + columns + ' × ' + rows + ' cells for ' + name)
  }
  return async (frame: number, target: number) => {
    const left = frame % columns * side, top = Math.floor(frame / columns) * side
    const sprite = sheet.clone().extract({ left, top, width: side, height: side }).resize(target * scale)
    if (scale === 1) sprite.linear([1.2, 1.2, 1.2, 4], [-14, -14, -14, -225])
    return loadImage(await sprite.png(scale === 1 ? { palette: true, colours: 16, dither: 0 } : {}).toBuffer())
  }
}

function strip(size: number, frames: Frame[]) {
  const tiles = frames.map(({ u, v }) => ({ u, v, width: size, height: size }))
  function paint({ ctx, scale }: Brush) {
    for (const { u, v, image, angle, dy, opacity } of frames) {
      ctx.save()
      ctx.translate(u + size / 2, v + size / 2 + dy)
      ctx.rotate(angle)
      ctx.globalAlpha = opacity
      ctx.drawImage(image as unknown as CanvasImageSource, -Math.floor(image.width / 2) / scale,
        -Math.floor(image.height / 2) / scale, image.width / scale, image.height / scale)
      ctx.restore()
    }
  }
  return { tiles, paint }
}

function projectileShadow(tile: Shadow, image: Picture, scale: number) {
  const { ctx, canvas } = pixels(tile.width * scale, tile.height * scale)
  ctx.drawImage(image as unknown as CanvasImageSource, 0, 0, canvas.width, canvas.width * projection)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = shadowInk
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return { tiles: [tile], paint({ ctx }: Brush) {
    ctx.save()
    ctx.globalAlpha = .32
    ctx.drawImage(canvas, tile.u, tile.v, tile.width, tile.height)
    ctx.restore()
  } }
}

export async function battleArt(scale: number) {
  const shots = await source('projectiles', scale, 3, 3)
  const effects = await source('battle-effects', scale, 5, 3)
  const cues = await source('battle-cues', scale, cueKinds.length, 2)
  const symbols = await source('support', scale, 3, 1)
  const icons = await Promise.all([symbols(0, 17), symbols(1, 16), symbols(2, 17)])
  const materials = await source('materials', scale, materialRecipes.length, 1)
  const markers = await Promise.all(materialRecipes.map((_, i) => materials(i, materialSize)))

  // The accent pose opens on impact, then floats up and fades.
  const sizes = [14, 18, 23, 22, 20, 18]
  if (sizes.length !== pulse.frames) throw new RangeError('Cue timing must cover every pulse frame')
  const signals = await Promise.all(cueKinds.flatMap((kind, column) => sizes.map(async (size, frame) => {
    const { u, v } = pulseTile(kind, frame)
    const image = await cues(column + (frame < 2 ? 0 : cueKinds.length), size)
    return { u, v: abilityY + v, image, angle: 0, dy: 1 - frame, opacity: Math.min(1, (pulse.frames - frame) / 3) }
  })))

  const [arrow, bolt, spine, rock, shell] = await Promise.all([
    shots(0, 15), shots(1, 14), shots(2, 14), shots(3, 16), shots(4, 16),
  ])
  const burning = await Promise.all(Array.from({ length: fireArrow.frames }, (_, i) => shots(5 + i, 22)))
  const [shield, ward] = await Promise.all([effects(0, 16), effects(1, 14)])
  const flames = await Promise.all(Array.from({ length: embers.frames }, (_, i) => effects(2 + i, 22)))
  const bursts = await Promise.all([10, 25, 34, 43, 52, 52, 50, 47, 43].map((size, i) => effects(6 + i, size)))
  if (bursts.length !== blast.frames) throw new RangeError('Blast artwork must cover every animation frame')

  const explosion = strip(blast.size, bursts.map((image, i) => ({
    u: i * blast.size, v: abilityY, image, angle: 0, dy: 3 - i, opacity: Math.min(1, (blast.frames - i) / 3),
  })))
  function paintExplosion(brush: Brush) {
    for (let i = 0; i < blast.frames; i++) {
      const radius = 25 * Math.min(1, (i + 1) / 3)
      brush.ctx.save()
      brush.ctx.globalAlpha = Math.min(1, 1.15 - i / (blast.frames - 1))
      brush.oval((i + .5) * blast.size, abilityY + blast.feet, radius, radius * projection, '#ff812641')
      brush.ctx.restore()
    }
    explosion.paint(brush)
  }

  function flight(image: Picture, dir: number, u: number, v: number) {
    return { image, u, v, angle: shotAngle(dir), dy: 0, opacity: 1 }
  }
  const bearings = Array.from({ length: directions }, (_, i) => i)
  return [
    strip(pulse.size, signals),
    strip(badgeSize, badges.map((kind, i) => {
      const { u, v } = badgeTile(kind)
      return flight(icons[i], 0, u, v)
    })),
    strip(materialSize, materialRecipes.map((material, i) => {
      const { u, v } = materialTile(material)
      return flight(markers[i], 0, u, v)
    })),
    strip(arrowSize, bearings.map(d => flight(arrow, d, d * arrowSize, arrowY))),
    strip(boltTiles.size, bearings.map(d => flight(bolt, d, boltTiles.u + d * boltTiles.size, boltTiles.v))),
    strip(fireArrow.size, burning.flatMap((image, i) => bearings.map(d => {
      const { u, v } = fireTile(d, i)
      return flight(image, d, u, abilityY + v)
    }))),
    strip(spineSize, bearings.map(d => {
      const { u, v } = spineTile(d)
      return flight(spine, d, u, abilityY + v)
    })),
    projectileShadow(shade.rock, rock, scale),
    projectileShadow(shade.shell, shell, scale),
    strip(20, [flight(shell, 0, shellX, towerY), flight(rock, 0, boulderX, abilityY)]),
    { tiles: explosion.tiles, paint: paintExplosion },
    strip(pulse.size, (['shieldWall', 'shields'] as const).flatMap(kind =>
      Array.from({ length: pulse.frames }, (_, i) => {
        const { u, v } = pulseTile(kind, i)
        return { u, v: abilityY + v, image: kind === 'shieldWall' ? shield : ward,
          angle: 0, dy: -1 - i, opacity: Math.min(1, (pulse.frames - i) / 3) }
      }))),
    strip(flame.size, flames.map((image, i) => flight(image, 0, flame.u + i * flame.size, flame.v))),
    strip(embers.size, flames.map((image, i) => ({
      u: embers.u + i * embers.size, v: damageY, image, angle: 0, dy: 3, opacity: 1,
    }))),
  ]
}
