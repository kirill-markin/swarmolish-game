import type { Point, View } from '../world.ts'
import { covered, inspectBody } from '../input/inspect-field.ts'
import { atDrawingScale, inspectionAt, type bindAtlas } from '../input/atlas.ts'
import { inspectionDensity, inspectionFade, prepareZoom } from './atlas-tiles.ts'
import type { TerrainDepth } from './atlas-depth.ts'
import { browsingDepth } from './inspection-depth.ts'
import type { createScene } from './scene.ts'
import type { DistrictFrame } from './frame.ts'
import type * as Close from './close-units.ts'
import type * as Macro from './macro-unit-cache.ts'
import { captureBodies, captureBuildings, drawSprite, frozenBodies, military, spriteBlend, visible, type Body, type Building, type CloseSprite, type Paint, type PresentedBody } from './inspection-sprites.ts'
import { inspectionFocus, projectedAnchor } from './inspection-focus.ts'

export type Magnifier = {
  readonly scale: number
  readonly capturing: boolean
  begin(view: View, screen: View | undefined, density: number, time: number, starters: boolean[]): number
  prepare(): void
}

type Camera = ReturnType<typeof bindAtlas>['inspectionCamera']
type Nearby = Parameters<typeof inspectionFocus>[1]
export type FrozenSnapshot = (time: number) => DistrictFrame[] | undefined

function topLeft({ x, y, zoom }: Macro.MacroCamera) {
  return { x: x - innerWidth / (2 * zoom), y: y - innerHeight / (2 * zoom), zoom }
}

function prioritize(bodies: Body[], point: Point) {
  const distance = ({ sprite: s }: Body) => (s.x + s.width / 2 - point.x) ** 2 + (s.y + s.height / 2 - point.y) ** 2
  return bodies.toSorted((a, b) => distance(a) - distance(b))
}

