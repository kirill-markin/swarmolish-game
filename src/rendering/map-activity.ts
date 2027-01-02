import { emblem } from '../emblems.ts'
import { projection, type MagicEffect } from '../world.ts'
import type { AtlasView } from '../input/atlas.ts'
import { preferences } from '../preferences.ts'
import { loadOverviewDetail, loadOverviewSpells } from './overview-spells.ts'
import { overviewCrop } from './overview-layout.ts'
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
  if (field.kind === 'iceWall') {
    const path = field.path ?? [field, field.end!]
    const points = path.map(p => (p.x - field.x) + ',' + (p.y - field.y)).join(' ')
    footprint.className = 'ice'
    footprint.style.transform = `scaleY(${projection})`
    footprint.innerHTML = `<svg width="1" height="1" overflow="visible">
      <polyline points="${points}" fill="none" stroke="#90eaff" stroke-width="${2 * radius}" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`
  } else {
    footprint.style.width = footprint.style.height = 2 * radius + 'px'
    footprint.style.transform = `scaleY(${projection}) translate(${-radius}px, ${-radius}px)`
  }
  marker.prepend(footprint)
  plane.append(marker)
  return marker
}

export function overviewMagic(plane: HTMLElement, report: (error: Error) => void) {
  const icons: { marker: HTMLElement, field: MagicEffect }[] = []
  const sprites: { element: HTMLElement, size: number }[] = []
  const labels: number[] = []
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let sheet: HTMLImageElement | undefined, requested = false
  let detail: HTMLImageElement | undefined, requestedDetail = false
  let fields: readonly MagicEffect[] | undefined, clock: number, view: AtlasView

  // Reuse the battle choreography and signed sprite dimensions on the map plane.
  // A small shared strip avoids loading either faction's scenery on the overview.
  function paint() {
    const { x, y, zoom } = view
    const w = innerWidth / zoom, h = innerHeight / zoom
    const cx = w / 2 - x, cy = h / 2 - y
    labels.length = 0
    if (fields?.length) {
      drawMapMagic({ w, h, cx, cy, zoom }, fields, clock, reduced.matches, preferences.effects, labels, { x: w, y: 0 })
    }
    for (let i = 0; i < labels.length; i += 8) {
      const u = labels[i + 2], width = labels[i + 4], height = labels[i + 5]
      const crop = overviewCrop(u, Math.max(Math.abs(width), Math.abs(height)) * zoom)
      if (crop && !detail && !requestedDetail) {
        requestedDetail = true
        void loadOverviewDetail().then(image => {
          detail = image
          paint()
        }).catch(report)
      }
      if (!sheet) continue
      const tile = detail && crop
      const size = tile?.size ?? sigilSize
      let sprite = sprites[i / 8]
      if (!sprite) {
        const element = document.createElement('span')
        element.className = 'map-magic'
        plane.append(element)
        sprite = { element, size: 0 }
        sprites.push(sprite)
      }
      const style = sprite.element.style
      if (sprite.size !== size) {
        sprite.size = size
        style.backgroundImage = `url("${tile ? detail!.src : sheet.src}")`
        style.width = style.height = size + 'px'
        style.backgroundPositionY = -(tile?.y ?? 0) + 'px'
      }
      style.backgroundPositionX = -(tile?.x ?? u - sigilX.fire) + 'px'
      style.transform = `translate(${labels[i] - cx}px,${labels[i + 1] - cy}px) scale(${width / size},${height / size})`
    }
    while (sprites.length > labels.length / 8) sprites.pop()!.element.remove()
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
    if (!fields?.length) requested = requestedDetail = false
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
