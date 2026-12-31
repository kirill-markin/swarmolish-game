import { fileURLToPath } from 'node:url'
import { loadImage } from '@napi-rs/canvas'
import sharp from 'sharp'
import { projection } from '../src/world-core.ts'
import { blast, fireArrow, fireTile, pulse, pulseTile } from '../src/rendering/abilities.ts'
import { boulderX, spineX, spineSize } from '../src/rendering/magic-tiles.ts'
import { arrowSize, arrowY } from '../src/rendering/archer.ts'
import { shellX, towerY } from '../src/rendering/bombard.ts'
import { embers } from '../src/rendering/damage.ts'
import type { Brush } from '../src/rendering/masonry.ts'
import { abilityY, badges, badgeSize, badgeTile, boltTiles, damageY } from '../src/rendering/sheet.ts'
import { flame } from '../src/rendering/soldier.ts'
import { directions } from '../src/rendering/troop.ts'

type Picture = Awaited<ReturnType<typeof loadImage>>
type Frame = { u: number, v: number, image: Picture, angle: number, dy: number, opacity: number }

// Sample both densities directly from the transparent originals. Crop around the
// shaft, so a change in flame height doesn't move the arrow between frames.
async function source(name: string, scale: number, expectedWidth: number, expectedHeight: number) {
  const sheet = sharp(fileURLToPath(new URL('../art/' + name + '.png', import.meta.url)))
  const { width, height, hasAlpha } = await sheet.metadata()
  if (!hasAlpha || width !== expectedWidth || height !== expectedHeight) {
    throw new RangeError(`Expected transparent ${expectedWidth}×${expectedHeight} sheet for ${name}`)
  }
  return async (left: number, top: number, w: number, h: number, target: number) => {
    const sprite = sheet.clone().extract({ left, top, width: w, height: h })
    // Keep a one-pixel shaft visible against the ground at battle scale.
    if (scale === 1 && w > 3 * h) sprite.resize({ width: target, height: 5, fit: 'fill', kernel: 'nearest' })
    else sprite.resize(target * scale)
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

export async function battleArt(scale: number) {
  const shots = await source('projectiles', scale, 1254, 1254)
  const effects = await source('battle-effects', scale, 1254, 1254)
  const symbols = await source('support', scale, 1536, 512)
  const icons = await Promise.all([
    symbols(74, 23, 422, 469, 15),
    symbols(586, 96, 364, 357, 16),
    symbols(1070, 73, 403, 392, 17),
  ])
  const arrow = await shots(45, 98, 544, 160, 15)
  const bolt = await shots(681, 98, 544, 160, 14)
  const spine = await shots(397, 100, 191, 157, 12)
  const shell = await shots(170, 942, 286, 286, 16)
  const rock = await loadImage(await sharp(fileURLToPath(new URL('../art/projectiles.png', import.meta.url)))
    .extract({ left: 170, top: 942, width: 286, height: 286 }).resize(16 * scale).grayscale().png().toBuffer())
  const burning = await Promise.all(Array.from({ length: fireArrow.frames }, (_, i) =>
    shots(23 + i % 2 * 627, 338 + Math.floor(i / 2) * 303, 580, 292, 22)))
  const shield = await effects(32, 5, 252, 294, 14)
  const ward = await effects(346, 5, 252, 294, 14)
  const flames = await Promise.all(Array.from({ length: embers.frames }, (_, i) => effects(i * 313, 311, 313, 300, 22)))
  const bursts = await Promise.all([
    effects(639, 8, 288, 288, 10),
    ...[25, 34, 43, 52, 52, 50, 47, 43].map((size, i) =>
      effects(i % 4 * 313, 625 + Math.floor(i / 4) * 313, 313, 313, size)),
  ])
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
    return { image, u, v, angle: dir * Math.PI * 2 / directions, dy: 0, opacity: 1 }
  }
  const bearings = Array.from({ length: directions }, (_, i) => i)
  return [
    strip(badgeSize, badges.map((kind, i) => {
      const { u, v } = badgeTile(kind)
      return flight(icons[i], 0, u, v)
    })),
    strip(arrowSize, bearings.map(d => flight(arrow, d, d * arrowSize, arrowY))),
    strip(boltTiles.size, bearings.map(d => flight(bolt, d, boltTiles.u + d * boltTiles.size, boltTiles.v))),
    strip(fireArrow.size, burning.flatMap((image, i) => bearings.map(d => {
      const { u, v } = fireTile(d, i)
      return flight(image, d, u, abilityY + v)
    }))),
    strip(spineSize, bearings.map(d => flight(spine, d, spineX + d * spineSize, abilityY))),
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
