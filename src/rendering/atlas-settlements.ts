import type { PlayerColor } from '../content/player-color.ts'
import type { Location } from '../generation/campaign.ts'
import type { Calm } from '../warm-up.ts'
import { demonSettlement, embers } from './atlas-demon.ts'
import { humanSettlement, humanStyles } from './atlas-human.ts'
import { gold, ink } from './masonry.ts'
import { pixels } from './pixels.ts'

const width = 56, height = 52
const footprints: Record<Location['kind'], number> = {
  Farmstead: 13, Village: 19, Town: 20, City: 22, Castle: 23, Stronghold: 24, Fortress: 25, Citadel: 26, Metropolis: 26, Outpost: 23,
}
const icons = new Map<string, OffscreenCanvas>()

function markerIcon({ id, kind, race, seed }: Location, color: PlayerColor | undefined) {
  const variant = seed & 1
  const clearing = id === 0
  const key = [clearing, kind, race, variant, color].join(':')
  let icon = icons.get(key)
  if (!icon) {
    const tile = pixels(width, height)
    const radius = footprints[kind]
    tile.oval(28, 46, radius, 4, '#35233265')
    tile.oval(28, 45, radius - 4, 2, '#291f3380')
    tile.ctx.save()
    tile.ctx.translate(width / 2, 46)
    if (clearing) {
      tile.oval(0, -2, radius, 4, '#466037')
      tile.oval(0, -3, radius - 2, 3, '#93ad53')
    } else if (race === 'humans') humanSettlement(tile, kind, humanStyles[variant])
    else demonSettlement(tile, kind, embers[variant])
    tile.ctx.restore()
    if (color || clearing) {
      const pennant = color ?? gold
      const x = clearing ? 23 : Math.round(28 + radius * .55)
      const y = kind === 'Farmstead' ? 19 : Math.round(36 - radius * .55)
      tile.box(x - 1, y - 2, 3, 48 - y, ink)
      tile.box(x, y - 1, 1, 46 - y, '#eacc9c')
      tile.box(x + 1, y, 13, 3, ink)
      tile.box(x + 1, y + 3, 10, 3, ink)
      tile.box(x + 1, y + 6, 13, 3, ink)
      tile.box(x + 1, y + 1, 11, 2, pennant)
      tile.box(x + 1, y + 3, 8, 3, pennant)
      tile.box(x + 1, y + 6, 11, 2, pennant)
      tile.box(x + 5, y + 4, 3, 1, ink)
      tile.box(x + 6, y + 3, 1, 3, ink)
    }
    icon = tile.canvas
    icons.set(key, icon)
  }
  return icon
}

export async function warmMarkers(sites: readonly Location[], owned: ReadonlyMap<number, Location>, color: PlayerColor, calm: Calm) {
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i]
    const before = icons.size
    markerIcon(site, owned.has(site.id) ? color : undefined)
    // Paint at most one new icon per frame and bound the scan through repeated designs.
    if (icons.size !== before || i % 64 === 63) await calm()
  }
}

export function marker(site: Location, color: PlayerColor | undefined) {
  const icon = markerIcon(site, color)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(icon, 0, 0)
  canvas.setAttribute('aria-hidden', 'true')
  return canvas
}
