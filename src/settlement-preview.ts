import type { CampaignLayout } from './generation/campaign-base.ts'
import { spacing, type Kingdom, type Location } from './generation/campaign.ts'
import { atlasWindow, previewFullZoom, previewRevealZoom, previewSwitchZoom, zoomAt, type AtlasBounds, type AtlasView } from './input/atlas.ts'
import { LoadError } from './lazy.ts'
import { projection, type Point } from './world.ts'

export type PreviewFrame = { site: Location, area: AtlasBounds }
export type PreviewRequest = { seed: number, layout: CampaignLayout } | PreviewFrame
export type PreviewImage = { image: ImageBitmap, area: AtlasBounds, scale: number }
export type PreviewReply = PreviewImage | { error: string }

export function nearestSettlement(world: Kingdom, point: Point): Location {
  // Once a site is inside the inscribed circle, nothing outside the query can be closer.
  for (let radius = spacing / 2; ; radius *= 2) {
    let nearest: Location | undefined
    let distance = radius ** 2
    for (const site of world.sitesIn(point.x - radius, (point.y - radius) / projection,
      point.x + radius, (point.y + radius) / projection)) {
      const gap = (point.x - site.x) ** 2 + (point.y - site.y * projection) ** 2
      if (gap >= distance) continue
      nearest = site
      distance = gap
    }
    if (nearest) return nearest
  }
}

export function previewSite(view: AtlasView, aim: Point, sites: readonly Location[], previous: Location | undefined) {
  if (view.zoom < previewRevealZoom) return undefined
  return nearestPreviewSite(view, aim, sites, previous)
}

function nearestPreviewSite(view: AtlasView, aim: Point, sites: readonly Location[], previous: Location | undefined) {
  const x = view.x + aim.x / view.zoom, y = view.y + aim.y / view.zoom
  const distance = (site: Location) => (site.x - x) ** 2 + (site.y * projection - y) ** 2
  if (previous && distance(previous) < 60 ** 2) return previous
  let nearest: Location | undefined
  let closest = 45 ** 2
  for (const site of sites) {
    const gap = distance(site)
    if (gap >= closest) continue
    nearest = site
    closest = gap
  }
  return nearest
}

function screenBounds(width: number, height: number): AtlasBounds {
  return { left: -width / 2, top: -height / 2, right: width / 2, bottom: height / 2 }
}

export function previewViewArea(view: AtlasView, aim: Point, width: number, height: number) {
  const entry = view.zoom < previewSwitchZoom ? zoomAt(view, aim, aim, previewSwitchZoom / view.zoom) : view
  return atlasWindow(entry, screenBounds(width, height))
}

export function coversPreview(frame: AtlasBounds, area: AtlasBounds) {
  return frame.left <= area.left && frame.top <= area.top && frame.right >= area.right && frame.bottom >= area.bottom
}

function pad({ left, top, right, bottom }: AtlasBounds, margin: number): AtlasBounds {
  return { left: left - margin, top: top - margin, right: right + margin, bottom: bottom + margin }
}

export function bindSettlementPreview(campaign: HTMLElement, surface: HTMLElement, settlements: HTMLElement, world: Kingdom,
  state: (site: Location) => string, canAttack: (site: Location) => boolean, choose: (site: Location) => void,
  report: (error: Error) => void) {
  const layer = document.createElement('div')
  layer.id = 'settlement-preview'
  layer.setAttribute('aria-hidden', 'true')
  const canvas = document.createElement('canvas')
  layer.append(canvas)
  surface.append(layer)

  const tools = document.createElement('div')
  tools.id = 'preview-tools'
  tools.hidden = true
  const label = document.createElement('div')
  label.id = 'preview-site'
  label.className = 'panel'
  const name = document.createElement('span')
  const status = document.createElement('small')
  label.append(name, status)
  const attack = document.createElement('button')
  attack.id = 'preview-start'
  attack.className = 'panel'
  attack.textContent = 'Start battle'
  tools.append(label, attack)
  campaign.append(tools)

  let worker: Worker | undefined
  let wanted: Location | undefined
  let active: PreviewFrame | undefined
  let shown: Location | undefined
  let ready: PreviewFrame & { scale: number } | undefined
  let failed: number | undefined
  let view: AtlasView
  let aim: Point
  let focused: Location | undefined

  function showControls(site: Location | undefined) {
    if (site === shown) return
    shown = site
    if (!site && tools.contains(document.activeElement)) surface.focus({ preventScroll: true })
    settlements.inert = !!site
    tools.hidden = !site
    if (!site) return
    name.textContent = site.name
    status.textContent = 'Battlefield preview · ' + state(site)
    attack.hidden = !canAttack(site)
  }

  attack.onclick = () => {
    if (shown && canAttack(shown)) choose(shown)
  }

  function present() {
    const revealed = !campaign.hidden && ready && wanted?.id === ready.site.id && view.zoom >= previewSwitchZoom
      && coversPreview(ready.area, atlasWindow(view, screenBounds(innerWidth, innerHeight))) ? ready : undefined
    layer.style.opacity = revealed ? '1' : '0'
    showControls(revealed?.site)
    if (!revealed) return
    const { area, scale } = revealed
    const x = ((area.left + area.right) / 2 - view.x) * view.zoom
    const y = ((area.top + area.bottom) / 2 - view.y) * view.zoom
    canvas.style.transform = `translate(${x}px, ${y}px) scale(${scale * view.zoom})`
  }

  function fail(site: Location, reason: string) {
    if (site.id !== wanted?.id || campaign.hidden) return
    failed = site.id
    report(new LoadError('Cannot preview ' + site.name + ': ' + reason))
  }

  function startWorker() {
    const started = new Worker(new URL('./rendering/settlement-preview.worker.ts', import.meta.url), { type: 'module' })
    started.onmessage = ({ data }: MessageEvent<PreviewReply>) => {
      const { site } = active!
      active = undefined
      if ('error' in data) fail(site, data.error)
      else if (site.id === wanted?.id) {
        canvas.width = data.image.width
        canvas.height = data.image.height
        canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(data.image)
        ready = { site, area: data.area, scale: data.scale }
        present()
      } else data.image.close()
      paintNext()
    }
    started.onerror = event => {
      event.preventDefault()
      const { site } = active!
      started.terminate()
      worker = active = undefined
      fail(site, event.message || 'the preview painter could not start.')
      paintNext()
    }
    started.postMessage({ seed: world.seed, layout: world.layout } satisfies PreviewRequest)
    return started
  }

  function paintNext() {
    if (campaign.hidden || active || !wanted || wanted.id === failed) return
    const frame = focused ? { x: focused.x, y: focused.y * projection, zoom: previewFullZoom } : view
    const area = previewViewArea(frame, aim, innerWidth, innerHeight)
    if (ready?.site.id === wanted.id && coversPreview(ready.area, pad(area, 8))) return
    worker ??= startWorker()
    active = { site: wanted, area: pad(area, 20) }
    worker.postMessage(active satisfies PreviewRequest)
  }

  return {
    draw(next: AtlasView, point: Point, sites: readonly Location[], focus: Location | undefined) {
      view = next
      aim = point
      focused = focus
      const site = focus ?? previewSite(view, aim, sites, wanted)
      if (site?.id !== wanted?.id) failed = undefined
      wanted = site
      present()
      paintNext()
    },
    clear() {
      wanted = undefined
      focused = undefined
      failed = undefined
      layer.style.opacity = '0'
      showControls(undefined)
    },
  }
}
