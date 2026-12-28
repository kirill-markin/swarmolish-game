import type { PlayerColor } from '../content/player-color.ts'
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

export function marker({ kind, race, seed }: Location, color: PlayerColor | undefined) {
  const variant = seed & 1
  const key = [kind, race, variant, color].join(':')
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
    if (color) {
      const x = Math.round(28 + radius * .55)
      const y = kind === 'Farmstead' ? 19 : Math.round(36 - radius * .55)
      tile.box(x - 1, y - 2, 3, 48 - y, ink)
      tile.box(x, y - 1, 1, 46 - y, '#eacc9c')
      tile.box(x + 1, y, 13, 3, ink)
      tile.box(x + 1, y + 3, 10, 3, ink)
      tile.box(x + 1, y + 6, 13, 3, ink)
      tile.box(x + 1, y + 1, 11, 2, color)
      tile.box(x + 1, y + 3, 8, 3, color)
      tile.box(x + 1, y + 6, 11, 2, color)
      tile.box(x + 5, y + 4, 3, 1, ink)
      tile.box(x + 6, y + 3, 1, 3, ink)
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
