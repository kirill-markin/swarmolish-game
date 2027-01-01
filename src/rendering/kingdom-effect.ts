import type { WorldMap } from '../campaign.ts'
import type { Race } from '../content/races.ts'
import { emblem } from '../emblems.ts'
import { preferences } from '../preferences.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'
import { type Ceremony, heralds, kingdomMotion, lights } from './kingdom-motion.ts'
import { kingdomSeal } from './kingdom-seal.ts'
import { sigilSize, sigilX } from './magic-tiles.ts'
import { loadOverviewSpells } from './overview-spells.ts'
import { previewDetail, type PreviewDetail } from './preview-detail.ts'
import { abilityY } from './sheet.ts'
import { spellPages } from './spell-pages.ts'
import './kingdom-effect.css'

type Light = typeof lights[number]
const cells = new Map(lights.map(name => [name, { u: sigilX[name], v: abilityY }]))

// A batch of automatic foundations and both ends of a teleport share one decode.
// Keep just the cropped sigils alive until the last close view finishes.
function loadLights() {
  const controller = new AbortController()
  const pages = new Map<Light, PreviewDetail | undefined>()
  function detail(light: Exclude<Light, 'star'>) {
    if (!pages.has(light)) {
      const group = light === 'resurrection' || light === 'pillar' ? [light] : spellPages['spell-gates'].cells
      for (const name of group) pages.set(name, undefined)
      void previewDetail('shared', group.map(name => cells.get(name)!), controller.signal, lookup => {
        for (const name of group) pages.set(name, lookup)
      }).catch(error => {
        if (!controller.signal.aborted) console.warn('Cannot load Kingdom spell detail', { error })
      })
    }
    return pages.get(light)?.(cells.get(light)!)
  }
  return { controller, users: 0, detail }
}

let active: ReturnType<typeof loadLights> | undefined

export function kingdomEffect(map: WorldMap, point: Point, kind: Ceremony, race: Race) {
  if (!preferences.effects || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const x = point.x, y = point.y * projection
  // Second Life jumps to the capital on the next camera frame.
  requestAnimationFrame(start => {
    const { x: cx, y: cy, zoom } = map.spellView
    if (Math.abs(x - cx) * zoom > innerWidth / 2 + 288 || Math.abs(y - cy) * zoom > innerHeight / 2 + 320) return
    const stage = document.createElement('div')
    stage.className = 'kingdom-effect'
    stage.ariaHidden = 'true'
    stage.style.translate = x + 'px ' + y + 'px'
    const canvas = document.createElement('canvas')
    stage.append(canvas)
    if (kind !== 'depart') stage.insertAdjacentHTML('beforeend', emblem(heralds[kind]))
    document.querySelector('#plane')!.append(stage)
    play(map, stage, canvas.getContext('2d')!, kind, race, start)
  })
}

function play(map: WorldMap, stage: HTMLElement, context: CanvasRenderingContext2D, kind: Ceremony, race: Race, start: number) {
  const duration = kind === 'depart' ? 660 : 1440
  let base: HTMLImageElement | undefined
  let art: ReturnType<typeof loadLights> | undefined
  let frame = -1
  void loadOverviewSpells().then(sheet => { base = sheet })
    .catch(error => console.warn('Cannot load Kingdom spell art', { error }))

  function animate(now: number) {
    const t = (now - start) / duration
    if (t >= 1) {
      stage.remove()
      if (art && --art.users === 0) {
        art.controller.abort()
        active = undefined
      }
      return
    }
    requestAnimationFrame(animate)
    const next = Math.floor((now - start) * .03)
    if (frame === next) return
    frame = next
    const zoom = map.spellView.zoom
    const pixels = zoom <= .25 ? 128 : zoom <= .5 ? 256 : zoom <= 1 ? 512 : 576
    const scale = pixels / 512
    if (pixels > 128 && !art) {
      art = active ??= loadLights()
      art.users++
    }
    if (context.canvas.width !== pixels) {
      context.canvas.width = pixels
      context.canvas.height = pixels * .75
    }
    context.clearRect(0, 0, pixels, pixels * .75)
    kingdomMotion(kind, race, t, (light, dx, dy, size, opacity) => {
      const side = Math.round(size * scale)
      if (side < 1 || opacity <= 0) return
      const cell = cells.get(light)!
      const crop = light !== 'star' && (side > sigilSize || !base) ? art?.detail(light) : undefined
      const left = Math.round((256 + dx) * scale - side / 2)
      const top = Math.round((256 + dy) * scale - side / 2)
      context.globalAlpha = opacity
      if (crop) {
        const unit = side / sigilSize
        context.imageSmoothingEnabled = unit < crop.scale
        context.drawImage(crop.image, left + crop.x * unit, top + crop.y * unit,
          crop.image.width * unit / crop.scale, crop.image.height * unit / crop.scale)
      } else if (base) {
        // Keep the seal legible while the large painted center streams in.
        context.globalAlpha *= Math.min(1, sigilSize * 2.5 / side)
        context.imageSmoothingEnabled = side < sigilSize
        context.drawImage(base, cell.u - sigilX.fire, 0, sigilSize, sigilSize, left, top, side, side)
      }
    })
    kingdomSeal(context, kind, race, t)
  }
  animate(start)
}
