import type { Location } from '../generation/campaign.ts'
import { demonSettlement, embers } from './atlas-demon.ts'
import { humanSettlement, humanStyles } from './atlas-human.ts'
import { ink } from './masonry.ts'
import { pixels } from './pixels.ts'

const width = 56, height = 52
const footprints: Record<Location['kind'], number> = {
  Farmstead: 13, Village: 19, Town: 20, City: 22, Castle: 23, Stronghold: 24, Fortress: 25,
}
const icons = new Map<string, OffscreenCanvas>()

export function marker({ kind, race, seed }: Location, cleared: boolean) {
  const variant = seed & 1
  const key = [kind, race, variant, cleared].join(':')
  let icon = icons.get(key)
  if (!icon) {
    const tile = pixels(width, height)
    const radius = footprints[kind]
    tile.oval(28, 46, radius, 4, '#35233265')
    tile.oval(28, 45, radius - 4, 2, '#291f3380')
    tile.ctx.save()
    tile.ctx.translate(width / 2, 46)
    if (race === 'humans') humanSettlement(tile, kind, humanStyles[variant])
    else demonSettlement(tile, kind, embers[variant])
    tile.ctx.restore()
    if (cleared) {
      const x = Math.min(48, 28 + radius - 1)
      tile.box(x - 1, 38, 3, 11, ink)
      tile.box(x, 38, 1, 10, '#eacc9c')
      tile.box(x + 1, 38, 6, 5, ink)
      tile.box(x + 1, 39, 5, 3, '#39c896')
      tile.box(x + 1, 39, 4, 1, '#aaf6c5')
    }
    icon = tile.canvas
    icons.set(key, icon)
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(icon, 0, 0)
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}
