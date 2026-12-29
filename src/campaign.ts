import { biomeFor } from './content/biomes.ts'
import type { PlayerColor } from './content/player-color.ts'
import { races } from './content/races.ts'
import type { Kingdom, Location } from './generation/campaign.ts'
import { worldHeight, worldWidth } from './generation/world-grid.ts'
import { atlasWindow, battleView, bindAtlas, fitAtlas, reachesBattle, type AtlasView } from './input/atlas.ts'
import { landscape, type DistrictArt } from './rendering/atlas.ts'
import { atlasTileLevel, districtStep } from './rendering/atlas-tiles.ts'
import { marker } from './rendering/atlas-settlements.ts'
import { campaignRoutes } from './rendering/campaign.ts'
import { settlementArt } from './rendering/settlement-art.ts'
import { grassColor } from './rendering/sketch.ts'
import { projection, type View } from './world.ts'
import type { Calm } from './warm-up.ts'
import './campaign.css'

const campaign = document.querySelector<HTMLElement>('#campaign')!
campaign.innerHTML = `
  <div id="atlas" hidden tabindex="0" aria-label="Drag to pan. Scroll or pinch to zoom. Home fits your kingdom.">
    <div id="plane">
      <div id="lands" aria-hidden="true"></div>
      <svg id="roads" aria-hidden="true" fill="none"></svg>
      <div id="battle-layer"></div>
      <div id="settlements"></div>
    </div>
  </div>
  <div id="preview-tools" hidden>
    <div class="panel" id="preview-site"><span></span><small></small></div>
    <button id="preview-start" class="panel">Start battle</button>
  </div>
  <button id="replay" class="panel" hidden>Replay</button>
  <div id="scout" class="panel" hidden></div>
  <div class="map-tools" hidden>
    <button id="home" class="panel" title="Fit my kingdom (Home)" aria-label="Fit my kingdom">
      <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9 0h2v3h6v6h3v2h-3v6h-6v3H9v-3H3v-6H0V9h3V3h6zM5 5v10h10V5zM8 8h4v4H8z"/></svg>
    </button>
    <button id="farther" class="panel" aria-label="Zoom out">−</button>
    <button id="closer" class="panel" aria-label="Zoom in">+</button>
  </div>
`
const surface = campaign.querySelector<HTMLElement>('#atlas')!
const plane = campaign.querySelector<HTMLElement>('#plane')!
const terrain = campaign.querySelector('#lands')!
const roads = campaign.querySelector('#roads')!
const settlements = campaign.querySelector<HTMLElement>('#settlements')!
const status = document.querySelector<HTMLElement>('#territory')!
const prompt = document.querySelector<HTMLElement>('#mission')!
const summary = campaign.querySelector<HTMLElement>('#scout')!
const tools = campaign.querySelector<HTMLElement>('.map-tools')!
const replay = campaign.querySelector<HTMLElement>('#replay')!
const home = campaign.querySelector<HTMLButtonElement>('#home')!

const field = campaign.querySelector<HTMLElement>('#battle-layer')!
const ground = document.querySelector<HTMLCanvasElement>('#ground')!
const actors = document.querySelector<HTMLCanvasElement>('#game')!

type Scouting = { view: () => View, wheels: readonly WheelEvent[], resume: () => void }

export type WorldMap = Readonly<{
  connect: (world: Kingdom) => void
  show: (last: Location, scouting?: Scouting) => void
  // Gets the terrain tiles ready that show(last) will need once this territory is owned.
  // Call it while the map is out of view. The land is done when it is painted or another view replaces it.
  prepare: (last: Location, battle: View, territory: ReadonlyMap<number, Location>, calm: Calm) => Promise<void>
  // Takes effect after the tile in progress. Showing the map resumes painting.
  pausePainting: () => void
  resumePainting: () => void
}>

