import type { SiteRecipe } from '../src/content/building-art.ts'
import type { MaterialRecipe } from '../src/content/materials.ts'
import { bottomRows, contactStrip } from '../src/rendering/contact.ts'
import { rubbleContact, towerFrames } from '../src/rendering/damage.ts'
import { collapseFrames, type paintKeep } from '../src/rendering/keep.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { closeScale as scale } from '../src/rendering/unit-sheet.ts'
import { dust } from './damage-effects.ts'
import type { artwork } from './art.ts'

type Art = Pick<Awaited<ReturnType<typeof artwork>>, 'race' | 'ruins' | 'destruction'>
type Site = SiteRecipe | 'keep'

// Sheet cell and visible width, in world pixels. A fallen tower spreads past its base.
const remains: Record<Site, [number, number]> = {
  keep: [0, 123], bombard: [1, 68], house: [2, 73], market: [6, 54], watchtower: [7, 61],
  mill: [8, 63], abbey: [9, 94], manor: [10, 98], barracks: [11, 86], hospital: [12, 81],
  aviary: [12, 81], stables: [13, 84], smithy: [14, 53], workshop: [15, 80], menagerie: [15, 96],
  hut: [16, 70], inn: [17, 54], bakery: [18, 54], granary: [19, 53], chapel: [20, 48],
  cottage: [21, 44], lodge: [22, 52],
}

function wreckage(art: Art, kind: Site, material: MaterialRecipe) {
  const [index, width] = remains[kind]
  const cell = kind === (art.race === 'demons' ? 'workshop' : 'hut') ? 23
    : kind === 'house' && material === 'stone' ? 3
    : material === 'wood' && (kind === 'keep' || kind === 'bombard') ? index + 4 : index
  const w = width * scale, h = w / 2
  const { ctx, canvas } = pixels(144 * scale, 152 * scale)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(art.ruins, cell % 4 * 512, Math.floor(cell / 4) * 256, 512, 256,
    72 * scale - w / 2, 115 * scale - Math.round(h * .6), w, h)
  contactStrip(ctx, bottomRows(canvas), 0, 0, rubbleContact, () => true)
  return canvas
}

// Sink the falling walls behind the front of the rubble along both ground axes.
function clipFootprint(ctx: OffscreenCanvasRenderingContext2D, kind: Site, front = .22) {
  const half = remains[kind][1] * scale / 2
  ctx.save()
  ctx.beginPath()
  for (let x = 0; x < 144 * scale; x += 2) {
    const distance = Math.abs(x - 72 * scale)
    ctx.rect(x, 0, 2, 114 * scale + Math.round(half * front - distance / 2))
  }
  ctx.clip()
}

function plume(ctx: OffscreenCanvasRenderingContext2D, art: Art, kind: Site, t: number) {
  const width = Math.round(remains[kind][1] * scale * (.68 + .46 * t))
  const height = Math.round(width * (.46 + .15 * Math.sin(Math.PI * t)))
  ctx.save()
  ctx.globalAlpha = Math.min(1, (1 - t) * 2.7)
  dust(ctx, art.destruction, 0, Math.min(2, t * 2.55), 72 * scale, 115 * scale + width * (.16 - t * .1), width, height)
  ctx.restore()
}

export function collapseKeep(art: Art, parts: ReturnType<typeof paintKeep>, material: MaterialRecipe) {
  const pile = wreckage(art, 'keep', material)
  return Array.from({ length: collapseFrames }, (_, frame) => {
    if (frame === collapseFrames - 1) return pile
    const { canvas, ctx } = pixels(pile.width, pile.height)
    ctx.drawImage(pile, 0, 0)
    clipFootprint(ctx, 'keep')
    for (const { image, delay, drift } of parts) {
      const drop = Math.round(7 * Math.max(0, frame + 1 - delay) ** 2)
      const height = (130 - drop) * scale
      if (height <= 0) continue
      const shift = Math.round(drift * drop / 9)
      ctx.drawImage(image, 0, 0, image.width, height, shift * scale, drop * scale, image.width, height)
    }
    ctx.restore()
    plume(ctx, art, 'keep', frame / (collapseFrames - 1))
    return canvas
  })
}

// Signed distance from the centre to the weak wall. The smaller wing gives way first.
const fault: Record<SiteRecipe, number> = {
  hut: -8, manor: 16, abbey: -18, house: 9, mill: -7, watchtower: 4, barracks: -13,
  hospital: 11, workshop: -11, stables: 13, aviary: -9, menagerie: 18, bombard: -5,
  market: 6, inn: -6, bakery: 8, granary: -8, smithy: 7, chapel: -5, cottage: 4, lodge: -7,
}

function fall(ctx: OffscreenCanvasRenderingContext2D, damaged: OffscreenCanvas, kind: SiteRecipe,
  frame: number, explosive: boolean) {
  const split = fault[kind]
  const tower = kind === 'watchtower' || kind === 'abbey' || kind === 'menagerie'
  clipFootprint(ctx, kind, Math.max(.22, .58 - frame * .12))
  for (const side of [-1, 1]) {
    const delay = side === Math.sign(split) ? 0 : tower ? .5 : .85
    const drop = Math.round((tower ? 8 : 6) * (frame - delay) ** 2)
    const shift = explosive ? frame * 3 : -Math.ceil(drop / (tower ? 7 : 10))
    ctx.save()
    ctx.translate(side * shift * scale, drop * scale)
    ctx.beginPath()
    for (let y = 0; y * scale < damaged.height; y += 3) {
      const seam = (72 + split) * scale + (y * 3 % 7) - 3
      ctx.rect(seam, y * scale, side * damaged.width, 3 * scale)
    }
    ctx.clip()
    ctx.drawImage(damaged, 0, 0)
    ctx.restore()
  }
  ctx.restore()
}

export function collapseSite(ctx: OffscreenCanvasRenderingContext2D, art: Art, kind: SiteRecipe,
  material: MaterialRecipe, damaged: OffscreenCanvas) {
  const pile = wreckage(art, kind, material)
  const explosive = kind === 'bombard' || (kind === 'workshop' && art.race === 'demons')
  for (let frame = 1; frame < towerFrames; frame++) {
    ctx.save()
    ctx.translate(frame * 144, 0)
    ctx.scale(1 / scale, 1 / scale)
    ctx.drawImage(pile, 0, 0)
    if (frame < towerFrames - 1) {
      fall(ctx, damaged, kind, frame, explosive)
      if (explosive) {
        const width = (64 + frame * 12) * scale
        dust(ctx, art.destruction, 1, (frame - 1) * .7, (88 - frame * 3) * scale, (121 - 4 * frame) * scale, width, width * .75)
      }
      plume(ctx, art, kind, (frame - 1) / (towerFrames - 2))
    }
    ctx.restore()
  }
}
