import type { Scar } from '../generation/scars.ts'
import type { AtlasView } from '../input/atlas.ts'
import { preferences } from '../preferences.ts'
import { projection } from '../world-core.ts'
import type { Point } from '../world.ts'
import { disasterPainter } from './disaster-painter.ts'
import { disasterWindow, type DisasterWindow } from './disaster-window.ts'

export function playDisaster(center: Scar, meteors: readonly Scar[], traces: readonly Point[], duration: number,
  sheet: ImageBitmap, detail: ImageBitmap, view: () => AtlasView, advance: (progress: number) => void) {
  const kind = center.spell
  const plane = document.querySelector<HTMLElement>('#plane')!
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;z-index:5;image-rendering:pixelated'
  const context = canvas.getContext('2d')!
  const paint = disasterPainter(context, sheet, detail, center, meteors, traces)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || !preferences.effects
  plane.append(canvas)
  const started = performance.now()
  const period = reduced ? 950 : duration * 1000
  let frame = -1
  let previous: DisasterWindow | undefined

  // Finish the paused cast at the last impact. Smoke can fade while play resumes.
  let finish: (() => void) | undefined
  const landed = new Promise<void>(resolve => { finish = resolve })
  function progress(t: number) {
    if (!finish) return
    const step = kind === 'armageddon' ? Math.floor((t - .14) / .76 * meteors.length) + 1 : 0
    const value = reduced || kind === 'moonfall' ? 1
      : kind === 'armageddon' ? Math.max(0, Math.min(1, step / meteors.length)) : Math.min(1, 2 * t)
    advance(value)
    if (value === 1) {
      finish()
      finish = undefined
    }
  }

  function render(time: number) {
    const elapsed = Math.max(0, time - started)
    if (elapsed >= period || !canvas.isConnected) {
      progress(1)
      canvas.remove()
      canvas.width = 0
      return
    }
    requestAnimationFrame(render)
    const next = Math.floor(elapsed * 24 / 1000)
    const t = elapsed / period
    const changed = frame !== next
    if (changed) {
      frame = next
      progress(t)
      canvas.style.opacity = String(Math.min(1, 5 * (1 - t)))
    }
    const crop = disasterWindow(center, view(), innerWidth, innerHeight)
    if (!crop) {
      canvas.hidden = true
      previous = undefined
      return
    }
    const { w, h, x, y, step, scale } = crop
    if (!previous || previous.w !== w || previous.h !== h || previous.x !== x || previous.y !== y
      || previous.step !== step || previous.scale !== scale) {
      canvas.hidden = false
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      canvas.style.transform = `translate(${center.x + x * step}px,${center.y * projection + y * step}px) scale(${step})`
    } else if (reduced || !changed && previous.detailScale === crop.detailScale) return
    previous = crop
    paint(crop, t, reduced)
  }
  if (reduced || kind === 'moonfall') progress(1)
  requestAnimationFrame(render)
  return landed
}
