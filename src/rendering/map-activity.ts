import { emblem } from '../emblems.ts'
import { projection, type MagicEffect } from '../world.ts'
import type { AtlasView } from '../input/atlas.ts'
import { preferences } from '../preferences.ts'
import { loadOverviewSpells } from './overview-spells.ts'
import { drawMapMagic } from './magic.ts'
import { sigilSize, sigilX } from './magic-tiles.ts'
import './map-activity.css'

export const battleBadge = `<svg class="map-battle" aria-hidden="true" viewBox="0 0 22 22">
  <path d="M5 1h12v2h3v3h1v10h-2v3h-3v2H6v-2H3v-3H1V6h1V3h3z" fill="#ae342c" stroke="#321e2d" stroke-width="2"/>
  <path d="M5 5h3l7 7 1-1 1 1-1 2 2 2-2 2-2-2-2 1-1-1 1-1-7-7zM17 5v3L14 11l-3-3 3-3zM8 11l3 3-1 1 1 1-1 1-2-1-2 2-2-2 2-2-1-2 1-1 1 1z" fill="#fff3cd"/>
</svg>`

// Keep a readable emblem when the spell is smaller than an icon or its art is loading.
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

export function overviewMagic(plane: HTMLElement, report: (error: Error) => void) {
  const icons: { marker: HTMLElement, field: MagicEffect }[] = []
  const sprites: HTMLElement[] = []
  const labels: number[] = []
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let sheet: HTMLImageElement | undefined, requested = false
  let fields: readonly MagicEffect[] | undefined, clock: number, view: AtlasView

  // Reuse the battle choreography and signed sprite dimensions on the map plane.
  // A small shared strip avoids loading either faction's scenery on the overview.
  function paint() {
    const { x, y, zoom } = view
    const w = innerWidth / zoom, h = innerHeight / zoom
    const cx = w / 2 - x, cy = h / 2 - y
    labels.length = 0
    if (fields?.length && sheet) {
      drawMapMagic({ w, h, cx, cy, zoom }, fields, clock, reduced.matches, preferences.effects, labels, { x: w, y: 0 })
    }
    for (let i = 0; i < labels.length; i += 8) {
      let sprite = sprites[i / 8]
      if (!sprite) {
        sprite = document.createElement('span')
        sprite.className = 'map-magic'
        sprite.style.backgroundImage = `url("${sheet!.src}")`
        sprite.style.width = sprite.style.height = sigilSize + 'px'
        plane.append(sprite)
        sprites.push(sprite)
      }
      sprite.style.backgroundPositionX = sigilX.fire - labels[i + 2] + 'px'
      sprite.style.transform = `translate(${labels[i] - cx}px,${labels[i + 1] - cy}px) scale(${labels[i + 4] / sigilSize},${labels[i + 5] / sigilSize})`
    }
    while (sprites.length > labels.length / 8) sprites.pop()!.remove()
    let count = 0
    for (const field of fields ?? []) {
      if (field.silent || clock >= field.until) continue
      const opacity = sheet ? Math.min(1, (18 - field.radius * zoom) / 9) : 1
      if (opacity <= 0) continue
      const i = count++
      const current = icons[i]?.field
      if (current?.tick !== field.tick || current.kind !== field.kind || current.radius !== field.radius) {
        icons[i]?.marker.remove()
        icons[i] = { marker: spellMarker(plane, field), field }
      }
      const { marker } = icons[i]
      marker.style.opacity = String(opacity)
      marker.style.translate = `${field.x}px ${field.y * projection}px`
      icons[i].field = field
    }
    while (icons.length > count) icons.pop()!.marker.remove()
  }

  return (next: readonly MagicEffect[] | undefined, tick: number, camera: AtlasView) => {
    fields = next
    clock = tick
    view = camera
    if (!fields?.length) requested = false
    else if (!sheet && !requested) {
      requested = true
      void loadOverviewSpells().then(image => {
        sheet = image
        paint()
      }).catch(report)
    }
    paint()
  }
}