export function bindCampaign(capital: Location, owned: ReadonlyMap<number, Location>, color: PlayerColor, choose: (site: Location) => Promise<void>,
  replayBattle: () => Promise<void>, report: (error: Error) => void): WorldMap {
  let world: Kingdom | undefined
  const tiles = landscape(terrain, capital.seed, detail)
  replay.onclick = () => { void replayBattle().catch(report) }
  home.setAttribute('aria-keyshortcuts', 'Home')
  const preview = campaign.querySelector<HTMLElement>('#preview-tools')!
  const title = preview.querySelector('span')!
  const description = preview.querySelector('small')!
  const attack = preview.querySelector<HTMLButtonElement>('#preview-start')!
  const frame = () => ({ left: -innerWidth / 2, right: innerWidth / 2, top: -innerHeight / 2, bottom: innerHeight / 2 })
  const bounds = {
    left: -worldWidth / 2, right: worldWidth / 2,
    top: -worldHeight * projection / 2, bottom: worldHeight * projection / 2,
  }
  const overview = () => fitAtlas(bounds, frame(), .03)
  const buttons = new Map<number, HTMLButtonElement>()
  const buildings = new Map<number, ReturnType<typeof settlementArt>>()
  let detailed = false
  let visible = new Set<number>()
  let scouting: Scouting | undefined
  let view = overview()
  let targets = new Set<number>()
  let refine: number | undefined
  let requestedAt = -Infinity
  let painting: Promise<void> | undefined
  let last: Location = capital
  let selected: Location | undefined
  surface.style.setProperty('--player-color', color)
  status.style.color = color
  const canAttack = (site: Location) => !scouting && targets.has(site.id)
  const siteState = (site: Location) => scouting ? 'Battle paused' : owned.has(site.id) ? 'In your kingdom'
    : canAttack(site) ? 'Attack' : owned.size ? 'Capture a neighbor first' : 'Win the first battle'
  const launch = (site: Location) => {
    if (canAttack(site)) void choose(site).catch(report)
  }
  attack.onclick = () => { if (selected) launch(selected) }

  function spot(site: Location) {
    const taken = owned.has(site.id)
    const open = canAttack(site)
    const button = document.createElement('button')
    button.className = 'location ' + (taken ? 'captured' : open ? 'reachable' : 'remote')
    button.style.left = site.x + 'px'
    button.style.top = site.y * projection + 'px'
    button.dataset.site = String(site.id)
    button.dataset.difficulty = String(site.difficulty)
    const state = siteState(site)
    const detail = site.name + ' · ' + site.kind + ' · Difficulty ' + site.difficulty + ' · ' + races[site.race].name + ' · ' + biomeFor(site.biome).name
    button.ariaLabel = detail + ' · ' + state
    if (!open) {
      button.tabIndex = -1
    }
    const label = document.createElement('span')
    label.innerHTML = `<strong>${site.difficulty}</strong><span>${site.name}</span>`
    button.append(marker(site, taken ? color : undefined), label)
    const inspect = () => {
      summary.textContent = detail + ' · ' + state
      summary.hidden = false
    }
    button.onpointerenter = e => {
      if (!e.buttons && e.pointerType === 'mouse') inspect()
    }
    button.onfocus = () => {
      if (!button.matches(':focus-visible')) return
      const rect = button.getBoundingClientRect()
      if (rect.left < 0 || rect.top < 80 || rect.right > innerWidth || rect.bottom > innerHeight - 80) {
        camera.focus({ x: site.x, y: site.y * projection })
      }
      inspect()
    }
    button.onblur = button.onpointerleave = () => { summary.hidden = true }
    button.onclick = () => {
      if (open) {
        summary.hidden = true
        launch(site)
      } else camera.fly({ x: site.x, y: site.y * projection, zoom: 1.15 })
    }
    return button
  }

  function paint() {
    if (campaign.hidden) return
    requestedAt = performance.now()
    const request = tiles.request(view, innerWidth, innerHeight)
    if (painting === request) return
    painting = request
    void request.catch(report)
  }

  function detail({ layout, sheet }: DistrictArt) {
    const { id } = layout
    if (campaign.hidden || !detailed || !visible.has(id) || buildings.has(id)) return
    const art = settlementArt(layout, sheet)
    buildings.set(id, art)
    field.before(art.canvas)
    const pin = buttons.get(id)
    if (pin) updatePin(pin, art)
  }

  function updatePin(pin: HTMLButtonElement, { canvas, base, left }: ReturnType<typeof settlementArt>) {
    pin.classList.add('built')
    pin.style.setProperty('--base', base + 'px')
    pin.style.setProperty('--left', left + 'px')
    pin.style.setProperty('--width', canvas.width + 'px')
    pin.style.setProperty('--height', canvas.height + 'px')
  }

  function projectBattle(frame: View, next: AtlasView) {
    field.style.left = last.x - frame.cx + 'px'
    field.style.top = Math.round(last.y * projection) - frame.cy + 'px'
    field.style.width = frame.w + 'px'
    field.style.height = frame.h + 'px'
    field.style.opacity = String(Math.max(0, Math.min(1, (next.zoom - .23) / .22)))
  }

  function draw(next: AtlasView) {
    if (campaign.hidden) return
    if (scouting) {
      const frame = scouting.view()
      const start = battleView(last, frame, innerWidth)
      if (!camera.flying() && reachesBattle(view, next, start, frame)) {
        if (Math.hypot(next.x - start.x, next.y - start.y) < 3) return goHome()
        camera.fly(start, goHome)
        if (campaign.hidden) return
      }
      projectBattle(frame, next)
    }
    view = next
    const { x, y, zoom } = view
    plane.style.transform = 'scale(' + zoom + ') translate(' + -x + 'px,' + -y + 'px)'
    plane.style.setProperty('--pin', String(Math.max(.28, Math.min(1, zoom * 15)) / zoom))
    plane.classList.toggle('overview', zoom < .16)
    plane.classList.toggle('regional', zoom < .075)
    const previous = detailed
    detailed = 2 ** atlasTileLevel(zoom) <= districtStep
    const close = zoom >= .38
    plane.classList.toggle('close', close)
    roads.toggleAttribute('hidden', close)
    const { left, top, right, bottom } = atlasWindow(view, frame())
    const pad = detailed ? 760 : 24 / zoom
    visible = new Set()
    selected = undefined
    let nearest = Infinity
    for (const site of world?.plan.sites ?? [last]) {
      const row = site.y * projection
      if (site.x < left - pad || site.x > right + pad || row < top - pad || row > bottom + pad) continue
      if (zoom < .035 && !owned.has(site.id) && !targets.has(site.id) && site.id !== last.id) continue
      visible.add(site.id)
      if (close) {
        const d = Math.hypot(x - site.x, y - row)
        if (d < nearest && site.x >= left && site.x <= right && row >= top && row <= bottom) {
          nearest = d
          selected = site
        }
      }
      if (!buttons.has(site.id)) {
        const pin = spot(site)
        buttons.set(site.id, pin)
        const art = buildings.get(site.id)
        if (art) updatePin(pin, art)
        settlements.append(pin)
      }
      if (scouting && site.id === last.id) buttons.get(site.id)!.hidden = close
      if (detailed && !buildings.has(site.id)) {
        const district = tiles.districts.get(site.id)
        if (district) detail(district)
      }
    }
    for (const [id, pin] of buttons) {
      if (visible.has(id)) continue
      pin.remove()
      buttons.delete(id)
    }
    for (const [id, art] of buildings) {
      if (detailed && visible.has(id)) continue
      buttons.get(id)?.classList.remove('built')
      art.canvas.remove()
      buildings.delete(id)
    }
    preview.hidden = !selected
    if (selected) {
      title.textContent = selected.name + ' · ' + selected.difficulty
      description.textContent = biomeFor(selected.biome).name + ' · ' + siteState(selected)
      attack.hidden = !canAttack(selected)
    }
    home.classList.toggle('kingdom-away', !!scouting || !visible.has(last.id))
    clearTimeout(refine)
    if (previous !== detailed || !painting || performance.now() - requestedAt >= 120) paint()
    else refine = window.setTimeout(paint, 64)
  }

  function fit(sites: Location[]) {
    const xs = sites.map(s => s.x), ys = sites.map(s => s.y * projection)
    const area = { left: Math.min(...xs) - 480, right: Math.max(...xs) + 480,
      top: Math.min(...ys) - 500, bottom: Math.max(...ys) + 500 }
    return fitAtlas(area, frame(), .26)
  }
  function destination(world: Kingdom, site: Location, territory: ReadonlyMap<number, Location>) {
    const next = [...world.frontier(territory)].sort((a, b) => a.difficulty - b.difficulty ||
      Math.hypot(a.x - site.x, a.y - site.y) - Math.hypot(b.x - site.x, b.y - site.y))[0]
    return { next, view: fit(next ? [site, next] : [site]) }
  }
  function goHome() {
    if (scouting) {
      document.body.prepend(ground, actors)
      campaign.style.removeProperty('background-color')
      scouting.resume()
      scouting = undefined
    } else if (!owned.size) launch(capital)
    else camera.fly(fit([...owned.values()]))
  }
  const camera = bindAtlas(surface, draw, goHome, () => ({
    min: overview().zoom, max: scouting ? Math.max(3.5, innerWidth / scouting.view().w) : 3.5, bounds,
  }))
  return {
    connect(kingdom) {
      world = kingdom
      tiles.connect(world.connectPainter)
      if (scouting) {
        campaignRoutes(roads, world.plan, owned, color)
        draw(view)
      }
    },
    show(site, scout) {
      scouting = scout
      last = site
      const initial = world && !scout ? destination(world, site, owned) : undefined
      targets = new Set(world ? [...world.frontier(owned)].map(s => s.id) : [capital.id])
      settlements.replaceChildren()
      buttons.clear()
      summary.hidden = true
      replay.hidden = !!scout || !owned.size
      campaign.classList.toggle('locked', !!scout || !owned.size)
      home.title = home.ariaLabel = scout ? 'Resume battle' : owned.size ? 'Fit my kingdom' : 'Return to first battle'
      surface.ariaLabel = 'Drag to pan. Scroll or pinch to zoom. Home · ' + home.title
      status.textContent = owned.size + (owned.size === 1 ? ' settlement' : ' settlements')
      prompt.textContent = scout ? 'Battle paused · Zoom in or Home to resume' : initial?.next
        ? 'Capture ' + initial.next.name + ' · Difficulty ' + initial.next.difficulty : 'World conquered'
      if (world) campaignRoutes(roads, world.plan, owned, color)
      surface.hidden = tools.hidden = false
      tiles.resume()
      if (scout) {
        campaign.style.backgroundColor = grassColor(site.biome)
        field.append(ground, actors)
        view = battleView(site, scout.view(), innerWidth)
        camera.jump(view)
        draw(view)
        if (scout.wheels.length) {
          for (const wheel of scout.wheels) camera.wheel(wheel)
        } else camera.zoom(.65, { x: 0, y: 0 })
      } else if (initial) camera.jump(initial.view)
      surface.focus({ preventScroll: true })
    },
    async prepare(site, battle, territory, calm) {
      await calm()
      if (!campaign.hidden || !world) return
      await tiles.request(destination(world, site, territory).view, innerWidth, innerHeight)
      await calm()
      const start = battleView(site, battle, innerWidth)
      if (campaign.hidden) await tiles.request({ ...start, zoom: start.zoom * .75 }, innerWidth, innerHeight)
    },
    pausePainting: tiles.pause,
    resumePainting: tiles.resume,
  }
}
