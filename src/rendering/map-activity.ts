import { emblem } from '../emblems.ts'
import { projection, type MagicEffect } from '../world.ts'
import './map-activity.css'

export const battleBadge = `<svg class="map-battle" aria-hidden="true" viewBox="0 0 22 22">
  <path d="M5 1h12v2h3v3h1v10h-2v3h-3v2H6v-2H3v-3H1V6h1V3h3z" fill="#ae342c" stroke="#321e2d" stroke-width="2"/>
  <path d="M5 5h3l7 7 1-1 1 1-1 2 2 2-2 2-2-2-2 1-1-1 1-1-7-7zM17 5v3L14 11l-3-3 3-3zM8 11l3 3-1 1 1 1-1 1-2-1-2 2-2-2 2-2-1-2 1-1 1 1z" fill="#fff3cd"/>
</svg>`

// The plane handles pan and zoom. Only moving spells need a new position each tick.
function spellMarker(plane: HTMLElement, field: MagicEffect) {
  const marker = document.createElement('div')
  marker.className = 'map-spell'
  marker.ariaHidden = 'true'
  marker.innerHTML = emblem(field.kind)
  const footprint = document.createElement('i')
  const radius = field.radius
  const dx = field.kind === 'iceWall' ? field.end!.x - field.x : 0
  const dy = field.kind === 'iceWall' ? field.end!.y - field.y : 0
  footprint.style.width = 2 * radius + Math.hypot(dx, dy) + 'px'
  footprint.style.height = 2 * radius + 'px'
  footprint.style.transform = `scaleY(${projection}) rotate(${Math.atan2(dy, dx)}rad) translate(${-radius}px, ${-radius}px)`
  marker.prepend(footprint)
  plane.append(marker)
  return marker
}

export function overviewMagic(plane: HTMLElement) {
  const icons: { marker: HTMLElement, field: MagicEffect }[] = []
  return (fields: readonly MagicEffect[] | undefined) => {
    const count = fields?.length ?? 0
    while (icons.length > count) icons.pop()!.marker.remove()
    fields?.forEach((field, i) => {
      const current = icons[i]?.field
      if (current?.tick !== field.tick || current.kind !== field.kind || current.radius !== field.radius) {
        icons[i]?.marker.remove()
        icons[i] = { marker: spellMarker(plane, field), field }
      } else if (current.x === field.x && current.y === field.y) return
      icons[i].marker.style.translate = `${field.x}px ${field.y * projection}px`
      icons[i].field = field
    })
  }
}