export function inspectScene(scene: ReturnType<typeof createScene>, camera: Camera, surface: HTMLElement,
  origin: () => Point, tiles: { nearbyDetail: Nearby, depth: TerrainDepth }, project: (view: Camera['view']) => void,
  snapshot: FrozenSnapshot, staticCoverage: (point: Point) => boolean) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const canvas = document.createElement('canvas')
  canvas.className = 'inspection'
  const ctx = canvas.getContext('2d')!
  const depth = browsingDepth(ctx)
  let close: typeof Close | undefined
  let macro: typeof Macro | undefined
  let cache: ReturnType<typeof Macro.macroUnits> | undefined
  let loading = false, preparing = false
  let upload: ReturnType<typeof Close.closeTextures> | undefined
  let featured: Body | undefined
  const mix = spriteBlend()
  let units: (ImageBitmap | undefined)[] | undefined
  let buildings: Building[] = []
  const displayed: PresentedBody[] = []
  let frozen: ReturnType<typeof frozenBodies> | undefined
  let afterOverview = false
  let skipped = false, snapshotChanged = false
  let capturing = false, returning = false, now = 0
  let submitted: Macro.MacroCamera | undefined
  let isolated = false
  let focus: ReturnType<typeof inspectionFocus> | undefined
  const appeared = new WeakMap<ImageBitmap, number>()

  function loadClose() {
    if (close || loading) return
    loading = true
    void import('./close-units.ts').then(module => { close = module })
      .catch(error => {
        console.warn('Cannot prepare inspection sprites', error)
        setTimeout(() => { loading = false }, 10000)
      })
  }

  function loadMacro() {
    if (macro || preparing) return
    preparing = true
    void import('./macro-unit-cache.ts').then(module => {
      macro = module
      // The game's render loop already requests every animation frame.
      cache = module.macroUnits(() => {})
    }).catch(error => {
      console.warn('Cannot prepare inspection artwork', error)
      setTimeout(() => { preparing = false }, 10000)
    })
  }

  function releasePages() {
    returning = false
    close?.releaseClose()
    upload?.(performance.now(), 0, [])
  }

  function clearFrozen() {
    frozen = undefined
    buildings.length = 0
  }

  function release() {
    // Overview cleanup can remove troops without repainting the battle.
    afterOverview = true
    clearFrozen()
    cache?.dispose()
    releasePages()
  }

  scene.install((gl, program) => {
    const detail = gl.getUniformLocation(program, 'detail')
    let scale = 1, starter: boolean[] = []
    return {
      get capturing() { return capturing },
      get scale() { return scale },
      begin(view, screen, density, time, starters) {
        now = time
        const previous = scale
        scale = screen ? innerWidth / screen.w : 1
        if (scale > prepareZoom) loadClose()
        else if (previous > prepareZoom || returning) close?.releaseClose()
        if (scale >= 12) loadMacro()
        else if (previous >= 12) cache?.dispose()
        if (close) upload ??= close.closeTextures(gl, program)
        starter = starters
        gl.uniform1f(detail, inspectionFade(scale))
        density *= inspectionDensity(scale)
        while (density > 1 && Math.max(view.w, view.h) * density > 4096) density /= 2
        return density
      },
      prepare() {
        units = undefined
        clearFrozen()
        skipped = snapshotChanged = false
        if (afterOverview && atDrawingScale(scale)) afterOverview = false
        const pick = scale > prepareZoom && scene.pick()
        if (pick && (close || cache)) {
          const sprites = captureBodies(pick.frame, origin(), pick.units, topLeft(camera.view))
          const priority = prioritize(sprites, projectedAnchor(camera.view, camera.anchor))
          if (returning) close?.releaseClose({ visible: priority, time: now })
          for (const { race, art } of priority) close?.closeUnit(race, art, now)
          if (scale >= 12 && !camera.releasing) cache?.sync(priority.filter(military))
        }
        returning = false
        // Refresh the visible pages before aging GPU slots, even after a long pause.
        upload?.(now, scale, starter)
      },
    }
  })

  function poseFor(body: Body) {
    if (!military(body)) return
    const page = cache?.page(body.race, body.art)
    if (page) return macro!.macroPose(page, body.direction, body.frame, {
      elapsedMs: body.elapsed, running: body.running, reducedMotion: motion.matches,
    })
  }

  function hit(point: Point, eligible?: (body: Body) => boolean) {
    if (!submitted) return
    const { x, y, zoom } = submitted
    const pixel = { x: x + (Math.floor((point.x - x) * zoom) + .5) / zoom,
      y: y + (Math.floor((point.y - y) * zoom) + .5) / zoom }
    return inspectBody(displayed, pixel, zoom, eligible)
  }

  function nearby(x: number, y: number, radius: number) {
    if (isolated) return
    const mark = tiles.nearbyDetail(x, y, radius)
    if (mark && !hit(mark) && !staticCoverage(mark) && !covered(buildings, mark)) return mark
  }

  function fade(image: ImageBitmap, time: number) {
    if (motion.matches) return 1
    const start = appeared.get(image) ?? time
    appeared.set(image, start)
    return Math.max(0, Math.min(1, (time - start) / 120))
  }

  // Keep the submitted pose and weights until the next pick, even if a
  // download finishes between the camera and rendering callbacks.
  function presentation(body: Body, fine: CloseSprite | undefined, time: number, pose?: Macro.MacroPose, gaze?: ImageBitmap): Paint {
    const blend = pose ? fade(pose.page.image, time) : 0
    const parts = gaze ? Math.min(1, fade(gaze, time), Math.max(0, (camera.view.zoom - 34) / 34)) : 0
    return (ctx, view) => {
      if (blend < 1) {
        ctx.globalAlpha = body.opacity * Math.min(1, 2 * (1 - blend))
        if (fine && fine.weight < 1) mix(ctx, body.sprite, fine, view)
        else drawSprite(ctx, fine ?? body.sprite, view)
      }
      if (pose && blend > 0) {
        if (parts < 1) {
          ctx.globalAlpha = Math.min(1, 2 * blend)
          macro!.drawMacroUnit(ctx, pose, body.feet, view)
        }
        if (parts > 0) {
          ctx.globalAlpha = Math.min(1, 2 * blend) * parts
          macro!.drawMacroUnit(ctx, pose, body.feet, view, gaze)
        }
      }
      ctx.globalAlpha = 1
    }
  }

  function browse(view: Macro.MacroCamera) {
    if (!frozen) {
      capturing = true
      try {
        const layers = snapshot(now)
        const at = origin()
        buildings = layers ? captureBuildings({ layers }, at) : []
        frozen = layers && units ? frozenBodies(layers, at, units, featured) : () => []
      } finally {
        capturing = false
      }
    }
    return frozen(view)
  }

  function frame(time: number) {
    // Pinch input changes the view before the camera RAF can end inspection.
    if (!inspectionAt(camera.view.zoom, true)) return
    loadMacro()
    const selected = focus!.update(time, poseFor)
    // Finish picking before either cache can evict images from the submitted frame.
    displayed.length = 0
    // Camera input and the animation loop have separate RAF callbacks. Move the
    // terrain and the screen-sized surface together on the same display frame.
    project(camera.view)
    const view = topLeft(camera.view)
    const inView = (sprite: Building) => visible(sprite, view, innerWidth, innerHeight)
    const shown = selected ? [selected] : browse(view)
    if (featured && !shown.includes(featured)) {
      featured.elapsed = 0
      featured = undefined
    }
    if (selected) featured = selected
    const priority = prioritize(shown, projectedAnchor(camera.view, camera.anchor))
    for (const { race, art } of priority) {
      if (art !== 'civilian') continue
      loadClose()
      close?.closeUnit(race, art, time)
    }
    cache?.sync(priority.filter(military), featured && military(featured) ? featured : undefined)
    isolated = !!selected
    canvas.classList.toggle('isolated', isolated)
    if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
      canvas.width = innerWidth
      canvas.height = innerHeight
      ctx.imageSmoothingEnabled = false
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const render = selected ? undefined : depth.browse(view, buildings.filter(inView), tiles.depth)
    submitted = view
    const refine = (image: ImageBitmap) => fade(image, time)
    for (const body of shown) {
      const fine = close?.closeSprite(body, military(body) ? undefined : refine)
      const paint = presentation(body, fine, time, poseFor(body), body === featured ? cache?.gaze() : undefined)
      displayed.push({ body, paint })
      if (render) render(body, paint)
      else paint(ctx, view)
    }
  }

  function enter() {
    loadMacro()
    const view = topLeft(camera.view)
    const pick = scene.pick()
    if (pick) units = pick.units
    let bodies: Body[]
    // A worker update alone leaves the visible pose authoritative. A skipped
    // paint and a newer snapshot can arrive in either order before re-entry.
    if (pick && !afterOverview && !(skipped && snapshotChanged)) {
      const at = origin()
      buildings = captureBuildings(pick.frame, at)
      submitted = { ...at, zoom: pick.density }
      bodies = captureBodies(pick.frame, at, pick.units, view)
    } else {
      submitted = view
      bodies = units ? browse(view) : []
    }
    for (const body of bodies) displayed.push({ body, paint: presentation(body, close?.closeSprite(body), now) })
    focus = inspectionFocus(camera, nearby, point => hit(point, military))
    surface.append(canvas)
  }

  function leave() {
    cache?.dispose()
    if (featured) featured.elapsed = 0
    featured = undefined
    isolated = false
    returning = true
    submitted = undefined
    displayed.length = 0
    depth.clear()
    focus = undefined
    canvas.remove()
    canvas.width = canvas.height = 0
  }
  return {
    enter, frame, leave, release,
    invalidateFrozen() {
      snapshotChanged = true
      clearFrozen()
    },
    revalidateGround() { focus?.revalidateGround(staticCoverage) },
    skipBattle() {
      skipped = true
      if (returning) releasePages()
    },
  }
}
